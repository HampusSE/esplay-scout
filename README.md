# Scout for Esplay

A small Chrome/Brave extension I made for CS2. It shows scouting reports next to player names in Esplay lobbies, based on their past demos and the selected map.

![Demo lobby](docs/images/lobby.png)

*Example data, not a real match. The interface is in Swedish.*

## Try it

Build from source below, then load `extension/dist` through **Load unpacked** at `chrome://extensions` (enable developer mode first).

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

Open <http://127.0.0.1:8000> for the local dashboard. On macOS/Linux, use `.venv/bin/python` instead.

## Notes

This is a hobby project. Map coverage is incomplete, and reports depend on how many demos are available. One match doesn't tell you how someone always plays.

Not affiliated with Esplay or Valve. [Privacy](https://esplay-scout-shared.seeberghampus.workers.dev/privacy) · [Development](docs/README.md) · [Map credits](docs/KARTOR.md)

Code: [MIT](LICENSE). Third-party assets keep their own licenses.
