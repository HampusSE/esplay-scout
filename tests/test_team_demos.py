"""Synthetic protocol fixtures; real Esplay access is checked separately."""
import copy, gzip, io, socket, threading
from concurrent.futures import ThreadPoolExecutor
import pytest
from tests.test_pipeline import client, fixture
from backend import demo_downloads as downloads
from backend.analysis import latest_match_report, aggregate
from backend.database import ImportJobRow as Job, PipelineStateRow as State, MatchRow
from backend.schema import Match

MID='HqNMKdNpvGHh'
SID='76561198000000001'
SOURCE={'match_id':MID,'map':'de_mirage','links':[{'esplay_id':'123','player_id':SID,'source_url':'https://esplay.com/u/Synthetic'}]}

def test_match_date_agrees_with_public_match_timestamp():
    assert downloads.match_date(MID).startswith('2026-11-06T16:11:')
    with pytest.raises(ValueError):downloads.match_date('NotAnEsplayID')

def test_reservation_deduplicates_tabs_and_expires_without_storing_urls(client):
    q=client.app.state.import_queue;clock=[1000.];q.clock=lambda:clock[0]
    def prepare(_):return client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    with ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(prepare,range(4)))
    assert sum('lease' in result for result in results)==1
    assert len(q.list())==1
    clock[0]+=91
    second=prepare(0)
    assert second['lease']!=next(r['lease'] for r in results if 'lease' in r)
    with q.sessions() as db:
        assert set(db.get(State,'esplay-source:'+MID).data)=={'links','lease'}
    conflict={**SOURCE,'map':'de_nuke'}
    assert client.post('/api/pipeline/prepare-latest',json=conflict).status_code==409

def test_new_endpoints_require_extension_token(client):
    origin={'origin':'chrome-extension://synthetic-extension'}
    assert client.post('/api/pipeline/prepare-latest',json=SOURCE,headers=origin).status_code==403
    token=client.get('/api/extension/session',headers=origin).json()['token']
    assert client.post('/api/pipeline/prepare-latest',json=SOURCE,headers={**origin,'x-scout-token':token}).status_code==200

def test_authorized_download_to_queue_identity_and_single_match_report(client,monkeypatch):
    q=client.app.state.import_queue;service=client.app.state.demo_downloads
    monkeypatch.setattr(downloads,'public_target',lambda url: (None,['93.184.216.34']))
    service.fetcher=lambda url,path:path.write_bytes(b'PBDEMS2\0synthetic')
    def parser(path,source_id):
        d=fixture();d.update(source='demo',source_id=source_id,map='de_mirage',parser_version='demo-v2')
        d['players']=[{'id':SID,'name':'RenamedSynthetic'},{'id':'76561198000000002','name':'Opponent'}]
        r=d['rounds'][0]
        r['positions']=[{'player_id':SID,'side':'ct','x':0,'y':0,'t':1000},{'player_id':'76561198000000002','side':'t','x':100,'y':100,'t':1000}]
        r['events']=[{'type':'kill','player_id':SID,'target_id':'76561198000000002','t':15000}]
        return Match.model_validate(d)
    monkeypatch.setattr('backend.pipeline.parse_demo',parser)
    prepared=client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    request={'match_id':MID,'lease':prepared['lease'],'url':'https://demo.example/signed-secret'}
    assert client.post('/api/pipeline/download',json={**request,'lease':'0'*32}).status_code==422
    assert client.post('/api/pipeline/download',json=request).status_code==200
    service.close()
    assert q.claim()==MID;q.execute(MID)
    result=client.get('/api/scouting?player_id=esplay:123&map=de_mirage&side=ct').json()
    assert result['status']=='single_match',result
    assert 'Senaste Mirage-matchen' in result['text'] and '1/1 rundor' in result['text']
    assert result['matches']==1 and all(not m['sufficient'] for m in result['metrics'])
    assert result['latest_match']['played_at'].startswith('2026-11-06')
    assert q.list()[0]['status']=='complete' and q.storage()['files']==0
    assert client.post('/api/pipeline/prepare-latest',json=SOURCE).json()['status']=='complete'
    with q.sessions() as db:
        assert 'signed-secret' not in repr(db.get(State,'esplay-source:'+MID).data)
        assert db.get(MatchRow,q.list()[0]['result_id']).payload['played_at'].startswith('2026-11-06')

def test_cancel_during_download_cannot_resurrect_job(client,monkeypatch):
    q=client.app.state.import_queue;service=client.app.state.demo_downloads
    monkeypatch.setattr(downloads,'public_target',lambda url: (None,['93.184.216.34']))
    started=threading.Event();finish=threading.Event()
    def fetch(url,path):started.set();finish.wait(2);path.write_bytes(b'PBDEMS2\0test')
    service.fetcher=fetch
    p=client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    service.start(MID,'https://demo.example/file',p['lease']);assert started.wait(2)
    q.action(MID,'cancel');finish.set();service.close()
    assert q.list()[0]['status']=='cancelled' and q.storage()['files']==0

def test_provider_reuse_precedes_download_and_validates_player_and_map(client):
    from backend.versions import geometry_version
    shared=client.app.state.shared_sync
    packet={'match_hash':'a'*64,'provider_id':MID,'map':'de_mirage','analysis_version':1,'analysis_revision':1,'geometry_version':geometry_version('de_mirage'),'reusable':True,'played_at':downloads.match_date(MID),'observations':[{'player_id':SID,'round':1,'side':'ct','metric':'opening_duel','value':'Deltar'}]}
    calls=[]
    def transport(path,payload):calls.append(path);return copy.deepcopy(packet)
    shared.transport=transport
    result=client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    assert result['status']=='complete' and result['reason']=='shared_reuse'
    assert calls==['/v1/sources/'+MID]
    assert client.get('/api/scouting?player_id=esplay:123&map=de_mirage').json()['status']=='single_match'
    assert shared.reuse_provider(MID,'de_nuke',[SID]) is None
    assert shared.reuse_provider(MID,'de_mirage',['76561198000000003']) is None

def test_reused_identity_enrichment_requires_consent_and_survives_retry(client):
    from backend.versions import geometry_version
    shared=client.app.state.shared_sync;shared.rights='synthetic-approved-source'
    packet={'match_hash':'a'*64,'provider_id':MID,'map':'de_mirage','analysis_version':1,'analysis_revision':1,'geometry_version':geometry_version('de_mirage'),'reusable':True,'played_at':downloads.match_date(MID),'observations':[{'player_id':SID,'round':1,'side':'ct','metric':'opening_duel','value':'Deltar'}]}
    sent=[];shared.transport=lambda path,payload:sent.append((path,payload)) or packet
    shared.enqueue_reused(packet,SOURCE['links']);shared.publish_one();assert sent==[]
    shared.set_consent(True);shared.enqueue_reused(packet,SOURCE['links'])
    shared.set_consent(False);shared.publish_one();assert sent==[]
    shared.set_consent(True);shared.publish_one()
    assert len(sent)==1 and sent[0][0]=='/v1/contributions'
    assert sent[0][1]['identities'][0]['steam_id']==SID
    assert 'source_url' not in repr(sent[0][1]) and 'Synthetic' not in repr(sent[0][1])
    shared.publish_one();assert len(sent)==1

def test_release_allows_retry_without_another_tab_stealing_lease(client):
    p=client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    service=client.app.state.demo_downloads
    service.release(MID,'0'*32)
    assert 'lease' not in client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    service.release(MID,p['lease'])
    assert client.post('/api/pipeline/prepare-latest',json=SOURCE).json()['lease']!=p['lease']

def test_download_links_are_reserved_just_in_time_across_different_matches(client):
    first=client.post('/api/pipeline/prepare-latest',json=SOURCE).json()
    other={**SOURCE,'match_id':'HpRFnHfVjCBQ'}
    assert client.post('/api/pipeline/prepare-latest',json=other).json()['status']=='waiting_turn'
    client.app.state.demo_downloads.release(MID,first['lease'])
    assert client.post('/api/pipeline/prepare-latest',json=other).json()['lease']

@pytest.mark.parametrize('url',['http://demo.example/a','https://user:secret@demo.example/a','https://127.0.0.1/a','https://[::1]/a','https://demo.example:444/a'])
def test_download_rejects_unsafe_urls(url):
    with pytest.raises(ValueError):downloads.public_target(url)

def test_dns_rebinding_and_mixed_public_private_answers_rejected():
    def resolver(host,port,**kwargs):return [(socket.AF_INET,1,6,'',(ip,443)) for ip in ('93.184.216.34','127.0.0.1')]
    with pytest.raises(ValueError):downloads.public_target('https://demo.example/a',resolver)

def test_fetch_pins_redirects_and_bounds_decompression(tmp_path,monkeypatch):
    monkeypatch.setattr(downloads,'public_target',lambda url:(downloads.urlsplit(url),['93.184.216.34']))
    response=io.BytesIO(gzip.compress(b'PBDEMS2\0'+b'x'*2000));response.status=200;response.getheader=lambda key,default=None:default
    class Connection:
        def __init__(self,host,address):assert address=='93.184.216.34'
        def request(self,method,path,headers):assert 'Cookie' not in headers and 'Authorization' not in headers
        def getresponse(self):return response
        def close(self):pass
    monkeypatch.setattr(downloads,'PinnedConnection',Connection)
    monkeypatch.setattr(downloads,'LIMIT',1024)
    target=tmp_path/'demo.dem'
    with pytest.raises(downloads.DownloadError):downloads.fetch_demo('https://demo.example/a',target)
    assert list(tmp_path.iterdir())==[]

@pytest.mark.parametrize('mode',['valid','oversized','unknown_oversized','truncated','wrong_magic'])
def test_esplay_zstd_demo_is_streamed_and_invalid_output_is_removed(tmp_path,monkeypatch,mode):
    import zstandard
    raw=(b'PBDEMS2\0' if mode!='wrong_magic' else b'NOTADEMO')+b'x'*(4*1024*1024)
    compressed=zstandard.ZstdCompressor(write_content_size=mode!='unknown_oversized').compress(raw)
    if mode=='truncated':compressed=compressed[:-3]
    monkeypatch.setattr(downloads,'public_target',lambda url:(downloads.urlsplit(url),['93.184.216.34']))
    response=io.BytesIO(compressed);response.status=200
    response.getheader=lambda key,default=None:'zstd' if key=='Content-Encoding' else default
    class Connection:
        def __init__(self,host,address):pass
        def request(self,method,path,headers):pass
        def getresponse(self):return response
        def close(self):pass
    monkeypatch.setattr(downloads,'PinnedConnection',Connection)
    if mode in ('oversized','unknown_oversized'):monkeypatch.setattr(downloads,'LIMIT',1024)
    target=tmp_path/'match.dem'
    if mode=='valid':
        downloads.fetch_demo('https://demo.example/match.dem',target,allowed_hosts={'demo.example'})
        assert target.read_bytes()==raw
        assert not target.with_suffix('.download').exists()
    else:
        with pytest.raises((downloads.DownloadError,zstandard.ZstdError)):
            downloads.fetch_demo('https://demo.example/match.dem',target,allowed_hosts={'demo.example'})
        assert list(tmp_path.iterdir())==[]


def test_report_selects_one_latest_match_and_does_not_lower_habit_thresholds():
    rows=[{'source':'demo','source_id':source,'date':date,'metric':'position_20s','value':value,'round':1,'partial':False} for source,date,value in [('new','2026-11-08T10:00:00Z','Window'),('old','2026-11-07T10:00:00Z','A ramp')]]
    report=latest_match_report(rows)
    assert report['source_id']=='new' and report['metrics'][0]['denominator']==1
    assert 'Window' in report['tags'][0] and 'A ramp' not in repr(report)
    assert aggregate(rows)['status']=='insufficient'
    rows[1]['date']=None
    assert latest_match_report(rows)['scope']=='latest_analyzed_match'
