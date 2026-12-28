# Scout for Esplay

[Svenska](README.md) · **English**

Which map should you ban first? Scout lets you compare both teams’ results in the Esplay lobby. If you have CS2 demos featuring your opponents, you can also see how they usually start a round.

**[Install in Chrome or Brave](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef?hl=en)** · [Map example (Swedish)](https://esplay-scout-shared.seeberghampus.workers.dev/) · [Download 1.2.0 (ZIP)](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip)

[![Map win rates and match counts for two sample teams](assets/store/1.2.0/01-veto.png)](assets/store/1.2.0/01-veto.png)

## Compare maps in the lobby

Both teams in the [example lobby](https://esplay-scout-shared.seeberghampus.workers.dev/) have a **75%** win rate on Nuke. One won 3 of 4 matches, the other 9 of 12. Scout shows both the percentage and the match count.

The example and Scout’s controls are in Swedish.

1. Reload your match tab on [Esplay](https://esplay.com/). Choose **Översikt** beside a team, then **Hämta matchhistorik** to fetch results. Already picked a map? Look under **Matchhistorik**.
2. Open a map to see which matches count toward the win rate. If five teammates won the same match, it counts as one win.
3. Use **Kvar** to hide banned maps. **Jämförbara** narrows the remaining maps to those with at least three matches per team covering at least half of each lineup. Filters only appear when they change the list.

Scout checks up to ten results per player. Click a result under **Spelarnas form** to open that match on Esplay. [See the player form panel](assets/store/1.2.0/03-form.png). You can compare teams without a demo or a Scout account.

## Where do opponents usually play 10 seconds into a round?

Already have a demo? Choose **Demobibliotek → Välj demos**. Scout analyzes the file and saves the results in your browser. The file stays on your device.

To download demos from Esplay once the map is set, choose **Hämta demos** and [review the match list](docs/images/downloads.png) before confirming. Downloads can count against your quota even if you stop the analysis.

Once the map is set and Scout matches players to your demos, open **Rundstart**. Pick CT or T to check a player’s usual position after **10, 20 or 30 seconds**. Click their name to see the individual rounds.

[See an example report](assets/store/1.2.0/02-reads.png). Scout can also highlight players who often take the first duel or deal damage in the first 20 seconds. The time selector only affects positions.

To remember something about a player, open Scout in your browser, select the player and write a note. Scout links it to their Esplay ID and shows it when you open the extension next time you meet. Find all your notes under **Demobibliotek → Mina anteckningar**.

[Overtime](https://github.com/HampusSE/esplay-faceit-overhaul) adds FACEIT Elo and player stats to the scoreboard. Scout also works on its own.

## Install from ZIP

The Chrome Web Store updates the extension automatically. If it still lists an older version, [download 1.2.0 here](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip).

1. Extract the ZIP and keep the folder in place. Disable other copies of Scout.
2. Open `chrome://extensions` or `brave://extensions`. Enable **Developer mode** and choose **Load unpacked**.
3. Select the folder containing `manifest.json` and reload [Esplay](https://esplay.com/).

Missing controls? Open Scout and choose **Ladda om matchfliken**. The version appears at the bottom.

## Build locally

Use Node.js 22 and run these commands from the project root.

```sh
npm ci
npm run build
```

Load `extension/dist` in your browser. The [development guide](docs/README.md) covers testing and the optional Python analyzer.

In Swedish · [Match guide](docs/MATCHDAG.md) · [Privacy policy](docs/PRIVACY.md) · [Maps and callouts](docs/KARTOR.md)

Independent project, unaffiliated with Esplay or Valve. Scout uses the [MIT license](LICENSE). Third-party code and assets keep their licenses. The extension includes [cs2parser](https://github.com/osztenkurden/cs2parser/tree/f0b1934dbff28b5c972f714ce6064b3af595e143) under MPL 2.0. See `THIRD-PARTY.txt` in the ZIP for sources and notices.
