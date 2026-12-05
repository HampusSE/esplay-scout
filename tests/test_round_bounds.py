import pandas as pd
from backend.parsers import round_bounds
from backend.analysis import observations
from backend.schema import Match
from tests.test_pipeline import fixture

def test_previous_round_tail_is_not_freeze_end():
    data=pd.DataFrame({'game_time':[100,107,110,127,127.015625,140],'is_freeze_period':[False,True,True,True,False,False]})
    assert round_bounds(data)==(107000,127015.625,140000)

def test_unknown_freeze_transition_is_not_invented():
    assert round_bounds(pd.DataFrame({'game_time':[1,2],'is_freeze_period':[False,False]})) is None

def test_old_demo_parser_metrics_are_not_published():
    data=fixture();data['source']='demo'
    assert observations(Match.model_validate(data))==[]
    data['parser_version']='demo-v2'
    assert observations(Match.model_validate(data))
