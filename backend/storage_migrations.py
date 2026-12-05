"""One-way removal of redundant local indexes, with a recoverable SQLite backup."""
import json, sqlite3
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy import inspect
from .schema import Match


def compact_legacy_storage(engine, url):
    names=set(inspect(engine).get_table_names())
    legacy=names & {'rounds','positions','events'}
    if not legacy:return None
    if not url.startswith('sqlite:///') or url.endswith(':memory:'):
        raise RuntimeError('Legacy storage migration requires a file-backed SQLite backup')
    source=Path(engine.url.database).resolve()
    with engine.connect() as db:
        for row in db.exec_driver_sql('SELECT id,payload FROM matches'):
            match=Match.model_validate(json.loads(row.payload))
            for table,field in [('positions','positions'),('events','events')]:
                if table not in legacy:continue
                actual=db.exec_driver_sql(f'SELECT COUNT(*) FROM {table} p JOIN rounds r ON r.id=p.round_id WHERE r.match_id=?',(row.id,)).scalar()
                expected=sum(len(getattr(round,field)) for round in match.rounds)
                if actual!=expected:raise RuntimeError('Legacy rows differ from canonical match; migration stopped')
    folder=source.parent/'backups';folder.mkdir(exist_ok=True)
    backup=folder/(source.stem+'-before-storage-v2-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f')+'.sqlite')
    with sqlite3.connect(str(source)) as original, sqlite3.connect(str(backup)) as target:
        original.backup(target)
        if target.execute('PRAGMA integrity_check').fetchone()[0]!='ok':raise RuntimeError('Backup integrity check failed')
    with engine.begin() as db:
        for table in ('positions','events','rounds'):
            if table in legacy:db.exec_driver_sql('DROP TABLE '+table)
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as db:
        db.exec_driver_sql("VACUUM")
    return backup
