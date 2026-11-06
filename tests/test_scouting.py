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
    assert result['text']=='Otillräcklig data'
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
