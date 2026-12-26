# Scout for Esplay

Open **Översikt** next to either team in an Esplay CS2 lobby. Check which maps both sides have played, spot returning opponents and save a private note for next time.

![Map comparison during a simulated Esplay veto](docs/images/veto.png)

*Example lobby. The interface is in Swedish.*

## Try the 0.9 preview

Run `npm ci` and `npm run build`, then load `extension/dist` through **Load unpacked** at `chrome://extensions`. Enable developer mode first and disable any other copy of Scout while testing.

The [Chrome Web Store listing](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef) and [GitHub releases](https://github.com/HampusSE/esplay-scout/releases/latest) are separate from this preview.

## In the lobby

- **Kartval** uses up to ten public results per player. Matches count once per side, even if five teammates share them. Expand a map to see the scores and match links.
- **Rundstart** shows [opening positions, duels and damage](docs/images/overview.png) from recorded rounds. Pick CT or T, then 10, 20 or 30 seconds. Click a name for the evidence or copy a short summary to share with your team.
- **Mina anteckningar** lives in the extension popup. Notes follow the player's Esplay ID and stay in this browser profile.

Map history and notes work without a code. Demo reports need a personal invite under **Profil och delning** or a local analyzer. [How Scout selects results](docs/MATCHDAG.md)

When Overtime for Esplay displays player stats, Scout keeps its reports in the team overview. The extensions have separate settings and data.

## Build

For local analysis, use Node.js 22 and Python 3.12.

```powershell
npm ci
npm run build
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open <http://127.0.0.1:8000> for the local dashboard. In a player report, expand a position and click a linked round to jump to the recorded moment on the radar. On macOS/Linux, use `.venv/bin/python` instead.

## Notes

Map coverage varies. Counts include only measurable rounds on the chosen side. A single demo describes one game. [How Scout counts rounds](docs/METRIKER.md)

Not affiliated with Esplay or Valve. [Privacy](https://esplay-scout-shared.seeberghampus.workers.dev/privacy) · [Development](docs/README.md) · [Map credits](docs/KARTOR.md)

The code uses the [MIT license](LICENSE). Third-party assets keep their own licenses.
