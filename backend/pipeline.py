"""Persistent import orchestration; authenticated download requests stay in Esplay."""
import hashlib, os, time, threading, logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from sqlalchemy import select, update, func
from sqlalchemy.dialects.sqlite import insert
from .database import ImportJobRow as Job, PipelineStateRow as State, MatchRow, ParticipantRow, IdentityRow, ProfileRow
from .schema import Match
from .parsers import parse_demo,DEMO_PARSER_VERSION

log=logging.getLogger('scout.pipeline')
class RetryImport(Exception):
    def __init__(self,reason='temporary',retry_after=0): self.reason=reason;self.retry_after=retry_after
class ImportQueue:
    def __init__(self,sessions,save,folder=None,clock=time.time):
        self.sessions=sessions;self.save=save;self.clock=clock
        self.folder=Path(folder or os.getenv('SCOUT_QUEUE_DIR','data/import-queue')).resolve();self.folder.mkdir(parents=True,exist_ok=True)
        self.stop_event=threading.Event();self.thread=None;self.shared=None
        with self.sessions.begin() as db:
            configured=db.get(State,'inbox')
            inbox_path=os.getenv('SCOUT_DEMO_INBOX') or (configured.data['path'] if configured else str(self.folder.parent/'inbox'))
            self.inbox=Path(inbox_path).resolve()
            if configured:configured.data={'path':str(self.inbox)}
            else:db.add(State(key='inbox',data={'path':str(self.inbox)}))
        self.inbox.mkdir(parents=True,exist_ok=True)
    def options(self):
        with self.sessions() as db:
            row=db.get(State,'options');return {'concurrency':1,'paused':False,**(row.data if row else {})}
    def configure(self,**values):
        with self.sessions.begin() as db:
            row=db.get(State,'options');data={**(row.data if row else {}),**values}
            if row: row.data=data
            else: db.add(State(key='options',data=data))
        return self.options()
    def plan(self,opponents,map_name=None,target=10,refresh_old=True,current_only=True,references=(),side="ct"):
        now=self.clock();unique={};known=set();sufficient=[];missing=[];history={}
        with self.sessions() as db:
            for raw in opponents:
                player=raw
                if raw.startswith('esplay:'):
                    link=db.get(IdentityRow,raw[7:]);player=link.player_id if link else self.shared.identity(raw[7:]) if self.shared else None
                if not player:missing.append(raw);continue
                profiles=db.scalars(select(ProfileRow).where(ProfileRow.player_id==player,ProfileRow.map==map_name,ProfileRow.side==side)).all() if map_name else []
                def fresh_enough(profile):
                    if profile.get('status')!='ready':return False
                    dates=[d for metric in profile.get('metrics',[]) for d in (metric.get('date_range') or [])]
                    return not refresh_old or bool(dates and now-__import__('datetime').datetime.fromisoformat(max(dates)).timestamp()<7*86400)
                enough=any(fresh_enough(p.data.get('profile',{})) for p in profiles)
                if enough:sufficient.append(raw)
                ids=db.scalars(select(ParticipantRow.match_id).where(ParticipantRow.player_id==player)).all()
                rows=db.execute(select(MatchRow.id,MatchRow.source,MatchRow.source_id,MatchRow.map,MatchRow.imported_at).where(MatchRow.id.in_(ids)).order_by(MatchRow.imported_at.desc())).all()
                relevant=sorted(rows,key=lambda r:r.map!=map_name)
                history[raw]=[{'local_match_id':r.id,'map':r.map,'imported_at':r.imported_at,'already_analyzed':True} for r in relevant if not current_only or not map_name or r.map==map_name][:target]
                known.update((r.source,r.source_id) for r in rows)
            for ref in references:
                unique.setdefault(ref['match_id'],ref)
        selected=list(unique.values())
        # Newest first within the selected-map priority group.
        selected=sorted(selected,key=lambda r:r.get('played_at') or '',reverse=True)
        selected.sort(key=lambda r:r.get('map')!=map_name)
        selected=[r for r in selected if not current_only or not map_name or r.get('map')==map_name][:target*max(1,len(opponents))]
        queued=[]
        with self.sessions.begin() as db:
            for ref in selected:
                mid=ref['match_id'];row=db.get(Job,mid)
                imported=db.scalar(select(MatchRow.id).where(MatchRow.source=='esplay',MatchRow.source_id==mid))
                if imported:continue
                if row:
                    row.players=sorted(set(row.players)|set(opponents));row.priority=max(row.priority,100 if ref.get('map')==map_name else 0);continue
                if len(sufficient)==len(opponents) and opponents:continue
                values=dict(match_id=mid,map=ref.get('map'),played_at=ref.get('played_at'),status='waiting_file',priority=100 if ref.get('map')==map_name else 0,updated_at=now,players=list(opponents),reason='manual_file_required',attempts=0,next_attempt=0)
                created=db.execute(insert(Job).values(**values).on_conflict_do_nothing(index_elements=['match_id']))
                if created.rowcount:queued.append(mid)
        return {'opponents':opponents,'local_history':history,'history_source':'local_database','known_matches':len(known),'sufficient_players':sufficient,'unlinked_players':missing,'new_jobs':queued,'history_status':'local_only','reason':'Den lokala planeringen använder sparad historik. Använd lagknapparna i Esplay för auktoriserad hämtning.','jobs':self.list(opponents)}
    def list(self,players=()):
        with self.sessions() as db:
            rows=db.scalars(select(Job).order_by(Job.priority.desc(),Job.played_at.desc(),Job.updated_at)).all()
            return [self.public(r) for r in rows if not players or set(players)&set(r.players)]
    @staticmethod
    def public(r):
        return {key:getattr(r,key) for key in ('match_id','map','played_at','status','priority','attempts','next_attempt','updated_at','result_id','reason')}
    def attach(self,mid,source,expected_status=None):
        # Only server-owned spool files are accepted, never a path from an HTTP client.
        source=Path(source).resolve()
        if source.parent!=self.folder:raise ValueError('Artifact outside spool')
        with self.sessions.begin() as db:
            db.connection().exec_driver_sql('BEGIN IMMEDIATE')
            row=db.get(Job,mid)
            if not row:raise KeyError(mid)
            if expected_status and row.status!=expected_status:raise ValueError('Importens status ändrades')
            if row.status=='complete':return self.public(row)
            if row.status=='running':raise ValueError('Import pågår')
            previous=row.artifact
            row.artifact=source.name;row.status='queued';row.reason=None;row.next_attempt=0;row.updated_at=self.clock()
            result=self.public(row)
        if previous and previous!=source.name:
            old=(self.folder/previous).resolve()
            if old.parent==self.folder:old.unlink(missing_ok=True)
        return result
    def action(self,mid,action):
        with self.sessions.begin() as db:
            row=db.get(Job,mid)
            if not row:raise KeyError(mid)
            if row.status=='complete':return self.public(row)
            if action=='cancel':row.status='cancelled'
            elif action=='pause':row.status='paused'
            elif action=='resume':row.status='queued' if row.artifact else 'waiting_file';row.next_attempt=0
            row.updated_at=self.clock();return self.public(row)
    def reserve_quota(self,limit,window='week'):
        """Atomic conservative ledger for future permitted adapters; not used for local files."""
        from datetime import datetime,timezone
        year,week,_=datetime.fromtimestamp(self.clock(),timezone.utc).isocalendar();key=f'quota:{window}:{year}-{week}'
        with self.sessions.begin() as db:
            # Serialize SQLite writers before reading the reservation count.
            db.connection().exec_driver_sql('BEGIN IMMEDIATE')
            row=db.get(State,key);used=(row.data['used'] if row else 0)
            if used>=limit:return False
            if row:row.data={'used':used+1}
            else:db.add(State(key=key,data={'used':1}))
            return True
    def recover(self):
        with self.sessions.begin() as db:
            db.execute(update(Job).where(Job.status=='running').values(status='queued',reason='recovered_after_restart',updated_at=self.clock()))
            db.execute(update(Job).where(Job.status=='downloading').values(status='waiting_file',reason='download_link_expired',updated_at=self.clock()))
            db.execute(update(Job).where(Job.status=='awaiting_link').values(status='waiting_file',reason='download_link_expired',updated_at=self.clock()))
    def claim(self):
        if self.options()['paused']:return None
        with self.sessions.begin() as db:
            # Lock before selecting so concurrent workers take different queued jobs.
            db.connection().exec_driver_sql('BEGIN IMMEDIATE')
            row=db.scalar(select(Job).where(Job.status.in_(['queued','retry']),Job.next_attempt<=self.clock()).order_by(Job.priority.desc(),Job.played_at.desc(),Job.updated_at))
            if not row:return None
            claimed=db.execute(update(Job).where(Job.match_id==row.match_id,Job.status==row.status).values(status='running',attempts=Job.attempts+1,updated_at=self.clock()))
            return row.match_id if claimed.rowcount else None
    def execute(self,mid):
        artifact=None
        try:
            with self.sessions() as db:
                row=db.get(Job,mid)
                if not row or row.status!='running':return
                artifact=self.folder/(row.artifact or '')
            if artifact.parent!=self.folder or not artifact.is_file():raise ValueError('Lokal fil saknas')
            if artifact.suffix=='.json':match=Match.model_validate_json(artifact.read_text(encoding='utf-8'))
            else:
                with artifact.open('rb') as stream:
                    if stream.read(8)!=b'PBDEMS2\0':raise ValueError('Ogiltig demofil')
                    stream.seek(0);digest=hashlib.file_digest(stream,'sha256').hexdigest()
                with self.sessions() as db:
                    existing=db.scalar(select(MatchRow.id).where(MatchRow.source=='demo',MatchRow.source_id==digest,MatchRow.payload['parser_version'].as_string()==DEMO_PARSER_VERSION))
                if existing:
                    with self.sessions.begin() as db:
                        row=db.get(Job,mid)
                        if row.status!='running':return
                        existing_map=db.get(MatchRow,existing).map
                        if row.map and row.map!=existing_map:raise ValueError('Fel karta i redan importerad demo')
                        row.status='complete';row.result_id=existing;row.map=existing_map;row.updated_at=self.clock();row.reason=None;row.artifact=None
                        self.record_source(db,mid,existing)
                    if self.shared:self.shared.enqueue(existing)
                    artifact.unlink(missing_ok=True);return
                remote=self.shared.reuse(digest) if self.shared else None
                if remote:
                    with self.sessions.begin() as db:
                        row=db.get(Job,mid)
                        if row.status!='running':return
                        if row.map and row.map!=remote['map']:raise ValueError('Wrong shared map')
                        row.status='complete';row.map=remote['map'];row.updated_at=self.clock();row.reason='shared_reuse';row.artifact=None
                    artifact.unlink(missing_ok=True);return
                match=parse_demo(artifact,source_id=digest)
            with self.sessions() as db:
                row=db.get(Job,mid)
                if row.status!='running':return
                if row.map and match.map!=row.map:raise ValueError('Demofilens karta matchar inte kön')
                proof=db.get(State,'esplay-source:'+mid)
                if proof and not {link['player_id'] for link in proof.data.get('links',[])}<={p.id for p in match.players}:raise ValueError('Spelaren saknas i demofilen')
                from datetime import datetime
                if row.played_at:match.played_at=datetime.fromisoformat(row.played_at)
            result=self.save(match)
            with self.sessions.begin() as db:
                row=db.get(Job,mid)
                # A completed transaction may race with pause/cancel; retain its result
                # so resume never repeats an already committed import.
                row.status='complete';row.result_id=result['match']['id'];row.map=match.map;row.updated_at=self.clock();row.reason=None;row.artifact=None
                self.record_source(db,mid,row.result_id)
            if self.shared:self.shared.enqueue(result['match']['id'])
            artifact.unlink(missing_ok=True)
            log.info('Local import completed')
        except (OSError,RetryImport) as error:
            self.fail(mid,'temporary' if isinstance(error,OSError) else error.reason,getattr(error,'retry_after',0))
        except Exception as error:
            self.fail(mid,'invalid_artifact:'+type(error).__name__,permanent=True)
    def record_source(self,db,mid,result_id):
        from .demo_downloads import apply_proofs
        from .database import ObservationRow
        from .profiles import materialize_profiles
        job=db.get(Job,mid);match=db.get(MatchRow,result_id)
        if not match:return
        if job.map and match.map!=job.map:raise ValueError('Kartan motsäger matchreferensen')
        if job.played_at and not match.payload.get('played_at'):
            match.payload={**match.payload,'played_at':job.played_at}
            for o in db.scalars(select(ObservationRow).where(ObservationRow.match_id==result_id)):
                o.data={**o.data,'date':job.played_at}
        apply_proofs(db,mid,{p['id'] for p in match.payload['players']})
        proof=db.get(State,'esplay-source:'+mid)
        if proof:
            import json
            from .database import SyncOutboxRow
            signature=hashlib.sha256(json.dumps({'links':sorted(proof.data.get('links',[]),key=lambda link:link['esplay_id']),'played_at':match.payload.get('played_at')},sort_keys=True).encode()).hexdigest()
            if proof.data.get('applied_signature')!=signature:
                proof.data={**proof.data,'applied_signature':signature}
                outbox=db.get(SyncOutboxRow,result_id)
                if outbox:outbox.status='pending';outbox.attempts=0;outbox.next_attempt=0;outbox.reason=None
        materialize_profiles(db,{(p['id'],match.map) for p in match.payload['players']})
    def fail(self,mid,reason,retry_after=0,permanent=False):
        with self.sessions.begin() as db:
            row=db.get(Job,mid)
            if not row or row.status!='running':return
            row.status='failed' if permanent or row.attempts>=5 else 'retry';row.reason=reason
            row.next_attempt=self.clock()+max(retry_after,min(3600,2**row.attempts*5));row.updated_at=self.clock()
        log.warning('Local import deferred: %s',reason)
    def storage(self):
        files=[p for p in self.folder.iterdir() if p.is_file() and not p.is_symlink()]
        return {'bytes':sum(p.stat().st_size for p in files),'files':len(files)}
    def cleanup(self):
        removed=0
        with self.sessions.begin() as db:
            rows=db.scalars(select(Job).where(Job.status.in_(['complete','cancelled']),Job.artifact.is_not(None))).all()
            for row in rows:
                path=(self.folder/row.artifact).resolve()
                if path.parent==self.folder and path.is_file():path.unlink();removed+=1
                row.artifact=None
        return {'removed':removed,**self.storage()}
    def scan_inbox(self):
        import shutil,uuid
        import re
        for source in self.inbox.glob('*.dem'):
            if not re.fullmatch(r'[A-Za-z0-9]{12}',source.stem) or source.is_symlink():continue
            try:
                if source.stat().st_size>512*1024*1024 or time.time()-source.stat().st_mtime<5:continue
                with source.open('rb') as stream:
                    if stream.read(8)!=b'PBDEMS2\0':continue
                with self.sessions.begin() as db:
                    db.execute(insert(Job).values(match_id=source.stem,map=None,played_at=None,status='waiting_file',priority=0,updated_at=self.clock(),players=[],reason=None,attempts=0,next_attempt=0).on_conflict_do_nothing(index_elements=['match_id']))
            except OSError:continue
        with self.sessions() as db:
            waiting=db.scalars(select(Job.match_id).where(Job.status=='waiting_file')).all()
        for mid in waiting:
            source=self.inbox/(mid+'.dem')
            try:
                if not source.is_file() or source.is_symlink() or source.stat().st_size>512*1024*1024 or time.time()-source.stat().st_mtime<5:continue
                before=source.stat();target=self.folder/(uuid.uuid4().hex+'.dem');shutil.copyfile(source,target);after=source.stat()
                if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):target.unlink(missing_ok=True);continue
                self.attach(mid,target)
            except (OSError,ValueError,KeyError):continue
    def start(self):
        self.recover();self.stop_event.clear();self.thread=threading.Thread(target=self.loop,name='scout-imports',daemon=True);self.thread.start()
    def loop(self):
        with ThreadPoolExecutor(max_workers=2,thread_name_prefix='scout-parser') as pool:
            active={};last_scan=0
            while not self.stop_event.wait(.5):
                try:
                    if self.clock()-last_scan>10:
                        self.scan_inbox();last_scan=self.clock()
                    for future,mid in list(active.items()):
                        if future.done():
                            if future.exception():self.fail(mid,'worker_error')
                            del active[future]
                    if len(active)>=self.options()['concurrency']:continue
                    mid=self.claim()
                    if mid:active[pool.submit(self.execute,mid)]=mid
                except Exception as error:
                    log.warning('Import scheduler deferred: %s',type(error).__name__)
                    self.stop_event.wait(2)
    def close(self):
        self.stop_event.set()
        if self.thread:self.thread.join(timeout=15)
