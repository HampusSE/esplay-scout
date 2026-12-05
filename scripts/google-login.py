"""Complete Google's documented manual SDK OAuth flow without logging the code.

The browser writes the visible one-time code to the private code file after the
operator approves Google's SDK permission screen. It is consumed once over stdin.
No access token, service-account key or browser session is extracted by this script.
"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import time


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--gcloud', required=True)
    parser.add_argument('--config', required=True)
    args = parser.parse_args()
    private = Path(__file__).resolve().parents[1] / 'data' / 'cloud'
    private.mkdir(parents=True, exist_ok=True)
    request_file = private / 'google-auth-request.json'
    code_file = private / 'google-auth-code.once'
    if code_file.exists():
        raise SystemExit('A previous code file exists; do not reuse a login code.')
    env = {**os.environ, 'CLOUDSDK_CONFIG': str(Path(args.config).resolve()),
           'CLOUDSDK_CORE_DISABLE_USAGE_REPORTING': 'true'}
    child = subprocess.Popen([str(Path(args.gcloud).resolve()), 'auth', 'login', 'seeberghampus@gmail.com',
        '--no-launch-browser', '--brief'], stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8', env=env)
    def observe():
        for line in child.stdout:
            match = re.search(r'https://accounts\.google\.com/\S+', line)
            if match:
                request_file.write_text(json.dumps({'url': match.group(0)}), encoding='utf-8')
                print('google_authorization_ready', flush=True)
    thread = threading.Thread(target=observe, daemon=True)
    thread.start()
    try:
        deadline = time.monotonic() + 900
        while child.poll() is None and time.monotonic() < deadline:
            if code_file.exists():
                code = code_file.read_text(encoding='utf-8').strip()
                code_file.unlink()
                if not re.fullmatch(r'[A-Za-z0-9_/-]{10,2048}', code):
                    raise ValueError('invalid_code_format')
                child.stdin.write(code + '\n')
                child.stdin.flush()
                child.stdin.close()
                break
            time.sleep(1)
        try:
            status = child.wait(timeout=max(1, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            child.kill()
            raise SystemExit('google_authorization_timed_out')
        print('google_authorization_succeeded' if status == 0 else 'google_authorization_failed', flush=True)
        if status:
            raise SystemExit(1)
    finally:
        if child.poll() is None:
            child.kill()
        child.wait()
        code_file.unlink(missing_ok=True)
        request_file.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
