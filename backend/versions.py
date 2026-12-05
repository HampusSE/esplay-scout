import hashlib,json
from .maps import MAPS
ANALYSIS_VERSION=1
ANALYSIS_REVISION=1

def geometry_version(map_name):
    geometry=MAPS.get(map_name,{})
    return hashlib.sha256(json.dumps({'calibration':geometry.get('calibration'),'volumes':geometry.get('volumes')},sort_keys=True).encode()).hexdigest()
