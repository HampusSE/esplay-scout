"""Valfri integration med verklig, lokalt tillhandahållen demo."""
import os
import pytest
from backend.parsers import parse_demo
from backend.analysis import observations

@pytest.mark.skipif(not os.getenv('SCOUT_TEST_DEMO'),reason='Ange SCOUT_TEST_DEMO för verklig demo')
def test_real_demo():
    match=parse_demo(os.environ['SCOUT_TEST_DEMO'])
    assert match.source=='demo'
    assert len(match.players)>=2
    assert match.rounds
    assert observations(match)
