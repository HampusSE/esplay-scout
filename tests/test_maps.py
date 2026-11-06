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
        assert data['calibration']['scale']>0
        assert (Path(__file__).resolve().parents[1]/'web/public'/data['image'].lstrip('/')).exists()

def test_real_coordinates_are_used_for_observation_names():
    from backend.schema import Match
    from backend.analysis import observations
    from tests.test_pipeline import fixture
    data=fixture();data['map']='de_mirage';data['coordinate_space']='world'
    data['rounds'][0]['positions'][0].update(x=-1120,y=-662)
    row=observations(Match.model_validate(data))[0]
    assert row['value']=='Nära Window'
    assert row['location']['approximate'] is True
    assert row['coordinate_space']=='world'
