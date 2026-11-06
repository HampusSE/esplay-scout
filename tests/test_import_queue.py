import json,time
from concurrent.futures import ThreadPoolExecutor
import pytest
from tests.test_pipeline import client,fixture
from backend.database import ImportJobRow as Job
from backend.pipeline import RetryImport

def ref(i,map='de_test'):return {'match_id':f'match-{i:04d}','map':map,'played_at':f'2026-11-{i%6+1:02d}'}
def plan(client,refs,**extra):return client.post('/api/pipeline/plan',json={'opponents':[],'map':'de_test','current_only':False,'references':refs,**extra})
def artifact(queue,source='synthetic-queue'):
 d=fixture();d['source_id']=source;p=queue.folder/(source+'.json');p.write_text(json.dumps(d),encoding='utf-8');return p

def test_deduplicate_50_references_36_matches_20_known(client):
 q=client.app.state.import_queue
 for i in range(20):
  d=fixture();d.update(source='esplay',source_id=ref(i)['match_id']);assert client.post('/api/import/json',json=d).status_code==200
 r=plan(client,[ref(i%36) for i in range(50)],opponents=[str(76561198000000001+i) for i in range(5)]).json()
 assert len(r['new_jobs'])==16 and len(q.list())==16
 assert r['history_status']=='permission_required'

def test_persistent_import_restart_and_profile_update(client):
 q=client.app.state.import_queue;plan(client,[ref(1)])
 q.attach(ref(1)['match_id'],artifact(q));assert q.claim()==ref(1)['match_id']
 q.recover();assert q.list()[0]['status']=='queued';mid=q.claim();q.execute(mid)
 assert q.list()[0]['status']=='complete'
 assert client.get('/api/players/test-player/profile?map=de_test').json()['metrics']
 assert plan(client,[ref(1)]).json()['new_jobs']==[]

def test_pause_cancel_resume_and_invalid_artifact(client):
 q=client.app.state.import_queue;mid=ref(2)['match_id'];plan(client,[ref(2)]);q.attach(mid,artifact(q))
 q.action(mid,'pause');assert q.claim() is None
 q.action(mid,'resume');q.action(mid,'cancel');assert q.claim() is None
 q.action(mid,'resume');q.configure(paused=True);assert q.claim() is None
 q.configure(paused=False);assert q.claim()==mid
 (q.folder/q.sessions().get(Job,mid).artifact).write_text('{}',encoding='utf-8');q.execute(mid)
 assert q.list()[0]['status']=='failed'

def test_backoff_and_retry_after(client):
 q=client.app.state.import_queue;now=[1000.];q.clock=lambda:now[0];mid=ref(3)['match_id'];plan(client,[ref(3)]);q.attach(mid,artifact(q));q.claim()
 q.fail(mid,'rate_limit',retry_after=120)
 assert q.claim() is None and q.list()[0]['next_attempt']==1120
 now[0]=1121;assert q.claim()==mid;q.fail(mid,'temporary');assert q.list()[0]['next_attempt']==1141

def test_quota_is_atomic_and_resets_by_week(client):
 q=client.app.state.import_queue;now=[1794000000.];q.clock=lambda:now[0]
 with ThreadPoolExecutor(max_workers=5) as pool:r=list(pool.map(lambda _:q.reserve_quota(3),range(8)))
 assert sum(r)==3;now[0]+=8*86400;assert q.reserve_quota(3)

def test_one_claim_and_priority(client):
 q=client.app.state.import_queue;plan(client,[ref(1,'de_other'),ref(2)],target=10)
 for j in q.list():q.attach(j['match_id'],artifact(q,j['match_id']))
 with ThreadPoolExecutor(max_workers=2) as pool:r=list(pool.map(lambda _:q.claim(),range(2)))
 assert set(r)=={ref(1)['match_id'],ref(2)['match_id']}
 assert q.list()[0]['match_id']==ref(2)['match_id']

def test_extension_write_requires_session_token(client):
 origin={'origin':'chrome-extension://testextension'}
 body={'opponents':[],'references':[]}
 assert client.post('/api/pipeline/plan',headers=origin,json=body).status_code==403
 assert client.get('/api/extension/session',headers={'origin':'https://evil.example'}).status_code==403
 token=client.get('/api/extension/session',headers=origin).json()['token']
 assert client.post('/api/pipeline/plan',headers={**origin,'x-scout-token':token},json=body).status_code==200
 assert client.post('/api/import/json',headers={**origin,'x-scout-token':token},json=fixture()).status_code==403

def test_artifact_spool_rejects_external_paths(client,tmp_path):
 q=client.app.state.import_queue;plan(client,[ref(1)])
 with pytest.raises(ValueError):q.attach(ref(1)['match_id'],tmp_path/'outside.dem')
 assert client.post('/api/pipeline/plan',json={'opponents':['user-name']}).status_code==422

def test_inbox_import_only_for_registered_matches(client):
 import os
 q=client.app.state.import_queue;mid=ref(1)['match_id'];plan(client,[ref(1)])
 p=q.inbox/(mid+'.dem');p.write_bytes(b'PBDEMS2\0test');os.utime(p,(time.time()-20,time.time()-20));q.scan_inbox()
 assert q.list()[0]['status']=='queued'

def test_cancelled_storage_can_be_cleared_without_losing_dedup(client):
 q=client.app.state.import_queue;mid=ref(9)['match_id'];plan(client,[ref(9)])
 q.attach(mid,artifact(q));q.action(mid,'cancel');assert q.storage()['files']==1
 assert q.cleanup()['removed']==1 and q.storage()['files']==0
 assert plan(client,[ref(9)]).json()['new_jobs']==[]
 q.action(mid,'resume');assert q.list()[0]['status']=='waiting_file'

def test_http_import_to_worker_to_scouting_is_automatic(client):
 import io
 q=client.app.state.import_queue;mid='synthetic-e2e-chain';sid='76561198000000001'
 d=fixture();d['source_id']=mid;d['players'][0]['id']=sid
 for p in d['rounds'][0]['positions']:p['player_id']=sid
 response=plan(client,[{'match_id':mid,'map':'de_test'}],opponents=[sid]);assert response.status_code==200
 assert client.get('/api/scouting',params={'player_id':sid,'map':'de_test'}).json()['status']=='missing'
 upload=client.post('/api/pipeline/jobs/'+mid+'/file',files={'file':('synthetic.json',json.dumps(d).encode(),'application/json')});assert upload.status_code==200
 q.start()
 try:
  deadline=time.time()+10
  while time.time()<deadline and q.list()[0]['status']!='complete':time.sleep(.05)
  assert q.list()[0]['status']=='complete'
  profile=client.get('/api/scouting',params={'player_id':sid,'map':'de_test'}).json()
  assert profile['matches']==1 and profile['metrics']
  assert client.get('/api/scouting',params={'player_id':sid,'map':'de_other'}).json()['matches']==0
 finally:q.close()

def test_local_download_is_discovered_without_manual_plan(client):
 import os
 q=client.app.state.import_queue;p=q.inbox/'HpSynthetic1.dem';p.write_bytes(b'PBDEMS2\0test');os.utime(p,(time.time()-20,time.time()-20));q.scan_inbox()
 assert q.list()[0]['match_id']=='HpSynthetic1' and q.list()[0]['status']=='queued'
 q.scan_inbox();assert len(q.list())==1
