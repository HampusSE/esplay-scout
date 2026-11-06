import copy
import pytest
from fastapi.testclient import TestClient
from backend.main import create_app
from backend.schema import Match
from backend.analysis import observations,aggregate
from backend.parsers import decode_esplay,normalize_world

def fixture():
    return {'source':'synthetic','source_id':'synthetic-1','map':'de_test','coordinate_space':'radar','players':[{'id':'test-player','name':'Syntetisk testspelare'}],'rounds':[{'number':1,'start':0,'freeze_end':1000,'end':40000,'positions':[{'player_id':'test-player','t':11000,'x':.2,'y':.4,'side':'ct'},{'player_id':'test-player','t':21000,'x':.3,'y':.4,'side':'ct'}]}]}

@pytest.fixture
def client(tmp_path):
    with TestClient(create_app('sqlite:///'+str(tmp_path/'test.db'))) as c: yield c

def test_end_to_end_duplicate_delete(client):
    data=fixture();r=client.post('/api/import/json',json=data);assert r.status_code==200,r.text
    mid=r.json()['match']['id']
    assert client.post('/api/import/json',json=data).json()['status']=='duplicate'
    assert client.get('/api/dashboard').json()['matches']==1
    assert client.get('/api/players').json()[0]['name']=='Syntetisk testspelare'
    profile=client.get('/api/players/test-player/profile?map=de_test&side=ct').json()
    assert profile['metrics'][0]['numerator']==0
    assert profile['metrics'][0]['denominator']==1
    assert not profile['metrics'][0]['sufficient']
    assert client.delete(f'/api/matches/{mid}').status_code==200
    assert client.get('/api/players').json()==[]

@pytest.mark.parametrize('change',[lambda d:d['rounds'][0].update(freeze_end=50000),lambda d:d['rounds'][0]['positions'][0].update(player_id='missing'),lambda d:d['rounds'][0]['positions'][0].update(t=50000),lambda d:d.update(token='secret')])
def test_invalid_import_atomic(client,change):
    d=fixture();change(d)
    assert client.post('/api/import/json',json=d).status_code==422
    assert client.get('/api/dashboard').json()['matches']==0

def test_no_stale_or_dead_samples():
    d=fixture();d['rounds'][0]['positions'][0]['alive']=False
    assert len(observations(Match.model_validate(d)))==1

def test_source_callout_cannot_override_coordinates():
    d=fixture();d['rounds'][0]['positions'][0]['region']='Inaktuellt källnamn'
    assert observations(Match.model_validate(d))[0]['value'] is None

def test_minimum_and_recency():
    rows=observations(Match.model_validate(fixture()))[:1]
    rows[0]['value']='Syntetisk namngiven region'
    assert not aggregate(rows)['metrics'][0]['sufficient']
    assert aggregate(rows,min_rounds=1,min_matches=1)['metrics'][0]['sufficient']
    assert aggregate(rows)['metrics'][0]['weighted_fraction'] is None

def test_coordinate_conversion():
    assert normalize_world(512,-512,0,0,1)==(.5,.5)
    with pytest.raises(ValueError):normalize_world(1,1,0,0,0)

def test_compact_delta_authorization_and_identity():
    # SYNTHETIC fixture derived from publicly inspected decoder, not captured Esplay data.
    round1=[1,0,40000,1,0,0,[[1000,[1,2000,4000,100,900]],[11000,[1,1000,-1000,0,10]]],[[2,12000,1,1,0,0]],1,1000,115000]
    other=copy.deepcopy(round1);other[0]=2
    raw={'v':1,'m':{'n':'de_test'},'p':[['synthetic',1,76561198000000000]],'r':[round1,other]}
    m=decode_esplay(raw,'fixture',[1]);assert len(m.rounds)==1
    p=m.rounds[0].positions[-1];assert p.x==pytest.approx(.3);assert p.y==pytest.approx(.3);assert p.angle==91
    assert m.players[0].id=='esplay:fixture:1'
    assert m.rounds[0].events[0].t==12000
    with pytest.raises(ValueError):decode_esplay(raw,'fixture',[])

def test_import_failure(client):
    assert client.post('/api/import/demo',files={'file':('bad.dem',b'invalid')}).status_code==422
    assert client.post('/api/import/demo',files={'file':('bad.txt',b'invalid')}).status_code==422

def test_partial_upgrade(client):
    data=fixture();client.post('/api/import/json',json=data)
    new=copy.deepcopy(data);new['rounds'][0]['positions'][0]['x']=.8
    assert client.post('/api/import/json',json=new).status_code==409
    new=copy.deepcopy(data);r=copy.deepcopy(data['rounds'][0]);r['number']=2;new['rounds'].append(r)
    assert client.post('/api/import/json',json=new).status_code==200
    assert client.get('/api/dashboard').json()['rounds']==2

def test_local_security(client):
    assert client.post('/api/import/json',json=fixture(),headers={'Origin':'https://evil.example'}).status_code==403
    assert client.get('/api/health',headers={'Host':'evil.example'}).status_code==403

def test_missing(client):
    assert client.get('/api/matches/999').status_code==404
    assert client.get('/api/players/missing/profile?map=de_test').status_code==404

def test_rebuild_is_repeatable(client):
    client.post('/api/import/json',json=fixture())
    for _ in range(2): assert client.post('/api/analysis/rebuild').json()['matches']==1
    p=client.get('/api/players/test-player/profile?map=de_test&side=ct').json()
    assert p['metrics'][0]['denominator']==1

def test_duplicate_demo_not_reparsed(client,monkeypatch):
    from backend import main
    calls=[]
    def parser(path,source_id):
        calls.append(source_id)
        data=fixture();data['source']='demo';data['source_id']=source_id;data['parser_version']='demo-v2'
        return Match.model_validate(data)
    monkeypatch.setattr(main,'parse_demo',parser)
    body=b'PBDEMS2\x00synthetic-test-only'
    assert client.post('/api/import/demo',files={'file':('fixture.dem',body)}).json()['status']=='imported'
    assert client.post('/api/import/demo',files={'file':('fixture.dem',body)}).json()['status']=='duplicate'
    assert len(calls)==1

def test_parser_upgrade_replaces_same_round_coverage(client):
    old=fixture();old['source']='demo'
    assert client.post('/api/import/json',json=old).status_code==200
    profile='/api/players/test-player/profile?map=de_test&side=ct'
    assert client.get(profile).json()['metrics']==[]
    new=copy.deepcopy(old);new['parser_version']='demo-v2'
    assert client.post('/api/import/json',json=new).json()['status']=='imported'
    assert client.get('/api/dashboard').json()['matches']==1
    assert client.get(profile).json()['metrics'][0]['denominator']==1
