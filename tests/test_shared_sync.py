import json,hashlib
from urllib.parse import urlparse,parse_qs
from fastapi.testclient import TestClient
from backend.main import create_app
from tests.test_pipeline import fixture

def synthetic_match(digest):
 d=fixture();d.update(source='demo',parser_version='demo-v2',source_id=digest,map='de_mirage',played_at='2026-11-06T10:00:00Z');d['players']=[{'id':'76561198000000001','name':'Syntetisk spelare'},{'id':'76561198000000002','name':'Syntetisk motspelare'}]
 d['rounds'][0]['positions']=[{'player_id':p['id'],'t':t,'x':100,'y':100,'side':'ct' if i==0 else 't'} for i,p in enumerate(d['players']) for t in (1000,11000,21000,31000)]
 d['rounds'][0]['events']=[{'type':'kill','t':12000,'player_id':d['players'][0]['id'],'target_id':d['players'][1]['id']}]
 return d

class SyntheticSharedService:
 def __init__(self):self.matches={};self.calls=[]
 def __call__(self,path,payload=None):
  self.calls.append(path)
  if path=='/v1/contributions':self.matches.setdefault(payload['match_hash'],payload);return {'status':'stored'}
  if path.startswith('/v1/matches/'):return self.matches[path.split('/')[-1]]
  if path.startswith('/v1/identities'):
   ids=parse_qs(urlparse(path).query)['ids'][0].split(',');return {'identities':[i for p in self.matches.values() for i in p['identities'] if i['esplay_id'] in ids]}
  if path.startswith('/v1/observations'):
   q=parse_qs(urlparse(path).query);return {'matches':[{**p,'observations':[o for o in p['observations'] if o['player_id']==q['player_id'][0]]} for p in self.matches.values() if p['map']==q['map'][0]]}
  raise ValueError(path)

def test_two_installations_share_without_uploading_raw_demo_and_reuse_analysis(tmp_path,monkeypatch):
 service=SyntheticSharedService();raw=b'PBDEMS2\0synthetic-not-a-real-demo';digest=hashlib.sha256(raw).hexdigest()
 with TestClient(create_app('sqlite:///'+str(tmp_path/'a.db'))) as a,TestClient(create_app('sqlite:///'+str(tmp_path/'b.db'))) as b:
  sa=a.app.state.shared_sync;sb=b.app.state.shared_sync;sa.transport=sb.transport=service;sa.rights='synthetic-approval'
  d=synthetic_match(digest);assert a.post('/api/import/json',json=d).status_code==200
  a.post('/api/identities',json={'esplay_id':'123','player_id':d['players'][0]['id'],'source_url':'https://esplay.com/u/SyntheticVerifiedProfile'})
  sa.publish_one();assert not service.matches # opt-in is mandatory
  sa.set_consent(True);sa.publish_one();assert len(service.matches)==1
  uploaded=next(iter(service.matches.values()));assert 'players' not in uploaded and 'raw_demo' not in uploaded and 'name' not in json.dumps(uploaded)
  sb.refresh('esplay:123',None);sb.refresh(d['players'][0]['id'],'de_mirage')
  profile=b.get('/api/scouting?player_id=esplay:123&map=de_mirage').json();assert profile['matches']==1 and profile['metrics']
  assert b.get('/api/matches').json()==[]
  assert b.get('/api/scouting?player_id=esplay:123&map=de_nuke').json()['status']=='pending'
  # A newly selected artifact already analyzed by the other contributor never enters the native parser.
  q=b.app.state.import_queue;q.shared=sb
  b.post('/api/pipeline/plan',json={'references':[{'match_id':'Synthetic123','map':'de_mirage'}]})
  p=q.folder/'synthetic.dem';p.write_bytes(raw);q.attach('Synthetic123',p)
  monkeypatch.setattr('backend.pipeline.parse_demo',lambda *a,**k:(_ for _ in ()).throw(AssertionError('must reuse shared data')))
  mid=q.claim();q.execute(mid);assert q.list()[0]['status']=='complete' and q.list()[0]['reason']=='shared_reuse'
  # Local and shared copies of the same analysis do not double the evidence.
  b.post('/api/import/json',json=d)
  combined=b.get('/api/players/'+d['players'][0]['id']+'/profile?map=de_mirage').json()
  assert next(m for m in combined['metrics'] if m['metric']=='opening_duel')['denominator']==1
  sa.set_consent(False);n=len(service.calls);sa.publish_one();assert len(service.calls)==n

def test_shared_fetches_are_throttled_and_cross_site_triggers_rejected(client):
 s=client.app.state.shared_sync;s.transport=SyntheticSharedService();s.schedule('esplay:123');s.schedule('esplay:123');assert len(s.tasks)==1
 assert client.get('/api/scouting?player_id=76561198000000001&map=de_mirage',headers={'sec-fetch-site':'cross-site'}).status_code==403
from tests.test_pipeline import client


def test_shared_identity_expires_and_authoritative_revocation_clears_cache(tmp_path):
 import time
 from backend.database import SharedIdentityRow
 from backend.main import create_app
 app=create_app('sqlite:///'+str(tmp_path/'identity.db'))
 sync=app.state.shared_sync;sync.transport=lambda path,payload=None:{'identities':[]}
 with sync.sessions.begin() as db:db.add(SharedIdentityRow(esplay_id='123',player_id='76561198000000001',updated_at=time.time()-90000))
 assert sync.identity('123') is None
 sync.refresh('esplay:123',None)
 with sync.sessions() as db:assert db.get(SharedIdentityRow,'123') is None
 assert '123' in sync.negative_identities
