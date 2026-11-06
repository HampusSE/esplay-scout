# Esplay Scout

Lokal scouting för CS2 med spårbara positionsobservationer. Projektet använder React, TypeScript, Vite, Tailwind, FastAPI, SQLAlchemy och SQLite.

## Status

Fungerande lokal analyskedja för CS2-demofiler. Verkligt testunderlag kommer från demoparser-projektets offentliga `src/parser/test_demo.dem`, inte från Esplay. Inga påhittade spelarprofiler fylls i automatiskt.

Esplays offentliga replayklient har undersökts. En experimentell lokal decoder finns, men ett behörigt förstahandsprov har **inte** exporterats och jämförts mot 2D-replayen. Automatisk Esplay-import är därför avstängd. Att en användare kan spela upp en replay innebär inte att återanvändning eller massinsamling har godkänts.

## Installation på Windows

Kräver Python 3.12 eller senare, Node.js 20.19+ och Git. Testat med Python 3.14.

```powershell
git clone https://github.com/HampusSE/esplay-scout.git
cd esplay-scout
py -3.14 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd ci
npm.cmd run build
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Öppna <http://127.0.0.1:8000>. Servern visar den byggda webbappen och API:t på samma adress. Databasen skapas i `data/scout.db`. Data och demofiler ska aldrig läggas i Git.

För utveckling: starta backend enligt ovan och `npm.cmd run dev` i en andra terminal. Webbappen finns på <http://127.0.0.1:5173> med proxy till API:t.

Miljövariablerna i `.env.example` är exempel; de läses från processmiljön, inte automatiskt från en `.env`-fil. Bind endast servern till loopback. MVP:n har ingen fjärrautentisering och är inte avsedd för publik serverdrift.

## Importera första matchen

1. Ladda ned en `.dem` via Esplays vanliga nedladdningsfunktion inom din kvot, eller använd en annan legitim CS2-demo.
2. Öppna **Importera**, välj filen och tryck **Importera och analysera**. Maximal demo är 512 MB; packa först upp zip/bz2.
3. Öppna **Spelare**, välj spelare, karta och sida.
4. Granska positionsobservationerna och deras källrundor. Öppna **Matchutforskare** för en schematisk rörelsevy och händelser.

Filens SHA-256 används som matchnyckel för demoimport. Samma fil sparas inte två gånger. En delvis importerad JSON-match kan uppdateras med en strikt större uppsättning rundor. Radering tar bort matchdata, observationer och spelare som inte längre tillhör någon match. Ingen rå demo sparas efter import.

Normaliserat JSON-format och Esplay-begränsningar beskrivs i [docs/IMPORT.md](docs/IMPORT.md).

## Chrome-tillägg

1. Kör `npm.cmd run build`.
2. Öppna `chrome://extensions` (eller `brave://extensions`).
3. Aktivera utvecklarläge och välj **Läs in okomprimerat tillägg**.
4. Välj projektets `extension/dist`.
5. Öppna en Esplay-match eller lobby och klicka på tillägget.

Tillägget känner igen sidans URL, läser synliga Steam-profillänkar efter ditt klick och kan visa antal tidigare importerade matcher. Det öppnar lokal lobbyscouting eller filimport. Välj själv de fem motståndarna; tillägget kan ännu inte säkert avgöra lag eller tolka Esplays interna spelaridentifierare. Om bara namn visas behöver du ange identifierarna manuellt.

Behörigheter: `activeTab`, `scripting`, innehållsskript endast på stödda Esplay-sidor och läsåtkomst till lokal backend på `127.0.0.1:8000`. Ingen insamling av cookies, autentiseringshuvuden, spelminne eller annan webbhistorik.

## Analys och begränsningar

- Position efter 10, 20 och 30 sekunder mäts med högst en sekunds tidsavvikelse. Döda spelare ingår inte.
- Mirage får namngivna närområden genom kalibrerade callout-referenser. Matchningen är ungefärlig och märks med ”Nära”. Punkter utan nära referens behåller koordinatcell under ”Okänt område”. Demots nav-områdesnamn används inte som positionsbevis.
- Varje resultat visar täljare, nämnare, matchantal, tillgängligt datumintervall och källrundor.
- Standardtröskel är 10 mätbara rundor i minst 3 matcher per mått, karta och sida. Ett litet prov är en observation, inte ett långsiktigt beteende.
- Okänt matchdatum markeras och ger ingen aktualitetsviktning. Importtid används aldrig som matchdatum.
- Aggression, re-peek, lineupidentifiering och taktiska motdrag är ännu inte implementerade. De visas som saknat stöd.
- Rörelsevyn använder lokala, kalibrerade kartbilder för Mirage, Dust II, Inferno, Ancient, Anubis, Nuke och Cache. Nuke visar endast övre plan. Kartbilderna är förenklade illustrationer och kan släpa efter speluppdateringar. Se [docs/KARTOR.md](docs/KARTOR.md).
- Demoparsern tar cirka två positionsprov per sekund. Warmup filtreras bort; rundor och frysslut härleds från demots observerade tillstånd. Liveformatändringar kan kräva parseruppdatering.

Exakta definitioner: [docs/METRIKER.md](docs/METRIKER.md).

## Tester

```powershell
.venv\Scripts\python.exe -m pytest -q
npm.cmd run build
npx.cmd playwright install chromium
$env:SCOUT_TEST_DEMO='C:\sokvag\till\legitim-match.dem'
.venv\Scripts\python.exe -m pytest -q
npm.cmd run test:e2e
```

E2E-testet kräver en separat körande server på port 8000 och importerar den angivna demofilen i dess databas. Kör mot en testdatabas genom att ange `SCOUT_DATABASE_URL` innan servern startas. Testet verifierar filimport, API, databas, positionsmått och profilvisning i webbläsare. Syntetiska enhetstestdata är uttryckligen märkta med källan `synthetic` och distribueras inte som riktiga scoutingresultat.

## Struktur

```text
backend/           API, normaliserad modell, parser, databas, analys
web/               React och Tailwind
extension/         Manifest V3 och TypeScript
tests/             Parser-, API-, databas- och integrationstester
tests/e2e/         Webbläsartester med verklig demo
docs/              Mätdefinitioner och importbeskrivning
```

SQLite är standard. SQLAlchemy-modellerna kan användas med PostgreSQL genom databas-URL och drivrutin; produktionsmigrering kräver Alembic, autentisering, bakgrundsjobb och kapacitetstester. `create_all` är endast för denna MVP.

## Före automatisk lobbyscouting

Behörig Esplay-förstarunda behöver exporteras utan hemligheter och valideras. Därefter krävs verifierad rätt till återanvändning, exakt koppling mellan Esplay- och Steam-ID, lagidentifiering, utökad callout-kalibrering och större aktuella matchprov. Automatisk hämtning av matchhistorik och premiumrundor ingår inte.

## Källor och licens

- [demoparser2](https://github.com/LaihoE/demoparser): extern parser med MIT-licens. Offentligt testdemo används endast lokalt vid verifiering och ingår inte i repot.
- [Esplays användarvillkor](https://esplay.com/terms): kontrollera villkoren innan återanvändning av strukturerad replaydata.

Projektlicens har inte valts av ägaren. Ingen LICENSE-fil har lagts till. Beroenden behåller sina respektive licenser.
