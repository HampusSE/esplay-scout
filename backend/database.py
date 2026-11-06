import os
from pathlib import Path
from sqlalchemy import create_engine, ForeignKey, UniqueConstraint, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker
from sqlalchemy.types import JSON

class Base(DeclarativeBase): pass

class MatchRow(Base):
    __tablename__='matches'
    id: Mapped[int]=mapped_column(primary_key=True)
    source: Mapped[str]
    source_id: Mapped[str]
    map: Mapped[str]
    completeness: Mapped[str]
    imported_at: Mapped[str]
    payload: Mapped[dict]=mapped_column(JSON)
    __table_args__=(UniqueConstraint('source','source_id'),)

class PlayerRow(Base):
    __tablename__='players'
    id: Mapped[str]=mapped_column(primary_key=True)
    name: Mapped[str]
    last_observed: Mapped[str]

class IdentityRow(Base):
    __tablename__='identity_links'
    esplay_id: Mapped[str]=mapped_column(primary_key=True)
    player_id: Mapped[str]=mapped_column(ForeignKey('players.id',ondelete='CASCADE'))
    source_url: Mapped[str]

class ParticipantRow(Base):
    __tablename__='participants'
    match_id: Mapped[int]=mapped_column(ForeignKey('matches.id',ondelete='CASCADE'),primary_key=True)
    player_id: Mapped[str]=mapped_column(ForeignKey('players.id'),primary_key=True)
    sides: Mapped[list]=mapped_column(JSON)

class RoundRow(Base):
    __tablename__='rounds'
    id: Mapped[int]=mapped_column(primary_key=True)
    match_id: Mapped[int]=mapped_column(ForeignKey('matches.id',ondelete='CASCADE'))
    number: Mapped[int]
    data: Mapped[dict]=mapped_column(JSON)
    __table_args__=(UniqueConstraint('match_id','number'),)

class PositionRow(Base):
    __tablename__='positions'
    id: Mapped[int]=mapped_column(primary_key=True)
    round_id: Mapped[int]=mapped_column(ForeignKey('rounds.id',ondelete='CASCADE'),index=True)
    player_id: Mapped[str]=mapped_column(ForeignKey('players.id'),index=True)
    t: Mapped[float]
    data: Mapped[dict]=mapped_column(JSON)
    __table_args__=(UniqueConstraint('round_id','player_id','t'),)

class EventRow(Base):
    __tablename__='events'
    id: Mapped[int]=mapped_column(primary_key=True)
    round_id: Mapped[int]=mapped_column(ForeignKey('rounds.id',ondelete='CASCADE'),index=True)
    data: Mapped[dict]=mapped_column(JSON)

class ObservationRow(Base):
    __tablename__='observations'
    id: Mapped[int]=mapped_column(primary_key=True)
    match_id: Mapped[int]=mapped_column(ForeignKey('matches.id',ondelete='CASCADE'),index=True)
    player_id: Mapped[str]=mapped_column(ForeignKey('players.id'),index=True)
    data: Mapped[dict]=mapped_column(JSON)

class ProfileRow(Base):
    __tablename__='profiles'
    player_id: Mapped[str]=mapped_column(ForeignKey('players.id',ondelete='CASCADE'),primary_key=True)
    map: Mapped[str]=mapped_column(primary_key=True)
    side: Mapped[str]=mapped_column(primary_key=True)
    updated_at: Mapped[str]
    data: Mapped[dict]=mapped_column(JSON)

class ImportJobRow(Base):
    __tablename__='import_jobs'
    match_id: Mapped[str]=mapped_column(primary_key=True)
    map: Mapped[str|None]
    played_at: Mapped[str|None]
    status: Mapped[str]
    priority: Mapped[int]=mapped_column(default=0)
    attempts: Mapped[int]=mapped_column(default=0)
    next_attempt: Mapped[float]=mapped_column(default=0)
    updated_at: Mapped[float]
    artifact: Mapped[str|None]
    result_id: Mapped[int|None]=mapped_column(ForeignKey('matches.id',ondelete='SET NULL'))
    reason: Mapped[str|None]
    players: Mapped[list]=mapped_column(JSON,default=list)

class PipelineStateRow(Base):
    __tablename__='pipeline_state'
    key: Mapped[str]=mapped_column(primary_key=True)
    data: Mapped[dict]=mapped_column(JSON)


class SharedCacheRow(Base):
    __tablename__='shared_cache'
    player_id: Mapped[str]=mapped_column(primary_key=True)
    map: Mapped[str]=mapped_column(primary_key=True)
    updated_at: Mapped[float]
    data: Mapped[list]=mapped_column(JSON)
class SharedIdentityRow(Base):
    __tablename__='shared_identities'
    esplay_id: Mapped[str]=mapped_column(primary_key=True)
    player_id: Mapped[str]
    updated_at: Mapped[float]
class SyncOutboxRow(Base):
    __tablename__='sync_outbox'
    match_id: Mapped[int]=mapped_column(ForeignKey('matches.id',ondelete='CASCADE'),primary_key=True)
    status: Mapped[str]
    attempts: Mapped[int]=mapped_column(default=0)
    next_attempt: Mapped[float]=mapped_column(default=0)
    reason: Mapped[str|None]


def database(url=None):
    url=url or os.getenv('SCOUT_DATABASE_URL','sqlite:///./data/scout.db')
    if url.startswith('sqlite:///'):
        Path(url.removeprefix('sqlite:///')).parent.mkdir(parents=True,exist_ok=True)
    engine=create_engine(url,connect_args={'check_same_thread':False,'timeout':10} if url.startswith('sqlite') else {})
    if url.startswith('sqlite'):
        @event.listens_for(engine,'connect')
        def sqlite_fk(connection, _):
            connection.execute('PRAGMA foreign_keys=ON')
            connection.execute('PRAGMA busy_timeout=10000')
        with engine.connect() as connection:
            connection.exec_driver_sql('PRAGMA journal_mode=WAL')
    Base.metadata.create_all(engine)
    return sessionmaker(engine,expire_on_commit=False)
