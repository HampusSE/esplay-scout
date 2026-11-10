# Scout för Esplay

Fristående CS2-scouting direkt under spelarnamnen i Esplays matchlobby. **Inte skapat av, anslutet till eller en officiell produkt från Esplay eller Valve.** Utvecklingsversion 0.7.0. Central analys är ännu inte aktiverad i drift.

## Vad som fungerar

- Sparad scouting visas per vald karta och CT/T-sida, även före matchstart och medan nya importer behandlas.
- Eget lag identifieras från det inloggade Esplay-kontot. SteamID64 är statistikens fasta spelaridentitet; namnlikhet skapar aldrig en koppling.
- Alla lobbyspelares SteamID64 verifieras automatiskt via deras stabila Esplay-ID. Sparad scouting hämtas direkt med SteamID64, även när den centrala databasen saknar Esplay-koppling. Ingen demohämtning eller analystjänst krävs för detta. Se [0.6.1](docs/RELEASE-0.6.1.md).
- Personlig läsåtkomst ger gemensam scouting från Cloudflare utan lokal Python-tjänst. Tio spelaruppslag kan samlas till ett anrop.
- Valfri lokal demoanalys, deduplicerad importkö, bevakad importmapp och aktivt vald delning av verifierade Esplay-importer. Råa demos och röster laddas inte upp.
- Kompatibilitet med Esplay Enhancer; inställningsknappen dockar under dess panel och får egen topposition utan Enhancer.

Med lagknapparna i lobbyn kan du hämta **en senaste tillgänglig demo per spelare på vald karta**, inom Esplays åtkomst och kvoter. Kräver den anslutna analystjänsten. En match visas som en avgränsad observation, inte ett etablerat spelmönster. Se [0.6.0](docs/RELEASE-0.6.0.md). Underlag saknas ibland; Scout gissar inte aggression, re-peek eller taktiska rotationer. Installationsguiden kan slutföras utan tio filer.

## Använda piloten

Utvecklingsversion 0.7.0 innehåller personlig kodaktivering, central jobbkö och
en Docker-paketerad analystjänst. Detta är testad implementation, **inte en
aktiverad central analystjänst i produktion**. Se [analys och avgränsning](docs/CENTRAL-ANALYS.md)
och [driftguide och kostnadsförslag](deploy/README.md).

Dashboarden öppnas direkt i tillägget och fungerar utan en lokal webbserver. Importera din personliga läsanslutning där för att läsa molnets spelare och profiler. Lokal demoimport är valfri och kräver den separata analystjänsten. Se [rättningen i 0.5.2](docs/RELEASE-0.5.2.md).

Ladda det byggda `extension/dist` som uppackat tillägg i Brave/Chrome, eller använd ZIP-paketet för en kontrollerad distribution. Uppdatera ett redan laddat tillägg i `brave://extensions` och ladda sedan om Esplay.

Öppna Scout-symbolen på Esplay → **Profil och delning** och importera din personliga **läsfil** under **Anslut till piloten**. Filen innehåller din egen åtkomst och får inte publiceras. Ingen bidrags- eller administratörsnyckel ingår i distributionspaketet. Se [pilotdrift](docs/DRIFT-0.5.md) för utfärdande av separata åtkomster.

- [Tjänst och friståendetext](https://esplay-scout-shared.seeberghampus.workers.dev/)
- [Integritet och matchdata](https://esplay-scout-shared.seeberghampus.workers.dev/privacy)
- Support/dataskydd: seeberghampus@gmail.com

## Lokal utveckling och valfri demoanalys

Python och Node.js behövs för källbygge. Skapa en lokal Python-miljö och installera utvecklingsberoenden:

```powershell
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
npm ci
npm run build
.venv/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

En ren körmiljö behöver enbart `requirements.txt`. Gränssnittet nås på http://127.0.0.1:8000. Egna `.dem`-filer importeras där eller via installationsguiden. Importmappen väljs med `SCOUT_DEMO_INBOX` och sparas lokalt. Endast köarbetarens arbetskopia raderas efter lyckad analys, aldrig användarens ursprungliga fil.

SQLite innehåller normaliserade matchdata och härledda mått. Uppgradering från tidigare dubbellagring validerar data och skapar en lokal SQLite-backup före borttagning av överflödiga tabeller. `data/` och säkerhetskopior är privata och ignoreras av Git.

## Kontroll och paketering

```text
npm run check
python -m pytest -q
npm run test:cloud
npm run build
npm run test:e2e
python scripts/package-extension.py
```

Webbläsartester kräver en körande lokal tjänst. CI startar en isolerad tjänst och skapar tydligt syntetiska testmatcher; ingen privat databas används. Ett legitimt demoprov kan anges med `SCOUT_TEST_DEMO`. Privata kartpaket testas separat via `SCOUT_LOCAL_MAP_TESTS` och publiceras aldrig i CI eller paketet.

Butikspaketet skapas från en uttrycklig fillista, med manifest i roten och intilliggande SHA-256. Inga källfiler, hemligheter, matcher, kartbilder eller andra byggrester följer med. Ikoner har egen vektorkälla; demonstrationsbilder skapas med `node scripts/capture-store-assets.mjs`.

## Kartor och dokumentation

Registret omfattar 51 aktiva Esplay-kartor. På utvecklingsdatorn finns verifierad lokal spelgeometri för tio och kalibrerade radarbilder för elva. Övriga kartor saknar delar av analysstödet. Lokalt extraherade Valve-tillgångar distribueras inte. De sju redistribuerbara SVG-radarerna har separat attribution i [kartdokumentationen](docs/KARTOR.md).

- [Genomförande och verifiering 0.5](docs/GENOMFORANDE-0.5.md)
- [Cloudflare, åtkomst och radering](docs/DRIFT-0.5.md)
- [Chrome Web Store-underlag och kvarvarande publiceringskrav](docs/CHROME-WEB-STORE.md)
- [Mätdefinitioner](docs/METRIKER.md)
- [Dokumentationsindex och historiska rapporter](docs/README.md)

Cloudflare-piloten är driftsatt. Version 0.6.1 är publicerad som olistad. Version 0.7.0 skickades till Google den 9 november 2026 och är enligt operatören nu publicerad. Central demohämtning är aktiverad från 10 november och kräver ett separat godkännande i tillägget. Central analystjänst och det förenklade aktiveringsflödet beskrivs i [driftguiden](deploy/README.md). Ingen server behöver installeras av slutanvändaren när den centrala tjänsten är aktiverad.
