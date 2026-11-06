"""Shared, attributed radar calibration and bounded landmark matching."""
import json, math, re, os
from pathlib import Path

MAPS=json.loads(Path(__file__).with_name('map-data.json').read_text(encoding='utf-8'))
LOCAL_PACK_DIR=Path(os.getenv('SCOUT_MAP_PACKS','data/map-packs')).resolve()

def load_local_packs():
    for path in LOCAL_PACK_DIR.glob('*.json'):
        if path.name=='coverage.json':continue
        try:
            pack=json.loads(path.read_text(encoding='utf-8-sig'));key=pack['map']
            if key not in MAPS or pack.get('version')!=1:continue
            c=pack['calibration']
            if not all(math.isfinite(c[k]) for k in ('posX','posY','scale','radarSize')) or c['scale']<=0 or c['radarSize']<=0:continue
            data=MAPS[key];data.update(calibration=c,layers=pack['layers'],volumes=pack['volumes'],image=pack.get('image') or data.get('image'),local_pack=True,geometry_source=pack['source'],local_license=pack['license'],overview_points=pack.get('overview_points',{}))
            data['geometry_regions']=len(data['volumes'])
            data['radar_status']='ready' if all(l.get('image') for l in data['layers']) else 'partial' if data.get('image') else 'blocked'
            data['license']=pack['license'];data['source']=None;data['callout_source']=None;data['asset_blocker']=None
            labels={}
            for volume in data['volumes']:
                origin=volume['origin'];px=(origin[0]-c['posX'])/c['scale'];py=(c['posY']-origin[1])/c['scale']
                layer=next((l['id'] for l in data['layers'] if l.get('min_z',-math.inf)<=origin[2]<l.get('max_z',math.inf)),'main')
                labels.setdefault((volume['name'],layer),{'name':volume['name'],'x':px,'y':py,'z':origin[2],'radius':0})
            data['callouts']=list(labels.values());data['regions']=[];data.pop('footprint',None)
        except (ValueError,KeyError,TypeError):continue
load_local_packs()

def public_maps():
    return {k:{a:b for a,b in m.items() if a not in ('volumes','footprint')} for k,m in MAPS.items()}

def inverse_entity(point,volume):
    # Source QAngle is pitch/yaw/roll, applied as Rz(yaw) Ry(pitch) Rx(roll).
    x,y,z=[point[i]-volume['origin'][i] for i in range(3)]
    p,yaw,r=map(math.radians,volume.get('angles',[0,0,0]))
    x,y=math.cos(yaw)*x+math.sin(yaw)*y,-math.sin(yaw)*x+math.cos(yaw)*y
    x,z=math.cos(p)*x-math.sin(p)*z,math.sin(p)*x+math.cos(p)*z
    y,z=math.cos(r)*y+math.sin(r)*z,-math.sin(r)*y+math.cos(r)*z
    scale=volume.get('scales',[1,1,1])
    if any(not math.isfinite(v) or abs(v)<1e-8 for v in scale):return None
    return [v/s for v,s in zip((x,y,z),scale)]

def exact_location(data,x,y,z,space):
    c=data['calibration']
    if space=='radar':
        px,py=rotate_point(x*c['radarSize'],y*c['radarSize'],c,-1)
        x,y=px*c['scale']+c['posX'],c['posY']-py*c['scale']
    names=set()
    for volume in data.get('volumes',[]):
        p=inverse_entity((x,y,z),volume)
        if p is None:continue
        for hull in volume['hulls']:
            # A 0.1 world-unit exclusion band avoids asserting a place on a boundary.
            if all(hull['min'][i]+.1<p[i]<hull['max'][i]-.1 for i in range(3)) and all(sum(plane[i]*p[i] for i in range(3))<plane[3]-.1 for plane in hull['planes']):
                names.add(volume['name']);break
    if len(names)==1:
        name=next(iter(names));return {'name':name,'label':name,'method':'game-volume','approximate':False}
    return None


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

def rotate_point(x,y,c,direction=1):
    angle=math.radians(c.get('rotation_degrees',0))*direction
    if not angle:return x,y
    center=c['radarSize']/2;x-=center;y-=center
    return center+math.cos(angle)*x-math.sin(angle)*y,center+math.sin(angle)*x+math.cos(angle)*y

def radar_point(map_name,x,y,space='world'):
    if not all(isinstance(v,(float,int)) and math.isfinite(v) for v in (x,y)) or space not in ('world','radar'):return None
    data=MAPS.get(map_name)
    if not data or not data.get('calibration'): return None
    c=data['calibration'];size=c['radarSize']
    if space=='radar': return x*size,y*size
    return rotate_point((x-c['posX'])/c['scale'],(c['posY']-y)/c['scale'],c)

def landmark(map_name,x,y,z=0,space='world'):
    if space not in ('world','radar') or not all(isinstance(v,(float,int)) and math.isfinite(v) for v in (x,y,z)):return None
    data=MAPS.get(map_name)
    if not data or not data.get('calibration'): return None
    if space=='radar' and not (0<=x<=1 and 0<=y<=1):return None
    if data.get('local_pack'):return exact_location(data,x,y,z,space)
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
