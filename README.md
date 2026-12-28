# Scout för Esplay

<a name="scout-for-esplay"></a> **Svenska** · [English](README.en.md)

Vilken karta ska ni banna först? Med Scout kan du jämföra lagens resultat direkt i matchlobbyn på Esplay. Har du CS2-demos där motståndarna är med kan du också se hur de brukar inleda rundorna.

**[Installera i Chrome eller Brave](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef?hl=sv)** · [Se ett exempel på kartval](https://esplay-scout-shared.seeberghampus.workers.dev/) · [Hämta 1.2.0 (ZIP)](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip)

[![Scout visar vinstprocent och antal matcher per karta för båda lagen](assets/store/1.2.0/01-veto.png)](assets/store/1.2.0/01-veto.png)

## Jämför kartorna i lobbyn

I [exempellobbyn](https://esplay-scout-shared.seeberghampus.workers.dev/) har båda lagen **75 %** vinster på Nuke. Det ena laget har vunnit 3 av 4 matcher, det andra 9 av 12. Därför visar Scout både vinstprocent och antal matcher.

1. Ladda om matchfliken på [Esplay](https://esplay.com/). Klicka på **Översikt** bredvid ett av lagen och välj **Hämta matchhistorik**. Om ni redan har valt karta hittar du knappen under **Matchhistorik**.
2. Öppna en karta för att se vilka matcher som ligger bakom vinstprocenten. Om fem lagkamrater vann samma match räknas den som en enda vinst.
3. Välj **Kvar** för att dölja kartor som redan är bannade. **Jämförbara** visar de återstående kartor där båda lagen har spelat minst tre matcher var. Resultaten måste omfatta minst hälften av spelarna i varje lag. Filtren visas bara när de gör skillnad.

Scout hämtar upp till tio matchresultat per spelare. Under [Spelarnas form](assets/store/1.2.0/03-form.png) kan du klicka på ett resultat för att öppna matchen på Esplay. Du behöver varken en demo eller ett Scout-konto för att jämföra lagen.

## Var spelar motståndarna efter 10 sekunder?

Har du en demo på datorn? Öppna **Demobibliotek → Välj demos**. Scout analyserar filen i webbläsaren och sparar resultatet där. Filen laddas aldrig upp.

Vill du hämta demos från Esplay? Välj **Hämta demos** när kartan är vald och [kolla vilka matcher som finns i listan](docs/images/downloads.png) innan du bekräftar. En nedladdning kan räknas av från din kvot även om du avbryter analysen.

Öppna **Rundstart** när ni har valt karta. Där ser du vilka spelare i lobbyn som finns med i dina demos på kartan. Välj CT eller T och jämför var en spelare brukar vara efter **10, 20 eller 30 sekunder**. Klicka på namnet för att se vilka rundor det gäller.

Tidsvalet gäller bara positionerna. Scout kan också visa vem som ofta tar första duellen och vem som brukar göra skada under rundans första 20 sekunder. [Se ett exempel på rapporten](assets/store/1.2.0/02-reads.png).

Vill du komma ihåg något om en spelare? Klicka på Scout i webbläsaren, välj spelaren och skriv en anteckning. Den är kopplad till spelarens Esplay-ID och visas när du öppnar Scout nästa gång ni möts. Du hittar alla dina anteckningar under **Demobibliotek → Mina anteckningar**.

[Overtime](https://github.com/HampusSE/esplay-faceit-overhaul) visar FACEIT Elo och spelarstatistik på resultattavlan. Scout fungerar även på egen hand.

## Installera från ZIP

Chrome Web Store uppdaterar tillägget automatiskt. Om butiken fortfarande visar en äldre version kan du [hämta 1.2.0 här](https://github.com/HampusSE/esplay-scout/releases/download/v1.2.0/esplay-scout-1.2.0.zip).

1. Packa upp ZIP-filen där du vill ha tillägget. Låt mappen ligga kvar efter installationen. Inaktivera andra versioner av Scout om du redan har tillägget.
2. Öppna `chrome://extensions` eller `brave://extensions`. Aktivera **Programmerarläge** och välj **Läs in opaketerat tillägg**.
3. Välj mappen med `manifest.json` och ladda om [Esplay](https://esplay.com/).

Saknas knapparna? Öppna Scout och välj **Ladda om matchfliken**. Versionsnumret står längst ned.

## Bygg lokalt

Använd Node.js 22 och kör följande i projektmappen.

```sh
npm ci
npm run build
```

Läs in `extension/dist` i webbläsaren. [Utvecklarguiden på engelska](docs/README.md) beskriver testerna och hur du kan analysera demos med Python.

[Matchguide](docs/MATCHDAG.md) · [Så hanterar Scout dina uppgifter](docs/PRIVACY.md) · [Kartor och positionsnamn](docs/KARTOR.md)

Scout är ett fristående projekt utan koppling till Esplay eller Valve. [MIT-licensen](LICENSE) gäller Scout. Kod och material från andra behåller sina licenser. [cs2parser](https://github.com/osztenkurden/cs2parser/tree/f0b1934dbff28b5c972f714ce6064b3af595e143) ingår under MPL 2.0. Källor och licenstexter finns i `THIRD-PARTY.txt` i ZIP-filen.
