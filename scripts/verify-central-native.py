"""Operator-only comparison using an already authorized local demo, no network."""
import argparse
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
repository = Path(__file__).resolve().parents[1]
if (repository / 'backend').is_dir():
    sys.path.insert(0, str(repository))
from backend.central_worker import analyze
from backend.parsers import parse_demo

parser = argparse.ArgumentParser()
parser.add_argument('--demo', required=True)
parser.add_argument('--provider', required=True)
parser.add_argument('--map', required=True)
args = parser.parse_args()
job = {'match_id': args.provider, 'map': args.map, 'players': [],
       'url': 'https://unused.invalid/authorized-local-verification'}

def local_copy(url, path, **kwargs):
    shutil.copyfile(args.demo, path)

def native(path, source_id):
    match = parse_demo(path, source_id)
    job['players'] = [p.id for p in match.players]
    return match

started = time.monotonic()
packet = analyze(job, local_copy, native)
digest = hashlib.sha256(json.dumps(packet, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
try:
    import resource
    peak_mib = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
except ImportError:
    peak_mib = None
print(json.dumps({'map': packet['map'], 'observations': len(packet['observations']),
    'metrics': sorted({o['metric'] for o in packet['observations']}),
    'packet_digest': digest, 'seconds': round(time.monotonic() - started, 2),
    'peak_memory_mib': peak_mib}))
