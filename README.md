# Scout for Esplay

A browser extension that shows CS2 scouting reports next to player names in an Esplay match lobby. Reports use demo data and are filtered by the selected map and CT/T side.

Scout is an independent project, not affiliated with Esplay or Valve. The interface is in Swedish.

![Scout reports in a demonstration match lobby](docs/images/lobby.png)

*The screenshot uses synthetic players and match data.*

## What it does

- Shows saved scouting before a match starts, including while new demos are being processed.
- Links players through verified Esplay IDs and SteamID64 rather than display-name matching.
- Imports CS2 demos through a local analysis service, with a queue and an optional watched folder.
- Reads shared reports through a hosted service. Central demo analysis requires personal access, separate consent, and an available analysis worker.
- Displays the amount of evidence behind a report. A single match is an observation, not an established playing pattern.

Map support varies. The repository includes seven attributed SVG radar maps; some position analysis requires additional local map assets that are not distributed here. See [map support and attribution](docs/KARTOR.md) and [metric definitions](docs/METRIKER.md).

## Run locally

Use Node.js 22 and Python 3.12 to match CI. Run these commands from the repository root in PowerShell:

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
npm ci
npm run build
.venv/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

On macOS or Linux, replace `.venv/Scripts/python` with `.venv/bin/python`.

Open <http://127.0.0.1:8000> to import your own `.dem` files and inspect reports. Local data is stored in SQLite under `data/`, which is ignored by Git. Set `SCOUT_DEMO_INBOX` to enable a watched import folder. The import queue removes its working copy after successful analysis, not the original file.

To load the extension:

1. Open `chrome://extensions` or `brave://extensions` and enable developer mode.
2. Select **Load unpacked** and choose `extension/dist`.
3. Open an Esplay match lobby. After rebuilding, reload the extension and the Esplay page.

The extension's dashboard also works without a local web server when connected to the hosted service. Hosted access is invitation-based: activate a personal code under **Profil och delning → Aktivera Scout**, or import an existing personal connection file. Building the project does not grant hosted access. Keep connection files private.

## Project layout

| Directory | Purpose |
| --- | --- |
| `extension/` | TypeScript browser extension and lobby integration |
| `web/` | React dashboard |
| `backend/` | FastAPI service, demo parsing, SQLite storage, and analysis queue |
| `cloud/` | Cloudflare Worker, D1 migrations, and shared scouting API |
| `deploy/` | Docker-based central analyzer and operator setup |
| `tests/` | Python regression tests and Playwright browser tests |

See the [documentation index](docs/README.md) for deployment instructions and earlier release notes. Those notes record past checks; they do not establish the current availability of the hosted service.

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

For local browser tests, keep the backend running on port 8000. CI starts its own service and imports synthetic fixtures. Tests that need a real demo or private map assets are opt-in through `SCOUT_TEST_DEMO` and `SCOUT_LOCAL_MAP_TESTS`.

The packaging script writes a ZIP and SHA-256 checksum under `release/`, using an explicit list of extension files. To reproduce the demonstration screenshots after building:

```text
node scripts/capture-store-assets.mjs
```

## Data and assets

Raw demos and voice recordings are not uploaded as scouting contributions. Shared analysis contains derived match observations. See the [privacy page](https://esplay-scout-shared.seeberghampus.workers.dev/privacy) for the hosted service's data handling.

Third-party map artwork retains its attribution in [docs/KARTOR.md](docs/KARTOR.md). Extracted Valve map assets, private databases, access tokens, and personal connection files must stay outside the repository and release packages.

Support: seeberghampus@gmail.com
