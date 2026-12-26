# Scout for Esplay

Which map should we pick? Have we played these five before? Open **Översikt** next to either team in an Esplay CS2 lobby to find out.

![A simulated Esplay veto showing the match counts behind each team's results](docs/images/veto.png)

## Install

[Chrome Web Store](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef) · [Download Scout 1.0.0](https://github.com/HampusSE/esplay-scout/releases/download/v1.0.0/esplay-scout-1.0.0.zip)

The store can lag behind GitHub during review. For the ZIP, extract it, open `chrome://extensions` or `brave://extensions`, enable developer mode and select **Load unpacked**. Choose the folder containing `manifest.json`. Keep just one copy of Scout enabled and reload your Esplay tab.

Scout is in Swedish. No Scout account, invitation or separate server is needed.

## Match day

- **Kartval** compares up to ten recent results per player. A win counts once even if five teammates share it. Expand a map for individual kills, deaths, assists and links to the scoreboards.
- **Hämta demos** finds recent matches for the selected map. [Review the list](docs/images/downloads.png) before using your Esplay quota. Already have a recording? Choose **Demobibliotek → Välj demos**. Scout analyzes it in the browser and saves the results locally.
- **Rundstart** shows [opening positions, duels and damage](docs/images/overview.png) from your saved matches. Switch between CT and T, then check 10, 20 or 30 seconds. Click a name for the rounds behind a number.
- **Mina anteckningar** keeps notes tied to a player's Esplay ID. Look for them in the extension popup next time you meet.

Scout works alongside Overtime for Esplay. The extensions have separate controls and storage.

## Build

Use Node.js 22, run `npm ci` and `npm run build`, then load `extension/dist`. The [development guide](docs/README.md) covers testing and the optional Python analyzer.

[Match guide](docs/MATCHDAG.md) · [Privacy](docs/PRIVACY.md) · [Map credits](docs/KARTOR.md)

Independent project, unaffiliated with Esplay or Valve. Scout uses the [MIT license](LICENSE). Third-party code and assets keep their licenses. The extension includes [cs2parser](https://github.com/osztenkurden/cs2parser/tree/f0b1934dbff28b5c972f714ce6064b3af595e143) under MPL 2.0. See `THIRD-PARTY.txt` in the ZIP for sources and notices.
