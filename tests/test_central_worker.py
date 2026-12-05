"""Central parser uses the same observations and never persists a browser session."""
from pathlib import Path
import subprocess
import pytest
from backend.central_worker import analyze, run_one
from backend.central_worker import Client
from backend.schema import Match
from tests.test_pipeline import fixture

SID = '76561198000000001'
OTHER = '76561198000000002'
JOB = {'match_id': 'HqNMKdNpvGHh', 'map': 'de_mirage', 'players': [SID],
       'url': 'https://demo.example/temporary', 'lease': 'synthetic-lease'}


def native_fixture(path, source_id):
    data = fixture()
    data.update(source='demo', source_id=source_id, map='de_mirage', parser_version='demo-v2')
    data['players'] = [{'id': SID, 'name': 'Private name'}, {'id': OTHER, 'name': 'Other name'}]
    data['rounds'][0]['positions'] = [
        {'player_id': SID, 'side': 'ct', 't': 1000, 'x': 0, 'y': 0},
        {'player_id': OTHER, 'side': 't', 't': 1000, 'x': 0, 'y': 0},
    ]
    data['rounds'][0]['events'] = [{'type': 'kill', 'player_id': SID, 'target_id': OTHER, 't': 15000}]
    return Match.model_validate(data)


def test_packet_excludes_names_cookies_urls_and_matches_local_definitions():
    paths = []
    def fetcher(url, path, **kwargs):
        paths.append(path)
        path.write_bytes(b'PBDEMS2\0synthetic')
    packet = analyze(JOB, fetcher, native_fixture, allowed_hosts={'demo.example'})
    assert packet['map'] == 'de_mirage'
    assert packet['provider_id'] == JOB['match_id']
    assert packet['played_at'].startswith('2026-11-06T16:11:')
    assert packet['identities'] == []
    assert all('name' not in r for r in packet['observations'])
    assert all(r['metric'] in ('opening_duel', 'damage_0_20s') for r in packet['observations'])
    assert len([r for r in packet['observations'] if r['metric'] == 'opening_duel']) == 2
    assert not paths[0].exists()
    assert 'temporary' not in str(packet)


@pytest.mark.parametrize('change', [{'map': 'de_nuke'}, {'players': ['76561198000000003']}])
def test_wrong_map_or_missing_players_fail_and_remove_raw_file(change):
    paths = []
    def fetcher(url, path, **kwargs):
        paths.append(path)
        path.write_bytes(b'PBDEMS2\0synthetic')
    with pytest.raises(ValueError):
        analyze({**JOB, **change}, fetcher, native_fixture)
    assert not paths[0].exists()


def test_download_failure_also_cleans_partial_file():
    paths = []
    def fetcher(url, path, **kwargs):
        paths.append(path)
        path.write_bytes(b'partial')
        raise ValueError('network_failure')
    with pytest.raises(ValueError):
        analyze(JOB, fetcher, native_fixture)
    assert not paths[0].exists()


def test_parser_timeout_removes_parent_spool_and_does_not_publish(monkeypatch):
    paths = []
    class FakeClient:
        hosts = {'demo.example'}
        calls = []
        def post(self, path, data): self.calls.append((path, data))
    client = FakeClient()
    def timeout(args, **kwargs):
        spool = Path(kwargs['env']['SCOUT_JOB_TMP'])
        paths.append(spool)
        (spool / 'partial.dem').write_bytes(b'partial')
        assert 'SCOUT_ANALYZER_TOKEN' not in kwargs['env']
        raise subprocess.TimeoutExpired(args, kwargs['timeout'])
    monkeypatch.setenv('SCOUT_ANALYZER_TOKEN', 'private-operator-secret')
    monkeypatch.setattr('backend.central_worker.subprocess.run', timeout)
    run_one(client, JOB)
    assert not paths[0].exists()
    assert client.calls == [('/v1/analysis/worker/finish', {
        'match_id': JOB['match_id'], 'lease': JOB['lease'], 'success': False})]


def test_probe_configuration_does_not_relax_the_normal_download_host_guard(monkeypatch):
    monkeypatch.setenv('SCOUT_ANALYZER_URL', 'https://synthetic.example')
    monkeypatch.setenv('SCOUT_ANALYZER_TOKEN', 'synthetic-analyzer-token')
    monkeypatch.delenv('SCOUT_ANALYZER_TOKEN_FILE', raising=False)
    monkeypatch.setenv('SCOUT_SYNC_RIGHTS_REFERENCE', 'synthetic-permitted-source')
    monkeypatch.setenv('SCOUT_DEMO_HOSTS', '')
    with pytest.raises(ValueError):
        Client()
    assert Client(require_hosts=False).hosts == set()
