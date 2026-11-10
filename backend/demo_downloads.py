"""Fetch a browser-authorized demo link. Esplay cookies never reach this service."""
import bz2, gzip, http.client, ipaddress, socket, ssl, time, uuid, zipfile
from urllib.parse import urlsplit, urljoin
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy import select
from .database import ImportJobRow as Job, PipelineStateRow as State, IdentityRow, PlayerRow, SharedIdentityRow
from datetime import datetime, timezone

LIMIT=512*1024*1024
class DownloadError(ValueError): pass

def public_target(url, resolver=socket.getaddrinfo):
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username or u.password or u.port not in (None,443) or u.fragment or len(url)>8192:
        raise DownloadError('invalid_download_url')
    try: ipaddress.ip_address(u.hostname); raise DownloadError('ip_download_url')
    except ValueError as e:
        if isinstance(e,DownloadError):raise
    addresses=list(dict.fromkeys(r[4][0] for r in resolver(u.hostname,443,type=socket.SOCK_STREAM)))
    if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):raise DownloadError('private_download_address')
    return u,addresses

class PinnedConnection(http.client.HTTPSConnection):
    def __init__(self,hostname,address):
        super().__init__(hostname,timeout=30,context=ssl.create_default_context());self.address=address
    def connect(self):
        # Connect only to the inspected address; preserve TLS hostname verification.
        raw=socket.create_connection((self.address,443),self.timeout)
        try:self.sock=self._context.wrap_socket(raw,server_hostname=self.host)
        except Exception:raw.close();raise

def bounded_copy(source,out,deadline):
    total=0
    while chunk:=source.read(1024*1024):
        total+=len(chunk)
        if total>LIMIT or time.monotonic()>deadline:raise DownloadError('demo_size_or_time_limit')
        out.write(chunk)
    return total

def fetch_demo(url,target,allowed_hosts=None):
    """No proxies, credentials or unvalidated redirect destinations. Bounded extraction."""
    archive=target.with_suffix('.download');deadline=time.monotonic()+180
    try:
        for redirect in range(4):
            u,addresses=public_target(url)
            if allowed_hosts is not None and u.hostname not in allowed_hosts:raise DownloadError('unapproved_demo_host')
            conn=PinnedConnection(u.hostname,addresses[0])
            try:
                conn.request('GET',u.path+('?' +u.query if u.query else ''),headers={'User-Agent':'ScoutHelper/0.6 (+https://esplay-scout-shared.seeberghampus.workers.dev)'})
                response=conn.getresponse()
                if response.status in (301,302,303,307,308):
                    if redirect==3:raise DownloadError('too_many_redirects')
                    url=urljoin(url,response.getheader('Location',''));continue
                if response.status!=200:raise DownloadError('demo_http_'+str(response.status))
                length=response.getheader('Content-Length')
                if length and int(length)>LIMIT:raise DownloadError('demo_too_large')
                with archive.open('wb') as out:bounded_copy(response,out,deadline)
                break
            finally:conn.close()
        with archive.open('rb') as source:magic=source.read(8)
        if magic==b'PBDEMS2\0':archive.replace(target)
        else:
            if magic.startswith(b'BZh'):source=bz2.open(archive,'rb')
            elif magic.startswith(b'\x1f\x8b'):source=gzip.open(archive,'rb')
            elif magic.startswith(b'\x28\xb5\x2f\xfd'):
                # Esplay serves .dem objects with Content-Encoding: zstd. Decode
                # the actual bytes; do not trust an extension or a missing header.
                import zstandard
                with archive.open('rb') as compressed:
                    parameters=zstandard.get_frame_parameters(compressed.read(18))
                    expected=parameters.content_size
                    if parameters.window_size>128*1024*1024:raise DownloadError('demo_window_too_large')
                    if expected not in (zstandard.CONTENTSIZE_UNKNOWN,zstandard.CONTENTSIZE_ERROR) and expected>LIMIT:raise DownloadError('demo_too_large')
                    compressed.seek(0)
                    with zstandard.ZstdDecompressor(max_window_size=128*1024*1024).stream_reader(compressed,read_across_frames=True) as decoded,target.open('wb') as out:
                        size=bounded_copy(decoded,out,deadline)
                    if expected not in (zstandard.CONTENTSIZE_UNKNOWN,zstandard.CONTENTSIZE_ERROR) and size!=expected:raise DownloadError('invalid_demo_archive')
                source=None
            elif zipfile.is_zipfile(archive):
                with zipfile.ZipFile(archive) as z:
                    entries=[f for f in z.infolist() if not f.is_dir()]
                    if len(entries)!=1 or not entries[0].filename.lower().endswith('.dem') or entries[0].file_size>LIMIT:raise DownloadError('invalid_demo_archive')
                    with z.open(entries[0]) as source,target.open('wb') as out:bounded_copy(source,out,deadline)
                source=None
            else:raise DownloadError('invalid_demo_file')
            if source is not None:
                with source,target.open('wb') as out:bounded_copy(source,out,deadline)
        with target.open('rb') as source:
            if source.read(8)!=b'PBDEMS2\0':raise DownloadError('invalid_demo_file')
    except Exception:
        target.unlink(missing_ok=True);raise
    finally:archive.unlink(missing_ok=True)

class DemoDownloads:
    def __init__(self,queue,fetcher=fetch_demo):
        self.queue=queue;self.fetcher=fetcher;self.pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix='scout-download')
    def start(self,mid,url,lease):
        public_target(url)
        with self.queue.sessions.begin() as db:
            db.connection().exec_driver_sql('BEGIN IMMEDIATE')
            row=db.get(Job,mid)
            if not row:raise KeyError(mid)
            if row.status in ('complete','running','queued','downloading'):return self.queue.public(row)
            if row.status in ('paused','cancelled'):raise DownloadError('import_paused')
            proof=db.get(State,'esplay-source:'+mid)
            if row.status!='awaiting_link' or not proof or proof.data.get('lease')!=lease or self.queue.clock()-row.updated_at>90:raise DownloadError('download_reservation_expired')
            proof.data={k:v for k,v in proof.data.items() if k!='lease'}
            row.status='downloading';row.reason=None;row.updated_at=self.queue.clock()
            self.queue.download_worker_active=True
            result=self.queue.public(row)
        self.pool.submit(self.run,mid,url)
        return result
    def run(self,mid,url):
        target=self.queue.folder/(uuid.uuid4().hex+'.dem')
        try:
            self.fetcher(url,target)
            with self.queue.sessions() as db:
                row=db.get(Job,mid)
                if not row or row.status!='downloading':return
            self.queue.attach(mid,target,expected_status='downloading')
        except Exception as e:
            reason=str(e) if isinstance(e,DownloadError) else 'download_failed'
            with self.queue.sessions.begin() as db:
                row=db.get(Job,mid)
                if row and row.status=='downloading':row.status='waiting_file';row.reason=reason;row.updated_at=self.queue.clock()
        finally:
            with self.queue.sessions() as db:
                row=db.get(Job,mid);retained=bool(row and row.artifact==target.name)
            if not retained:target.unlink(missing_ok=True)
            self.queue.download_worker_active=False
    def close(self):self.pool.shutdown(wait=True,cancel_futures=True)

    def release(self,mid,lease):
        with self.queue.sessions.begin() as db:
            db.connection().exec_driver_sql('BEGIN IMMEDIATE')
            row=db.get(Job,mid);proof=db.get(State,'esplay-source:'+mid)
            if row and proof and row.status=='awaiting_link' and proof.data.get('lease')==lease:
                proof.data={k:v for k,v in proof.data.items() if k!='lease'}
                row.status='waiting_file';row.reason='browser_request_stopped';row.updated_at=self.queue.clock()
        return {'released':True}

def apply_proofs(db,mid,player_ids):
    proof=db.get(State,'esplay-source:'+mid)
    if not proof:return
    for link in proof.data.get('links',[]):
        if link['player_id'] not in player_ids:continue
        current=db.get(IdentityRow,link['esplay_id'])
        if current and current.player_id!=link['player_id']:continue
        if db.get(PlayerRow,link['player_id']):
            if not current:db.add(IdentityRow(**link))
        else:
            cached=db.get(SharedIdentityRow,link['esplay_id'])
            if cached and cached.player_id!=link['player_id']:continue
            if cached:cached.updated_at=time.time()
            else:db.add(SharedIdentityRow(esplay_id=link['esplay_id'],player_id=link['player_id'],updated_at=time.time()))

def match_date(mid):
    """Decode the public match ID using Esplay's client epoch (microseconds)."""
    alphabet='bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW'
    if len(mid)!=12 or any(c not in alphabet for c in mid):raise ValueError('Ogiltigt Esplay-match-ID')
    value=0
    for char in mid:value=value*32+alphabet.index(char)
    date=datetime.fromtimestamp(((value>>13)+1700000000000000)/1000000,timezone.utc)
    if date.timestamp()>time.time()+86400:raise ValueError('Matchdatum ligger i framtiden')
    return date.isoformat()

def prepare_source(queue,mid,map_name,links):
    """Reserve one provider match before requesting its quota-limited download URL."""
    from sqlalchemy.dialects.sqlite import insert
    from .database import SharedCacheRow
    played_at=match_date(mid)
    players=sorted({link['player_id'] for link in links})
    with queue.sessions.begin() as db:
        db.connection().exec_driver_sql('BEGIN IMMEDIATE')
        row=db.get(Job,mid)
        if row and row.map and row.map!=map_name:raise ValueError('Matchen är registrerad på en annan karta')
        proof=db.get(State,'esplay-source:'+mid)
        previous={v['esplay_id']:v for v in (proof.data.get('links',[]) if proof else [])}
        for link in links:
            if link['esplay_id'] in previous and previous[link['esplay_id']]['player_id']!=link['player_id']:raise ValueError('Steam-kopplingen motsäger tidigare uppgifter')
            previous[link['esplay_id']]=link
        data={**(proof.data if proof else {}),'links':list(previous.values())}
        if proof:proof.data=data
        else:db.add(State(key='esplay-source:'+mid,data=data))
        db.execute(insert(Job).values(match_id=mid,map=map_name,played_at=played_at,status='waiting_file',priority=100,updated_at=queue.clock(),players=players,reason='awaiting_authorized_download',attempts=0,next_attempt=0).on_conflict_do_nothing(index_elements=['match_id']))
        row=db.get(Job,mid);row.players=sorted(set(row.players)|set(players))
        if not row.played_at:row.played_at=played_at
        if not row.map:row.map=map_name
        if row.status=='complete' and not row.result_id:
            cached=[db.get(SharedCacheRow,(player,map_name)) for player in players]
            available=all(c and queue.clock()-c.updated_at<86400 and any(o.get('provider_id')==mid for o in c.data) for c in cached)
            if available:apply_proofs(db,mid,set(players))
            else:row.status='waiting_file';row.reason='shared_cache_expired'
        if row.result_id:
            queue.record_source(db,mid,row.result_id)
        if row.status=='awaiting_link' and queue.clock()-row.updated_at>90:row.status='waiting_file'
        if row.status in ('complete','running','queued','downloading','awaiting_link','paused','cancelled') or row.status=='failed' and row.artifact:
            result=queue.public(row)
        else:result=None
    if result:
        if queue.shared and result['result_id']:queue.shared.enqueue(result['result_id'])
        elif queue.shared and result['status']=='complete' and queue.shared.consent():
            packet=queue.shared.reuse_provider(mid,map_name,players)
            if packet:queue.shared.enqueue_reused(packet,links)
        return result
    packet=queue.shared.reuse_provider(mid,map_name,players) if queue.shared else None
    if packet:
        with queue.sessions.begin() as db:
            row=db.get(Job,mid)
            if row.status in ('waiting_file','failed','retry'):
                row.status='complete';row.reason='shared_reuse';row.updated_at=queue.clock()
                apply_proofs(db,mid,{o['player_id'] for o in packet['observations']})
            result=queue.public(row)
        queue.shared.enqueue_reused(packet,links)
        return result
    with queue.sessions.begin() as db:
        db.connection().exec_driver_sql('BEGIN IMMEDIATE')
        row=db.get(Job,mid)
        result=queue.public(row)
        if row.status in ('waiting_file','failed'):
            from sqlalchemy import update
            db.execute(update(Job).where(Job.status=='awaiting_link',Job.updated_at<queue.clock()-90).values(status='waiting_file',reason='download_reservation_expired'))
            busy=db.scalar(select(Job.match_id).where(Job.match_id!=mid,Job.status.in_(('awaiting_link','downloading'))).limit(1))
            if busy or getattr(queue,'download_worker_active',False):return {**result,'status':'waiting_turn'}
            lease=uuid.uuid4().hex;proof=db.get(State,'esplay-source:'+mid)
            proof.data={**proof.data,'lease':lease}
            row.status='awaiting_link';row.updated_at=queue.clock();row.reason=None
            result={**queue.public(row),'lease':lease}
        return result
