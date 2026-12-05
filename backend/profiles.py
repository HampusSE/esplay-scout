from .versions import ANALYSIS_REVISION
"""Profile query and incremental materialization, independent of HTTP routes."""
import os
from datetime import datetime,timezone
from sqlalchemy import select,delete,tuple_
from .database import MatchRow,PlayerRow,ProfileRow,ObservationRow
from .analysis import aggregate
from .parsers import DEMO_PARSER_VERSION

def rules_signature():
    return {'version':ANALYSIS_REVISION,'presentation':2,'day':datetime.now(timezone.utc).date().isoformat(),'rounds':os.getenv('SCOUT_MIN_ROUNDS','10'),'matches':os.getenv('SCOUT_MIN_MATCHES','3'),'half_life':os.getenv('SCOUT_HALF_LIFE_DAYS','60')}

def profile_observations(db,player_id=None,map_name=None,affected=None):
    query=select(ObservationRow,MatchRow.map).join(MatchRow,ObservationRow.match_id==MatchRow.id).where(
        (MatchRow.source!='demo') | (MatchRow.payload['parser_version'].as_string()==DEMO_PARSER_VERSION))
    if player_id is not None:query=query.where(ObservationRow.player_id==player_id)
    if map_name is not None:query=query.where(MatchRow.map==map_name)
    if affected is not None:query=query.where(tuple_(ObservationRow.player_id,MatchRow.map).in_(affected))
    return db.execute(query.order_by(MatchRow.imported_at,ObservationRow.id)).all()

def materialize_profiles(db,affected=None):
    db.flush()
    if affected is not None and not affected:return
    query=delete(ProfileRow)
    if affected is not None:query=query.where(tuple_(ProfileRow.player_id,ProfileRow.map).in_(affected))
    db.execute(query)
    people_query=select(PlayerRow)
    if affected is not None:people_query=people_query.where(PlayerRow.id.in_({p for p,_ in affected}))
    people={p.id:p for p in db.scalars(people_query)}
    grouped={}
    for observation,map_name in profile_observations(db,affected=affected):
        key=(observation.player_id,map_name,observation.data['side'])
        grouped.setdefault(key,[]).append(observation.data)
    for (player_id,map_name,side),values in grouped.items():
        player=people[player_id]
        result={'player':{'id':player.id,'name':player.name},'map':map_name,'side':side,**aggregate(values)}
        db.add(ProfileRow(player_id=player_id,map=map_name,side=side,updated_at=datetime.now(timezone.utc).isoformat(),data={'rules':rules_signature(),'profile':result}))

