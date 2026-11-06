"""Shared, attributed radar calibration and bounded landmark matching."""
import json, math
from pathlib import Path

MAPS=json.loads(Path(__file__).with_name('map-data.json').read_text(encoding='utf-8'))

def radar_point(map_name,x,y,space='world'):
    data=MAPS.get(map_name)
    if not data: return None
    c=data['calibration'];size=c['radarSize']
    if space=='radar': return x*size,y*size
    return (x-c['posX'])/c['scale'],(c['posY']-y)/c['scale']

def landmark(map_name,x,y,z=0,space='world'):
    data=MAPS.get(map_name)
    if not data: return None
    # Reference-only artwork for Nuke upper: do not label lower-floor coordinates.
    if map_name=='de_nuke' and z < -495: return None
    point=radar_point(map_name,x,y,space)
    px,py=point
    size=data['calibration']['radarSize']
    if not (0<=px<=size and 0<=py<=size): return None
    candidates=[]
    for region in data['callouts']:
        distance=math.hypot(px-region['x'],py-region['y'])
        if distance<=region['radius']: candidates.append((distance,region))
    if not candidates: return None
    candidates.sort(key=lambda item:item[0])
    # Avoid assigning a landmark on essentially equidistant boundaries.
    if len(candidates)>1 and candidates[1][0]-candidates[0][0]<5: return None
    distance,region=candidates[0]
    return {'name':region['name'],'label':'Nära '+region['name'],'method':'landmark-proximity','distance_px':round(distance,1),'approximate':True}
