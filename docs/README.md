# Development

`extension/` is the browser extension, `web/` the React dashboard, and `backend/` the Python demo analyzer. `cloud/` contains the optional shared API.

For the browser extension alone use Node 22, `npm ci` and `npm run build`. Load `extension/dist` in Chromium. The optional Python backend needs Python 3.12 and `pip install -r requirements-dev.txt`. Run `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000` from the repository root for the local dashboard.

## Checks

```powershell
npm run check
.venv/Scripts/python -m pytest -q
npm run test:cloud
npm run build
npx playwright install chromium
npm run test:e2e
.venv/Scripts/python scripts/package-extension.py
```

Keep the local backend running for browser tests. CI starts it automatically and uses synthetic data. Tests needing your own demo or map assets use `SCOUT_TEST_DEMO` and `SCOUT_LOCAL_MAP_TESTS`.

The extension ZIP and checksum are written to `release/`. Run `node scripts/capture-store-assets.mjs` to generate demo screenshots.

Run `node tests/browser-import.mjs` with `SCOUT_TEST_DEMO` pointing to a completed 5v5 Mirage demo. Optionally point `SCOUT_TEST_COMPRESSED` to a Zstandard copy of the same recording and `SCOUT_EXTENSION` to an unpacked release. This test uses a real extension in a disposable profile. It intercepts Esplay, the demo host and the browser permission response. It spends no download quota.

## More details

- [Lobby history and briefing rules](MATCHDAG.md)
- [Demo imports](IMPORT.md)
- [How the stats are calculated](METRIKER.md)
- [Maps and attribution](KARTOR.md)
- [Hosting the central analyzer](../deploy/README.md)

Keep demos, databases, access tokens, and extracted game assets out of Git.


## Overtime compatibility

After building Scout, run `node tests/compatibility.mjs <path-to-unpacked-Overtime>` with port 8000 free. It starts an isolated Chromium profile for each extension order. A temporary loopback server and an intercepted ten-player lobby supply example data. The test checks the Overtime player dialog, Scout team view, CT/T switching, map records, report history, private note isolation, narrow layout, disabling and restoring Overtime, and cleanup on replay navigation.

Each extension runs independently. Scout identifies its own players from match metadata. It skips Overtime controls and leaves their parent rows untouched. Scout does not request FACEIT data, read Overtime storage or depend on an Overtime extension ID. A change to Esplay's markup still needs a check in a real lobby.

For the optional real demo test, point `SCOUT_TEST_DEMO` at a local CS2 demo you are allowed to use. Run the browser suite against a disposable database on the default loopback port. The CI setup imports three synthetic matches.
