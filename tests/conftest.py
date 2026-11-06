import os
# Portable regression tests use only redistributable built-ins. Local VPK packs are
# tested separately with explicit SCOUT_LOCAL_MAP_TESTS, never silently substituted.
os.environ['SCOUT_MAP_PACKS']=os.path.join(os.path.dirname(__file__),'fixtures','no-private-map-packs')
