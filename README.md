# Scout för Esplay

Scout är ett tillägg för **kartval och demoanalys i CS2**. Jämför lagen direkt i matchlobbyn på Esplay och se hur motståndarna brukar öppna rundor i dina sparade demos.

**[Installera Scout i Chrome eller Brave](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef?hl=sv)** · [Hämta 1.2.0 (.zip)](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip) · [Matchguide](docs/MATCHDAG.md) · [English](#scout-for-esplay)

Chrome Web Store uppdaterar tillägget automatiskt. Under granskningen kan butiken visa en äldre version. För att använda 1.2.0 direkt kan du [installera ZIP-filen](#installera-från-zip).

![Kartval i Scout med lagens vinstprocent och antal matcher i en exempellobby](assets/store/1.2.0/01-veto.png)

## Hur jämför jag kartorna på Esplay?

Ladda om matchfliken efter installationen. Välj **Översikt** vid ett lag och sedan **Hämta matchhistorik**. Om kartan redan är vald hittar du knappen under **Matchhistorik**. För att jämföra kartor behövs ingen demo.

Välj **Kvar** för att dölja bortvalda kartor. Under **Jämförbara** ser du kartor där båda lagen har minst tre matcher var och minst halva respektive lag finns med. Öppna en karta för att granska resultaten. [Se ett exempel på hur du jämför kartor](https://esplay-scout-shared.seeberghampus.workers.dev/).

## Hur analyserar jag en CS2-demo?

Öppna **Demobibliotek → Välj demos** i Scout. Egna filer analyseras i webbläsaren. När en karta är vald i lobbyn kan du se rapporter för spelare som matchar dina demos. Välj **Rundstart**, CT eller T och 10, 20 eller 30 sekunder. Klicka på en spelare för att se rundorna bakom siffrorna.

## Installera från ZIP

Packa upp filen. Öppna `chrome://extensions` eller `brave://extensions`, aktivera **Programmerarläge** och välj **Läs in opaketerat tillägg**. Välj mappen som innehåller `manifest.json`. Ha bara en kopia av Scout aktiverad och ladda om Esplay. Om knapparna saknas väljer du **Ladda om matchfliken** i Scout.

## Scout for Esplay

Scout is a Swedish-language Chrome extension for CS2 map vetoes and demo analysis on Esplay. Compare both teams before the first ban, check recent form and review opening positions from saved demos.

**[Chrome Web Store](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef)** · [Download Scout 1.2.0 (.zip)](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip)

The Chrome Web Store updates automatically and may show the previous version during review. For the ZIP, extract it, open `chrome://extensions` or `brave://extensions`, enable developer mode and select **Load unpacked**. Choose the folder containing `manifest.json`. Keep just one copy of Scout enabled and reload your Esplay tab.

If the controls are missing after an update, open the Scout popup and choose **Ladda om matchfliken**. The version appears at the bottom of the popup.

No Scout account, invitation or separate server is needed.

## Match day

- **Kartval** compares up to ten recent results per player. A win counts once even if five teammates share it. During a veto, click the highlighted difference to jump to the results behind it. Choose **Kvar** for maps still in play, or **Jämförbara** to focus on maps with enough results on both sides. Expand a map for kills, deaths, assists and scoreboard links.
- Open **Spelarnas form** to [compare recent results](assets/store/1.2.0/03-form.png). Select a result to open that match on Esplay. You can also pick a team and open the overview from the toolbar.
- **Hämta demos** finds recent matches for the selected map. [Review the list](docs/images/downloads.png) before using your Esplay quota. Already have a recording? Choose **Demobibliotek → Välj demos**. Scout analyzes it in the browser and saves the results locally.
- **Rundstart** shows [opening positions, duels and damage](assets/store/1.2.0/02-reads.png) from your saved matches. Switch between CT and T, then check 10, 20 or 30 seconds. Click a name for the rounds behind a number.
- **Mina anteckningar** keeps notes tied to a player's Esplay ID. Look for them in the extension popup next time you meet.

[Overtime for Esplay](https://github.com/HampusSE/esplay-faceit-overhaul) adds FACEIT Elo and player stats to the scoreboard. Scout works with or without Overtime.

## Build

Use Node.js 22, run `npm ci` and `npm run build`, then load `extension/dist`. The [development guide](docs/README.md) covers testing and the optional Python analyzer.

[Match guide](docs/MATCHDAG.md) · [Privacy](docs/PRIVACY.md) · [Map credits](docs/KARTOR.md)

Independent project, unaffiliated with Esplay or Valve. Scout uses the [MIT license](LICENSE). Third-party code and assets keep their licenses. The extension includes [cs2parser](https://github.com/osztenkurden/cs2parser/tree/f0b1934dbff28b5c972f714ce6064b3af595e143) under MPL 2.0. See `THIRD-PARTY.txt` in the ZIP for sources and notices.
