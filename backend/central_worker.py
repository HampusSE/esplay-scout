"""Single central analyzer. All durable coordination belongs to the shared API.

No listening socket, browser cookies or user-supplied analysis packets. Run in a
resource-limited container; each native parse also has a hard subprocess timeout.
"""
import hashlib
from datetime import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from urllib.parse import urlsplit

from .demo_downloads import fetch_demo, match_date
from .parsers import parse_demo
from .analysis import observations
from .versions import ANALYSIS_VERSION, ANALYSIS_REVISION, geometry_version


def analyze(job, fetcher=fetch_demo, parser=parse_demo, allowed_hosts=None):
    if not re.fullmatch('[bcdfghjkmnpqrtvwBCDFGHJKMNPQRTVW]{12}', job['match_id']):
        raise ValueError('invalid_match')
    with tempfile.TemporaryDirectory(prefix='scout-analysis-', dir=os.getenv('SCOUT_JOB_TMP')) as directory:
        path = Path(directory) / 'match.dem'
        fetcher(job['url'], path, allowed_hosts=allowed_hosts)
        with path.open('rb') as source:
            source_hash = hashlib.file_digest(source, 'sha256').hexdigest()
        match = parser(path, source_hash)
        from .maps import resolve_map_key
        match.map = resolve_map_key(match.map) or match.map
        if match.map != job['map']:
            raise ValueError('demo_map_mismatch')
        ids = {p.id for p in match.players}
        if not job['players'] or not set(job['players']).issubset(ids):
            raise ValueError('demo_players_mismatch')
        match.played_at = datetime.fromisoformat(match_date(job['match_id']))
        values = []
        for item in observations(match):
            if not re.fullmatch(r'\d{17}', item['player_id']):
                continue
            if item['metric'].startswith('position_') and (
                not item.get('location') or item['location']['method'] != 'game-volume'
            ):
                continue
            values.append({k: item[k] for k in
                ('player_id', 'round', 'side', 'metric', 'value', 'x', 'y', 'z') if k in item})
        if not values or len(values) > 2500:
            raise ValueError('no_publishable_observations')
        # Profile names and browser-asserted Esplay aliases never become identity proofs.
        return {
            'match_hash': source_hash, 'provider_id': job['match_id'],
            'analysis_version': ANALYSIS_VERSION, 'analysis_revision': ANALYSIS_REVISION,
            'map': match.map, 'played_at': match.played_at.isoformat(),
            'geometry_version': geometry_version(match.map),
            'observations': values, 'identities': [],
        }


class Client:
    def __init__(self, require_hosts=True):
        self.url = os.environ['SCOUT_ANALYZER_URL'].rstrip('/')
        parsed = urlsplit(self.url)
        if parsed.scheme != 'https' or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
            raise ValueError('https_service_origin_required')
        token_file = os.getenv('SCOUT_ANALYZER_TOKEN_FILE')
        self.token = Path(token_file).read_text(encoding='utf-8').strip() if token_file else os.environ['SCOUT_ANALYZER_TOKEN']
        self.rights = os.environ['SCOUT_SYNC_RIGHTS_REFERENCE']
        self.hosts = {h.strip().lower() for h in os.environ['SCOUT_DEMO_HOSTS'].split(',') if h.strip()}
        if (require_hosts and not self.hosts) or not self.rights:
            raise ValueError('approved_source_configuration_required')

    def post(self, path, data):
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args):
                return None
        request = urllib.request.Request(self.url + path, data=json.dumps(data).encode(), headers={
            'Authorization': 'Bearer ' + self.token, 'Content-Type': 'application/json',
            'User-Agent': 'ScoutCentral/0.7 (+https://esplay-scout-shared.seeberghampus.workers.dev)',
        })
        with urllib.request.build_opener(NoRedirect).open(request, timeout=20) as result:
            raw = result.read(1024 * 1024 + 1)
            if len(raw) > 1024 * 1024:
                raise ValueError('response_too_large')
            return json.loads(raw)


def run_one(client, job):
    # The child receives a short-lived URL over stdin, never a command argument/file.
    child_env = {k: v for k, v in os.environ.items() if not (
        k.startswith('SCOUT_') or k.startswith('CLOUDFLARE_') or k.startswith('CF_')
    )}
    child_env['SCOUT_DEMO_HOSTS'] = ','.join(sorted(client.hosts))
    if os.getenv('SCOUT_MAP_PACKS'):
        child_env['SCOUT_MAP_PACKS'] = os.environ['SCOUT_MAP_PACKS']
    success = False
    try:
        # Parent-owned spool is removed even if the parser is killed on timeout.
        with tempfile.TemporaryDirectory(prefix='scout-job-') as spool:
            child_env['SCOUT_JOB_TMP'] = spool
            result = subprocess.run([sys.executable, '-m', 'backend.central_worker', '--once'],
                input=json.dumps(job), text=True, encoding='utf-8', capture_output=True,
                timeout=660, env=child_env, check=True)
        packet = json.loads(result.stdout)
        client.post('/v1/analysis/worker/check', {'match_id': job['match_id'], 'lease': job['lease']})
        client.post('/v1/contributions', {
            **packet, 'consent_version': 'scout-share-v1', 'rights_reference': client.rights,
        })
        success = True
    except Exception:
        # Never print native stderr, URLs, packets, tokens or exception request objects.
        print('analysis_failed', flush=True)
    finally:
        client.post('/v1/analysis/worker/finish', {
            'match_id': job['match_id'], 'lease': job['lease'], 'success': success,
        })


def main():
    if sys.argv[1:] == ['--probe']:
        # Authenticate and register health without downloading or claiming a job.
        client = Client(require_hosts=False)
        client.post('/v1/analysis/worker/heartbeat', {})
        print('central_connection_verified', flush=True)
        return
    if sys.argv[1:] == ['--once']:
        job = json.loads(sys.stdin.read(24577))
        try:
            packet = analyze(job, allowed_hosts=set(os.environ['SCOUT_DEMO_HOSTS'].split(',')))
            sys.stdout.write(json.dumps(packet, ensure_ascii=False))
        except Exception:
            sys.exit(1)
        return
    client = Client()
    stop = threading.Event()
    def heartbeat():
        while not stop.wait(20):
            try:
                client.post('/v1/analysis/worker/heartbeat', {})
            except Exception:
                pass
    thread = threading.Thread(target=heartbeat, daemon=True)
    thread.start()
    try:
        while True:
            try:
                result = client.post('/v1/analysis/worker/claim', {})
                if result['job']:
                    run_one(client, result['job'])
                else:
                    time.sleep(10)
            except Exception:
                print('central_connection_unavailable', flush=True)
                time.sleep(20)
    finally:
        stop.set()


if __name__ == '__main__':
    main()
