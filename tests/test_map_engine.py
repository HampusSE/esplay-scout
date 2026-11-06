import json,math,os
from pathlib import Path
import pytest
from backend.maps import MAPS,landmark,radar_point,exact_location,inverse_entity

@pytest.mark.parametrize('key',list(MAPS))
def test_registry_never_labels_invalid_positions(key):
 for v in (float('nan'),float('inf'),-float('inf')):assert landmark(key,v,0) is None
 assert landmark(key,1e12,1e12) is None
 if MAPS[key].get('calibration'):
  c=MAPS[key]['calibration'];assert radar_point(key,c['posX'],c['posY'])==(0,0)
 else:assert radar_point(key,0,0) is None

@pytest.mark.parametrize('key',['de_mirage','de_dust2','de_anubis','de_inferno','de_ancient','de_nuke','de_cache','de_vertigo','de_overpass','de_train'])
@pytest.mark.skipif(not os.getenv('SCOUT_LOCAL_MAP_TESTS'),reason='Requires private local CS2 map packs')
def test_local_source_volumes_identify_interior_points(key):
 p=Path(os.environ['SCOUT_LOCAL_MAP_TESTS'])/(key+'.json');d=json.loads(p.read_text(encoding='utf-8'));hits=0
 for v in d['volumes']:
  # Actual extraction currently supports full QAngle; this independent source-point
  # check exercises unrotated source volumes, present on every installed map.
  if any(abs(a)>1e-5 for a in v['angles']):continue
  for h in v['hulls']:
   center=[sum(p[i] for p in h['vertices'])/len(h['vertices']) for i in range(3)]
   world=[center[i]*v['scales'][i]+v['origin'][i] for i in range(3)]
   name=exact_location(d,*world,'world')
   if name:
    assert name['method']=='game-volume' and not name['approximate'];hits+=1
 assert hits>0
 assert all(l['image'] for l in d['layers'])

def test_inverse_entity_yaw_scale_and_overlapping_names():
 v={'origin':[100,200,10],'angles':[0,90,0],'scales':[2,2,2]}
 assert inverse_entity([100,202,10],v)==pytest.approx([1,0,0])
 h={'min':[-1,-1,-1],'max':[1,1,1],'planes':[[1,0,0,1],[-1,0,0,1],[0,1,0,1],[0,-1,0,1],[0,0,1,1],[0,0,-1,1]]}
 v={'name':'Syntetiskt rum','origin':[0,0,0],'angles':[0,0,0],'scales':[1,1,1],'hulls':[h]}
 d={'calibration':{'posX':0,'posY':0,'scale':1,'radarSize':1024},'volumes':[v]}
 assert exact_location(d,0,0,0,'world')['label']=='Syntetiskt rum'
 assert exact_location(d,1,0,0,'world') is None
 assert exact_location(d,0,0,2,'world') is None
 d['volumes'].append({**v,'name':'Annat rum'})
 assert exact_location(d,0,0,0,'world') is None

def test_explicit_radar_rotation_is_reversible(monkeypatch):
 from backend.maps import rotate_point
 c={'posX':0,'posY':0,'scale':1,'radarSize':1024,'rotation_degrees':90}
 monkeypatch.setitem(MAPS,'synthetic-rotation',{'calibration':c})
 p=radar_point('synthetic-rotation',100,-200)
 assert p==pytest.approx([824,100])
 assert rotate_point(*p,c,-1)==pytest.approx([100,200])
