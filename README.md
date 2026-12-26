# Scout for Esplay

I built Scout to answer a question I kept having in CS2 lobbies. Where does this player actually go at the start of a round?

Pick a team, CT or T, and 10, 20 or 30 seconds. Scout shows the most common positions it could identify on that map, how often each player took part in the opening duel and how often they dealt damage in the first 20 seconds. Click a name to check how many rounds went into each number.

![Scout match overview for a simulated Mirage lobby](docs/images/overview.png)

*Example data. The interface is in Swedish.*

## Try it

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef). The listing is unlisted, so use this direct link.

For manual installation, download the ZIP from [Releases](https://github.com/HampusSE/esplay-scout/releases/latest), extract it, and select the extracted folder through **Load unpacked** at `chrome://extensions` (enable developer mode first).

The 0.8 preview in this branch is a separate build. Run `npm ci` and `npm run build`, then load `extension/dist`. Disable any other copy of Scout while testing.

## In the lobby

Open **Översikt** next to either team or **Visa matchöversikt** in the extension. Compare both sides and click a player to switch between all available matches and the latest one. A missing result means Scout has no observation for that time.

Scout has a separate view for use with Overtime for Esplay. When Overtime adds form to a player row, Scout keeps its reports in the match overview. Each extension has its own settings and data.

Shared reports need a personal invite code, entered under **Profil och delning → Aktivera Scout**. You can also run the backend locally and import your own demos.

## Build

With Node.js 22 and Python 3.12:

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

Code: [MIT](LICENSE). Third-party assets keep their own licenses.
