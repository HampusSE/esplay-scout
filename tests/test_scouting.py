from tests.test_pipeline import client,fixture
from backend.schema import Match
from backend.analysis import aggregate,observations

def test_old_placeholders_never_become_public_names():
    rows=observations(Match.model_validate(fixture()))
    rows[0]['value']='Okänt område · Världscell -3,-4'
    result=aggregate(rows,min_rounds=1,min_matches=1)
    assert result['metrics'][0]['value'] is None
    assert result['status']=='insufficient'
    assert result['summary']==[]

def test_opening_duel_measures_events_not_aggression():
    data=fixture();data['players'].append({'id':'second','name':'Syntetisk motspelare'})
    r=data['rounds'][0]
    r['positions'] += [{'player_id':'test-player','t':1000,'x':.2,'y':.4,'side':'ct'},{'player_id':'second','t':1000,'x':.8,'y':.5,'side':'t'}]
    r['events']=[{'type':'kill','t':15000,'player_id':'test-player','target_id':'second'}]
    values=observations(Match.model_validate(data));duels=[v for v in values if v['metric']=='opening_duel']
    assert len(duels)==2 and all(v['value']=='Deltar' for v in duels)
    result=aggregate(duels,min_rounds=1,min_matches=1)
    assert result['metrics'][0]['numerator']==2
    assert 'första duellen' in result['summary'][0]
    assert 'aggression' in result['unsupported']

def test_compact_summary_requires_verified_identity_and_samples(client):
    data=fixture();data['players'][0]['id']='76561198000000001'
    for p in data['rounds'][0]['positions']:p['player_id']='76561198000000001'
    client.post('/api/import/json',json=data)
    assert client.get('/api/scouting?player_id=esplay:123&map=de_test').json()['text']=='Ingen scoutingdata'
    link={'esplay_id':'123','player_id':'76561198000000001','source_url':'https://esplay.com/u/SyntheticVerifiedProfile'}
    assert client.post('/api/identities',json=link).status_code==200
    result=client.get('/api/scouting?player_id=esplay:123&map=de_test').json()
    assert result['text']=='Ingen mätbar observation på vald sida'
    assert result['tags']==[] and result['matches']==1 and result['updated_at']
    assert result['metrics'] and all('evidence' not in m for m in result['metrics'])
    assert all(not m['sufficient'] for m in result['metrics'])
    assert client.get('/api/scouting?player_id=esplay:123').json()['status']=='waiting'
    assert client.get('/api/identities/resolve?esplay_id=123').json()['player_id']==link['player_id']
    mid=client.get('/api/matches').json()[0]['id'];client.delete('/api/matches/'+str(mid))
    assert client.get('/api/scouting?player_id=esplay:123').json()['status']=='missing'

def test_friendly_fire_is_not_an_opening_duel():
    data=fixture();data['players'].append({'id':'friend','name':'Syntetisk lagkamrat'})
    r=data['rounds'][0];r['positions'] += [{'player_id':'test-player','t':1000,'x':.2,'y':.4,'side':'ct'},{'player_id':'friend','t':1000,'x':.3,'y':.4,'side':'ct'}]
    r['events']=[{'type':'kill','t':5000,'player_id':'test-player','target_id':'friend'}]
    assert not [o for o in observations(Match.model_validate(data)) if o['metric']=='opening_duel']

def test_damage_and_routes_remain_observations_not_aggression(monkeypatch):
 from backend.maps import MAPS
 monkeypatch.setitem(MAPS,'de_synthetic',{'calibration':{'posX':0,'posY':0,'scale':1,'radarSize':1024},'callouts':[],'regions':[{'name':'Syntetiskt område','polygon':[[0,0],[300,0],[300,300],[0,300]]}]})
 d=fixture();d.update(map='de_synthetic',coordinate_space='world',source='demo',parser_version='demo-v2');d['players'].append({'id':'opponent','name':'Syntetisk motspelare'})
 r=d['rounds'][0];r['positions']=[{'player_id':'test-player','t':t,'x':100,'y':-100,'side':'ct'} for t in (1000,11000,21000,31000)]+[{'player_id':'opponent','t':1000,'x':150,'y':-150,'side':'t'}]
 r['events']=[{'type':'damage','t':5000,'player_id':'test-player','target_id':'opponent','damage':25}]
 rows=observations(Match.model_validate(d));damage=[o for o in rows if o['metric']=='damage_0_20s' and o['player_id']=='test-player'];route=[o for o in rows if o['metric']=='areas_10_30s']
 assert damage[0]['value']=='Gör skada' and route[0]['value'].count('Syntetiskt område')==3
 assert any(o['metric']=='position_0s' for o in rows)
 assert not any(o['metric'] in ('aggression','re-peek','rotation') for o in rows)


def test_batch_identity_survives_display_name_change_and_rejects_conflict(client):
    data=fixture(); steam='76561198000000001'; data['players'][0].update(id=steam,name='OldName')
    for position in data['rounds'][0]['positions']:position['player_id']=steam
    assert client.post('/api/import/json',json=data).status_code==200
    link={'esplay_id':'123','player_id':steam,'source_url':'https://esplay.com/u/OldName'}
    assert client.post('/api/identities',json=link).status_code==200
    data['source_id']='renamed-second-match';data['players'][0]['name']='NewName'
    assert client.post('/api/import/json',json=data).status_code==200
    assert client.get('/api/identities/batch?ids=123,456,123').json()=={'identities':{'123':steam}}
    # Another account cannot inherit statistics by using the old display name.
    assert client.get('/api/identities/batch?ids=456').json()=={'identities':{}}
    assert client.get('/api/identities/batch?ids=OldName').status_code==422
    assert client.get('/api/identities/batch?ids='+','.join(str(i) for i in range(21))).status_code==422


def test_name_change_updates_cached_profile_on_another_map(client):
 data=fixture();data['players'][0]['name']='OldName'
 client.post('/api/import/json',json=data)
 newer=fixture();newer['source_id']='new-name-other-map';newer['map']='de_other';newer['players'][0]['name']='NewName'
 client.post('/api/import/json',json=newer)
 old_map=client.get('/api/players/test-player/profile?map=de_test&side=ct').json()
 assert old_map['player']['name']=='NewName'
 assert old_map['metrics'][0]['matches']==1
