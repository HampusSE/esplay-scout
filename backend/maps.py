"""Shared, attributed radar calibration and bounded landmark matching."""
import json, math, re
from pathlib import Path

MAPS=json.loads(Path(__file__).with_name('map-data.json').read_text(encoding='utf-8'))

def resolve_map_key(name):
    if name in MAPS: return name
    workshop=re.search(r'(?:^|/)workshop/(\d+)(?:/|$)',name)
    if workshop:
        return next((key for key,m in MAPS.items() if str(m.get('workshop_id'))==workshop[1]),None)
    return next((key for key,m in MAPS.items() if m.get('internal_name')==name),None)

def in_polygon(x,y,polygon):
    inside=False
    for i,(ax,ay) in enumerate(polygon):
        bx,by=polygon[i-1]
        if (ay>y)!=(by>y) and x<(bx-ax)*(y-ay)/(by-ay)+ax: inside=not inside
    return inside

def floor_id(map_name,z):
    data=MAPS.get(map_name,{})
    for layer in data.get('layers',[]):
        if z>=layer.get('min_z',-math.inf) and z<layer.get('max_z',math.inf): return layer['id']
    return 'main'

def radar_point(map_name,x,y,space='world'):
    data=MAPS.get(map_name)
    if not data or not data.get('calibration'): return None
    c=data['calibration'];size=c['radarSize']
    if space=='radar': return x*size,y*size
    return (x-c['posX'])/c['scale'],(c['posY']-y)/c['scale']

def landmark(map_name,x,y,z=0,space='world'):
    data=MAPS.get(map_name)
    if not data or not data.get('calibration'): return None
    # Reference-only artwork for Nuke upper: do not label lower-floor coordinates.
    if map_name=='de_nuke' and z < -495: return None
    point=radar_point(map_name,x,y,space)
    px,py=point
    size=data['calibration']['radarSize']
    if not (0<=px<=size and 0<=py<=size): return None
    if data.get('footprint') and sum(in_polygon(px,py,p) for p in data['footprint'])%2==0: return None
    for region in data.get('regions',[]):
        if region.get('min_z',-math.inf)<=z<region.get('max_z',math.inf) and in_polygon(px,py,region['polygon']):
            return {'name':region['name'],'label':region['name'],'method':'manual-region','approximate':False}
    # Mirage landmarks describe the main level, never the underpass below it.
    if map_name=='de_mirage' and z < -260: return None
    candidates=[]
    for region in data['callouts']:
        distance=math.hypot(px-region['x'],py-region['y'])
        if distance<=region['radius']: candidates.append((distance,region))
    if not candidates: return None
    candidates.sort(key=lambda item:item[0])
    if len(candidates)>1 and candidates[1][0]-candidates[0][0]<12:
        (d1,a),(d2,b)=candidates[:2]
        vx,vy=b['x']-a['x'],b['y']-a['y'];length=vx*vx+vy*vy
        u=((px-a['x'])*vx+(py-a['y'])*vy)/length if length else -1
        if .15<=u<=.85 and math.hypot(px-(a['x']+u*vx),py-(a['y']+u*vy))<20:
            names=sorted([a['name'],b['name']]); label='Mellan '+' och '.join(names)
            return {'name':label,'label':label,'method':'between','approximate':True}
        return None
    distance,region=candidates[0]
    return {'name':region['name'],'label':'Nära '+region['name'],'method':'landmark-proximity','distance_px':round(distance,1),'approximate':True}
