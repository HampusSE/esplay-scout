"""Opt-in shared observations client. Raw demos, voices and names never leave here."""
import hashlib,json,os,re,threading,time,urllib.request,urllib.error
from collections import deque
from datetime import datetime,timezone
from urllib.parse import urlencode,urlparse
from sqlalchemy import select,update
from .database import SharedCacheRow,SharedIdentityRow,SyncOutboxRow,PipelineStateRow,MatchRow,ObservationRow,IdentityRow,ImportJobRow
from .maps import MAPS
from .versions import ANALYSIS_VERSION,ANALYSIS_REVISION,geometry_version

CONSENT_VERSION='scout-share-v1'
class SharedSync:
 def __init__(self,sessions,transport=None,load_local_config=False):
  from pathlib import Path
  connection_path=Path(os.getenv('SCOUT_SYNC_CONNECTION_FILE','data/cloud/active-contributor.connection.json'))
  connection={}
  if load_local_config and connection_path.exists():
   if connection_path.stat().st_size>4096:raise ValueError('Shared configuration is too large')
   connection=json.loads(connection_path.read_text(encoding='utf-8'))
   if connection.get('scope') not in ('read','write'):raise ValueError('Invalid shared membership')
  self.sessions=sessions;self.url=(os.getenv('SCOUT_SYNC_URL') or connection.get('service_url','')).rstrip('/');self.token=os.getenv('SCOUT_SYNC_TOKEN') or connection.get('token','');self.rights=os.getenv('SCOUT_SYNC_RIGHTS_REFERENCE') or connection.get('rights_reference','');self.transport=transport
  if self.url and (urlparse(self.url).scheme!='https' or urlparse(self.url).username or urlparse(self.url).password):raise ValueError('Shared service requires an HTTPS URL without credentials')
  self.tasks=deque();self.pending=set();self.attempted={};self.negative_identities=set();self.lock=threading.Lock();self.stop=threading.Event();self.wake=threading.Event();self.thread=None;self.last_error=None;self.last_success=None
 @property
 def configured(self):return bool(self.transport or self.url and self.token)
 def consent(self):
  with self.sessions() as db:
   r=db.get(PipelineStateRow,'sharing_consent');return bool(r and r.data.get('accepted') and r.data.get('version')==CONSENT_VERSION)
 def set_consent(self,accepted):
  with self.sessions.begin() as db:
   r=db.get(PipelineStateRow,'sharing_consent');data={'accepted':accepted,'version':CONSENT_VERSION,'at':datetime.now(timezone.utc).isoformat()}
   if r:r.data=data
   else:db.add(PipelineStateRow(key='sharing_consent',data=data))
  return self.status()
 def status(self):return {'configured':self.configured,'consent':self.consent(),'rights_configured':bool(self.rights),'last_error':self.last_error,'last_success':self.last_success,'raw_demos_uploaded':False}
 def request(self,path,payload=None):
  if self.transport:return self.transport(path,payload)
  data=json.dumps(payload,ensure_ascii=False).encode() if payload is not None else None
  request=urllib.request.Request(self.url+path,data=data,headers={'Authorization':'Bearer '+self.token,'Content-Type':'application/json','User-Agent':'ScoutHelper/0.5 (+https://esplay-scout-shared.seeberghampus.workers.dev)'},method='POST' if payload is not None else 'GET')
  # Redirects are deliberately rejected: a contributed dataset must not be sent to
  # an unexpected service, including during a hosting configuration change.
  class NoRedirect(urllib.request.HTTPRedirectHandler):
   def redirect_request(self,*args):return None
  with urllib.request.build_opener(NoRedirect).open(request,timeout=4) as response:
   raw=response.read(2*1024*1024+1)
   if len(raw)>2*1024*1024:raise ValueError('Shared response too large')
   return json.loads(raw)
 def schedule(self,player,map_name=None):
  if not self.configured:return
  task=(player,map_name)
  with self.lock:
   if task not in self.pending and len(self.tasks)<1000 and time.time()-self.attempted.get(task,0)>30:
    self.tasks.append(task);self.pending.add(task);self.attempted[task]=time.time();self.wake.set()
 def identity(self,esplay_id):
  with self.sessions() as db:
   r=db.get(SharedIdentityRow,esplay_id)
   if r:
    age=time.time()-r.updated_at
    if age>3600:self.schedule('esplay:'+esplay_id)
    if age<86400:return r.player_id
  self.schedule('esplay:'+esplay_id);return None
 def cached(self,player,map_name):
  with self.sessions() as db:
   row=db.get(SharedCacheRow,(player,map_name))
   result=row.data if row and time.time()-row.updated_at<86400 else []
   if not row or time.time()-row.updated_at>30:self.schedule(player,map_name)
   return result
 def profile_state(self,player,map_name):
  with self.sessions() as db:
   row=db.get(SharedCacheRow,(player,map_name))
   return 'available' if row and row.data else 'missing' if row else 'pending'
 def ingest(self,packet):
  # Independently validate server responses; no remote payload becomes executable
  # or a trusted map definition. The server cannot change local identity links.
  if packet.get('analysis_revision',1)!=ANALYSIS_REVISION:raise ValueError('Unsupported analysis revision')
  if packet.get('analysis_version')!=ANALYSIS_VERSION or not re.fullmatch('[a-f0-9]{64}',packet.get('match_hash','')):raise ValueError('Invalid shared match')
  if packet.get('map') not in MAPS:raise ValueError('Unknown shared map')
  values=packet.get('observations',[])
  if len(values)>2500:raise ValueError('Shared observations too large')
  allowed={'position_0s','position_10s','position_20s','position_30s','areas_10_30s','opening_duel','damage_0_20s'}
  compatible=not MAPS.get(packet['map'],{}).get('volumes') or packet.get('geometry_version')==geometry_version(packet['map'])
  grouped={}
  for o in values:
   if not compatible and (o.get('metric','').startswith('position_') or o.get('metric')=='areas_10_30s'):continue
   if not re.fullmatch(r'\d{17}',str(o.get('player_id',''))) or o.get('side') not in ('ct','t') or o.get('metric') not in allowed:raise ValueError('Invalid shared observation')
   import math
   if any(k in o and (not isinstance(o[k],(float,int)) or not math.isfinite(o[k]) or abs(o[k])>1e6) for k in ('x','y','z')):raise ValueError('Invalid shared coordinate')
   row={k:o[k] for k in ('player_id','round','side','metric','value','x','y','z') if k in o}
   if not isinstance(row.get('round'),int) or not 1<=row['round']<=200:raise ValueError('Invalid shared round')
   if row.get('value') is not None and (not isinstance(row['value'],str) or len(row['value'])>300):raise ValueError('Invalid shared label')
   row.update(source='demo',source_id=packet['match_hash'],provider_id=packet.get('provider_id'),date=packet.get('played_at'),partial=True,coordinate_space='world',shared=True)
   grouped.setdefault(row['player_id'],[]).append(row)
  with self.sessions.begin() as db:
   for player,rows in grouped.items():
    key=(player,packet['map']);old=db.get(SharedCacheRow,key);previous=old.data if old else []
    combined=[r for r in previous if r['source_id']!=packet['match_hash']]+rows
    # Keep only ten complete match groups per player/map to bound the local cache.
    keep=list(dict.fromkeys(r['source_id'] for r in reversed(combined)))[:10];combined=[r for r in combined if r['source_id'] in keep]
    if old:old.data=combined;old.updated_at=time.time()
    else:db.add(SharedCacheRow(player_id=player,map=packet['map'],updated_at=time.time(),data=combined))
 def reuse(self,digest):
  if not self.configured:return None
  try:
   packet=self.request('/v1/matches/'+digest)
   if packet.get('match_hash')!=digest:raise ValueError('Shared hash mismatch')
   if not packet.get('reusable',True) or packet.get('geometry_version')!=geometry_version(packet.get('map')):return None
   self.ingest(packet);return packet
  except Exception:return None
 def reuse_provider(self,mid,map_name,players):
  if not self.configured:return None
  try:
   packet=self.request('/v1/sources/'+mid)
   if packet.get('provider_id')!=mid or packet.get('map')!=map_name:return None
   if not packet.get('reusable',False) or packet.get('geometry_version')!=geometry_version(map_name):return None
   if not set(players)<={o.get('player_id') for o in packet.get('observations',[])}:return None
   if not packet.get('played_at'):
    from .demo_downloads import match_date
    packet={**packet,'played_at':match_date(mid)}
   self.ingest(packet);return packet
  except Exception:return None
 def refresh(self,player,map_name):
  if player.startswith('esplay:'):
   d=self.request('/v1/identities?'+urlencode({'ids':player[7:]}))
   if not d.get('identities'):
    self.negative_identities.add(player[7:])
    with self.sessions.begin() as db:
     revoked=db.get(SharedIdentityRow,player[7:])
     if revoked:db.delete(revoked)
   else:self.negative_identities.discard(player[7:])
   with self.sessions.begin() as db:
    for r in d.get('identities',[]):
     if r.get('esplay_id')!=player[7:] or not re.fullmatch(r'\d{17}',str(r.get('steam_id',''))):raise ValueError('Invalid shared identity')
     known=db.get(SharedIdentityRow,r['esplay_id'])
     if known:known.player_id=r['steam_id'];known.updated_at=time.time()
     else:db.add(SharedIdentityRow(esplay_id=r['esplay_id'],player_id=r['steam_id'],updated_at=time.time()))
  else:
   d=self.request('/v1/observations?'+urlencode({'player_id':player,'map':map_name}))
   for p in d.get('matches',[]):self.ingest(p)
   with self.sessions.begin() as db:
    old=db.get(SharedCacheRow,(player,map_name))
    if not old:db.add(SharedCacheRow(player_id=player,map=map_name,updated_at=time.time(),data=[]))
    else:
     fetched={p['match_hash'] for p in d.get('matches',[])};old.data=[r for r in old.data if r['source_id'] in fetched];old.updated_at=time.time()
  self.last_success=time.time();self.last_error=None
 def payload(self,mid):
  with self.sessions() as db:
   match=db.get(MatchRow,mid)
   if not match or match.source!='demo' or not re.fullmatch('[a-f0-9]{64}',match.source_id):return None
   values=[]
   for r in db.scalars(select(ObservationRow).where(ObservationRow.match_id==mid)):
    o=r.data
    if not re.fullmatch(r'\d{17}',str(o.get('player_id',''))):continue
    if o['metric'].startswith('position_') and (not o.get('location') or o['location']['method']!='game-volume'):continue
    if o['metric']=='areas_10_30s' or o['metric'].startswith('position_') or o['metric'] in ('opening_duel','damage_0_20s'):
     values.append({k:o[k] for k in ('player_id','round','side','metric','value','x','y','z') if k in o})
   ids={r['player_id'] for r in values};links=db.scalars(select(IdentityRow).where(IdentityRow.player_id.in_(ids))).all()
   alias=next((a for a in db.scalars(select(ImportJobRow.match_id).where(ImportJobRow.result_id==mid)).all() if re.fullmatch(r'[A-Za-z0-9]{12}',a)),None)
   if not alias:return None # Provider approval covers verified Esplay imports, not unrelated demo fixtures.
   geometry_hash=geometry_version(match.map)
   return {'match_hash':match.source_id,'provider_id':alias,'analysis_version':ANALYSIS_VERSION,'analysis_revision':ANALYSIS_REVISION,'map':match.map,'played_at':match.payload.get('played_at'),'geometry_version':geometry_hash,'observations':values,'identities':[{'esplay_id':i.esplay_id,'steam_id':i.player_id,'proof_hash':hashlib.sha256(i.source_url.encode()).hexdigest()} for i in links],'consent_version':CONSENT_VERSION,'rights_reference':self.rights}
 def enqueue(self,mid):
  with self.sessions.begin() as db:
   row=db.get(SyncOutboxRow,mid)
   if row and row.status=='waiting_source':row.status='pending';row.reason=None
  self.wake.set()
 def enqueue_reused(self,packet,links):
  if not self.configured or not self.rights or not self.consent():return
  ids={o['player_id'] for o in packet['observations']}
  payload={k:packet[k] for k in ('match_hash','provider_id','analysis_version','map','played_at','geometry_version')}
  payload.update(analysis_revision=packet.get('analysis_revision',1),observations=[{k:o[k] for k in ('player_id','round','side','metric','value','x','y','z') if k in o} for o in packet['observations']],identities=[{'esplay_id':link['esplay_id'],'steam_id':link['player_id'],'proof_hash':hashlib.sha256(link['source_url'].encode()).hexdigest()} for link in links if link['player_id'] in ids])
  with self.sessions.begin() as db:
   key='reused-contribution:'+packet['provider_id'];row=db.get(PipelineStateRow,key)
   previous={i['esplay_id']:i for i in (row.data.get('payload',{}).get('identities',[]) if row else [])}
   previous.update({i['esplay_id']:i for i in payload['identities']});payload['identities']=list(previous.values())
   if row:row.data={'payload':payload,'attempts':0,'next_attempt':0}
   else:db.add(PipelineStateRow(key=key,data={'payload':payload,'attempts':0,'next_attempt':0}))
  self.wake.set()
 def publish_reused(self):
  with self.sessions() as db:
   row=next((r for r in db.scalars(select(PipelineStateRow).where(PipelineStateRow.key.like('reused-contribution:%'))) if r.data.get('payload') and r.data.get('next_attempt',0)<=time.time() and r.data.get('attempts',0)<8),None)
   if not row:return
   key=row.key;payload=row.data['payload']
  if not self.consent():return
  try:
   self.request('/v1/contributions',{**payload,'consent_version':CONSENT_VERSION,'rights_reference':self.rights})
   with self.sessions.begin() as db:
    row=db.get(PipelineStateRow,key)
    if row and row.data.get('payload')==payload:db.delete(row)
   self.last_success=time.time();self.last_error=None
  except Exception:
   with self.sessions.begin() as db:
    row=db.get(PipelineStateRow,key)
    if row:
     attempts=row.data.get('attempts',0)+1;row.data={**row.data,'attempts':attempts,'next_attempt':time.time()+min(86400,30*2**attempts)}
   self.last_error='Verifierade identitetskopplingar väntar på delning.'
 def seed_outbox(self):
  with self.sessions.begin() as db:
   marker=db.get(PipelineStateRow,'shared_analysis_revision')
   if marker and marker.data.get('revision')!=ANALYSIS_REVISION:
    db.execute(update(SyncOutboxRow).values(status='pending',reason=None,attempts=0,next_attempt=0))
   if marker:marker.data={'revision':ANALYSIS_REVISION}
   else:db.add(PipelineStateRow(key='shared_analysis_revision',data={'revision':ANALYSIS_REVISION}))
   known=set(db.scalars(select(SyncOutboxRow.match_id)).all())
   for mid in db.scalars(select(MatchRow.id).where(MatchRow.source=='demo')):
    if mid not in known:db.add(SyncOutboxRow(match_id=mid,status='pending',reason=None))
 def publish_one(self):
  if not self.configured or not self.rights or not self.consent():return
  with self.sessions() as db:
   row=db.scalar(select(SyncOutboxRow).where(SyncOutboxRow.status.in_(['pending','retry']),SyncOutboxRow.next_attempt<=time.time()).order_by(SyncOutboxRow.match_id))
   if not row:return self.publish_reused()
   mid=row.match_id
  try:
   packet=self.payload(mid)
   if not packet or not packet['observations']:
    with self.sessions.begin() as db:
     r=db.get(SyncOutboxRow,mid);r.status='waiting_source';r.reason='verified_esplay_reference_required'
    return
   # Recheck consent immediately before transmission, including a revoked opt-in.
   if not self.consent():return
   self.request('/v1/contributions',packet)
   with self.sessions.begin() as db:r=db.get(SyncOutboxRow,mid);r.status='sent';r.reason=None
   self.last_success=time.time();self.last_error=None
  except Exception as error:
   with self.sessions.begin() as db:
    r=db.get(SyncOutboxRow,mid);r.attempts+=1;r.status='retry' if r.attempts<8 else 'failed';r.reason=type(error).__name__;r.next_attempt=time.time()+min(86400,30*2**r.attempts)
   self.last_error='Delning kunde inte slutföras. Lokal scouting är tillgänglig.'
 def start(self):
  if not self.configured:return
  self.seed_outbox()
  self.stop.clear();self.thread=threading.Thread(target=self.loop,name='scout-sync',daemon=True);self.thread.start()
 def loop(self):
  while not self.stop.is_set():
   task=None
   with self.lock:
    if self.tasks:task=self.tasks.popleft()
   try:
    if task:self.refresh(*task)
    else:self.publish_one()
   except Exception:self.last_error='Delad databas kunde inte nås. Sparad scouting visas.'
   finally:
    if task:
     with self.lock:self.pending.discard(task)
    if not task:self.wake.wait(timeout=1);self.wake.clear()
 def close(self):
  self.stop.set();self.wake.set()
  if self.thread:self.thread.join(timeout=6)
