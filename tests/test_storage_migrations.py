import json,sqlite3
import pytest
from sqlalchemy import create_engine,inspect
from backend.storage_migrations import compact_legacy_storage
from tests.test_pipeline import fixture,client


def legacy(tmp_path, mismatch=False):
    path=tmp_path/'old.db'
    with sqlite3.connect(path) as db:
        db.executescript("CREATE TABLE matches(id INTEGER PRIMARY KEY,payload TEXT); CREATE TABLE rounds(id INTEGER PRIMARY KEY,match_id INTEGER); CREATE TABLE positions(round_id INTEGER); CREATE TABLE events(round_id INTEGER);")
        data=fixture();db.execute('INSERT INTO matches VALUES(1,?)',(json.dumps(data),));db.execute('INSERT INTO rounds VALUES(1,1)')
        db.executemany('INSERT INTO positions VALUES(1)',[()]* (1 if mismatch else 2))
    return path,data


def test_legacy_storage_backup_preserves_canonical_data(tmp_path):
    path,data=legacy(tmp_path);engine=create_engine('sqlite:///'+str(path))
    backup=compact_legacy_storage(engine,str(engine.url))
    assert set(inspect(engine).get_table_names())=={'matches'}
    with sqlite3.connect(backup) as db:
        assert db.execute('SELECT COUNT(*) FROM positions').fetchone()[0]==2
        assert json.loads(db.execute('SELECT payload FROM matches').fetchone()[0])==data
    assert compact_legacy_storage(engine,str(engine.url)) is None


def test_legacy_storage_mismatch_never_drops_rows(tmp_path):
    path,_=legacy(tmp_path,True);engine=create_engine('sqlite:///'+str(path))
    with pytest.raises(RuntimeError,match='differ'):compact_legacy_storage(engine,str(engine.url))
    assert 'positions' in inspect(engine).get_table_names()


def test_import_updates_only_affected_profiles(client):
    a=fixture();client.post('/api/import/json',json=a)
    from backend.database import ProfileRow
    with client.app.state.sessions() as db:before=db.get(ProfileRow,('test-player','de_test','ct')).updated_at
    b=fixture();b['source_id']='different';b['players'][0]['id']='another'
    for p in b['rounds'][0]['positions']:p['player_id']='another'
    client.post('/api/import/json',json=b)
    with client.app.state.sessions() as db:assert db.get(ProfileRow,('test-player','de_test','ct')).updated_at==before
