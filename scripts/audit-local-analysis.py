"""Aggregate-only audit of real local demos; never emits player IDs or raw replay data."""
import json
from collections import defaultdict
from sqlalchemy import select
from backend.database import database,MatchRow,ObservationRow
from backend.maps import MAPS,landmark

def audit():
 result=defaultdict(lambda:{'demos':0,'position_samples':0,'exact_named':0,'consistent':0})
 with database()() as db:
  matches=db.execute(select(MatchRow.id,MatchRow.map).where(MatchRow.source=='demo',MatchRow.payload['parser_version'].as_string()=='demo-v2')).all()
  for mid,map_name in matches:
   record=result[map_name];record['demos']+=1
   for row in db.scalars(select(ObservationRow).where(ObservationRow.match_id==mid)):
    o=row.data
    if not o['metric'].startswith('position_'):continue
    record['position_samples']+=1
    if o.get('location',{} ) and o['location']['method']=='game-volume':
     record['exact_named']+=1
     current=landmark(map_name,o['x'],o['y'],o['z'],o['coordinate_space'])
     if current and current['label']==o['value']:record['consistent']+=1
  for record in result.values():
   if record['consistent']!=record['exact_named']:raise ValueError('Rebuild local analysis before auditing')
 return {'maps':dict(result),'registry_maps':len(MAPS),'exact_geometry_maps':sum(bool(m.get('volumes')) for m in MAPS.values()),'limitations':'Uncovered and ambiguous positions retain no callout.'}
if __name__=='__main__':print(json.dumps(audit(),ensure_ascii=False,indent=2))
