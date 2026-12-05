# Development

`extension/` is the browser extension, `web/` the React dashboard, and `backend/` the Python demo analyzer. `cloud/` contains the optional shared API.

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

## More details

- [Demo imports](IMPORT.md)
- [How the stats are calculated](METRIKER.md)
- [Maps and attribution](KARTOR.md)
- [Hosting the central analyzer](../deploy/README.md)

Keep demos, databases, access tokens, and extracted game assets out of Git.
