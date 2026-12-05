import pytest
from backend.maps import radar_point,landmark,MAPS

def test_mirage_world_calibration_and_y_direction():
    assert radar_point('de_mirage',-3230,1713)==(0,0)
    assert radar_point('de_mirage',-1120,-662)==(422,475)
    assert radar_point('de_mirage',.5,.25,'radar')==(512,256)

def test_named_window_and_ct_spawn():
    assert landmark('de_mirage',-1120,-662)['name']=='Window'
    assert landmark('de_mirage',-1754,-1894)['name']=='CT Spawn'

def test_unknown_does_not_invent_a_callout():
    assert landmark('de_missing',1,2) is None
    assert landmark('de_mirage',-3230,1713) is None
    assert landmark('de_mirage',100000,100000) is None
    assert landmark('de_nuke',0,0,-600) is None

def test_all_map_assets_exist():
    from pathlib import Path
    for name,data in MAPS.items():
        if not data.get('image'):
            assert data['radar_status']=='blocked'
            assert data['asset_blocker']
            continue
        assert data['calibration']['scale']>0
        assert (Path(__file__).resolve().parents[1]/'web/public'/data['image'].lstrip('/')).exists()

def test_real_coordinates_are_used_for_observation_names():
    from backend.schema import Match
    from backend.analysis import observations
    from tests.test_pipeline import fixture
    data=fixture();data['map']='de_mirage';data['coordinate_space']='world'
    data['rounds'][0]['positions'][0].update(x=-1120,y=-662)
    row=observations(Match.model_validate(data))[0]
    assert row['value']=='Window'
    assert row['location']['approximate'] is False
    assert row['coordinate_space']=='world'

def test_between_region_and_distance_limits(monkeypatch):
    monkeypatch.setitem(MAPS,'synthetic-regions',{'calibration':{'posX':0,'posY':0,'scale':1,'radarSize':1024},'callouts':[{'name':'A','x':200,'y':200,'radius':60},{'name':'B','x':260,'y':200,'radius':60}]})
    assert landmark('synthetic-regions',230,-200)['label']=='Mellan A och B'
    assert landmark('synthetic-regions',200,-220)['label']=='Nära A'
    assert landmark('synthetic-regions',500,-500) is None

def test_wrong_floor_and_unplayable_area_are_not_named():
    assert landmark('de_mirage',-1120,-662,-400) is None
    assert landmark('de_mirage',-3230,1713,0) is None
    from backend.maps import floor_id
    assert floor_id('de_nuke',-496)=='lower'
    assert floor_id('de_nuke',-495)=='upper'
    assert floor_id('de_vertigo',11699)=='lower'
    assert floor_id('de_vertigo',11700)=='upper'

def test_official_esplay_pool_snapshot():
    import json
    from pathlib import Path
    pool=json.loads((Path(__file__).resolve().parents[1]/'backend/esplay-pool.json').read_text(encoding='utf-8'))
    assert len(MAPS)==len(pool['maps'])==51
    assert len([m for m in MAPS.values() if 'Matchmaking' in m['pools']])==9
    assert {m['esplay_id'] for m in MAPS.values()}=={m['id'] for m in pool['maps']}
    assert all(not m['flags']&1 for m in pool['maps'])

def test_workshop_id_is_resolved_without_guessing_names():
    from backend.maps import resolve_map_key
    assert resolve_map_key('workshop/3329387648/arbitrary_filename')=='workshop:3329387648'
    assert resolve_map_key('de_mirage')=='de_mirage'
    assert resolve_map_key('de_unknown') is None
    assert resolve_map_key('de_cbble') is None
