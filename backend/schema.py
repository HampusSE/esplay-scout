from typing import Literal
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, model_validator

class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class Player(Strict):
    id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=100)

class Position(Strict):
    player_id: str
    t: float = Field(ge=0)
    x: float
    y: float
    z: float = 0
    angle: float = 0
    side: Literal['ct','t','unknown'] = 'unknown'
    alive: bool = True
    region: str | None = None

class Event(Strict):
    type: str
    t: float = Field(ge=0)
    player_id: str | None = None
    target_id: str | None = None
    weapon: str | None = None
    damage: float | None = None
    x: float | None = None
    y: float | None = None

class Round(Strict):
    number: int = Field(ge=1)
    start: float = Field(ge=0)
    freeze_end: float = Field(ge=0)
    end: float = Field(ge=0)
    winner: str | None = None
    round_type: str = 'unknown'
    positions: list[Position]
    events: list[Event] = []

    @model_validator(mode='after')
    def valid_times(self):
        if not self.start <= self.freeze_end <= self.end:
            raise ValueError('Ogiltiga rundgränser')
        if any(not self.start <= p.t <= self.end for p in [*self.positions,*self.events]):
            raise ValueError('Position eller händelse ligger utanför rundan')
        keys=[(p.player_id,p.t) for p in self.positions]
        if len(keys)!=len(set(keys)): raise ValueError('Dubbla spelarpositioner')
        return self

class Match(Strict):
    version: Literal[1] = 1
    parser_version: str | None = None
    source: Literal['demo','esplay','synthetic']
    source_id: str = Field(min_length=1, max_length=128, pattern=r'^[\w.-]+$')
    map: str = Field(min_length=1, max_length=80)
    played_at: datetime | None = None
    completeness: Literal['complete','partial'] = 'partial'
    coordinate_space: Literal['world','radar']
    players: list[Player] = Field(min_length=1, max_length=64)
    rounds: list[Round] = Field(min_length=1, max_length=200)
    limitations: list[str] = []

    @model_validator(mode='after')
    def references(self):
        ids={p.id for p in self.players}
        if len(ids)!=len(self.players): raise ValueError('Dubbla spelaridentiteter')
        if len({r.number for r in self.rounds})!=len(self.rounds): raise ValueError('Dubbla rundnummer')
        for r in self.rounds:
            for p in r.positions:
                if p.player_id not in ids: raise ValueError('Okänd spelaridentitet')
            for e in r.events:
                if any(i is not None and i not in ids for i in (e.player_id,e.target_id)):
                    raise ValueError('Okänd händelseidentitet')
        return self
