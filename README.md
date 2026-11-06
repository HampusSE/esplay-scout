# Esplay Scout

Lokal scouting för CS2 med spårbara positionsobservationer. Projektet använder React, TypeScript, Vite, Tailwind, FastAPI, SQLAlchemy och SQLite.

## Status

Lokal demoimport, SQLite-lagring, positionsanalys och deltagande i första duellen fungerar. Verklig Esplay-demo har importerats och räknats om lokalt. Ingen användares matchdata ingår i repot.

Version 0.4 prioriterar scouting före matchstart, automatisk analys av redan nedladdade filer och en förberedd delad databas. Läs [implementation och verifiering](docs/PIPELINE-OCH-KARTOR-0.4.md) och [drift, kostnader och aktivering](docs/DRIFT-OCH-DELNING.md). Esplay-hämtning kräver fortfarande verifierat tillstånd. Den centrala tjänsten är implementerad men inte publicerad; ingen privat matchdata laddas upp som standard.

Version 0.3.2 visar en ikonknapp under Enhancer med samma bredd. Utan Enhancer visas den överst i samma vänsterspalt. Efter lokal uppdatering: läs in tillägget igen på `brave://extensions` och ladda om Esplay.

Version 0.3 har en isolerad inställningspanel, sparade tilläggsinställningar och verifierad samkörning med Esplay Enhancer 2.4.22. Se [kompatibilitetsrapporten](docs/KOMPATIBILITET-0.3.md) för testomfång och begränsningar.

Version 0.2 införde ett gemensamt designsystem för webbapp och tillägg, säkrare positionsnamn och inline-scouting för verifierad testlobby. Rapporter med otillräckligt underlag drar inga långsiktiga slutsatser. Osäkra positionsnamn och råa koordinater visas inte.

Esplays aktuella metadata visar 51 aktiva kartposter, inklusive alternativa pooler. Alla finns i registret, men bara sju har licensierad och kalibrerad radar i projektet. **44 kartors bilder/kalibrering samt Nukes nedre bild återstår. Fullständigt kartstöd är inte färdigt.** Se [produktstatus och exakta blockerare](docs/PRODUKTITERATION.md).

Den separata adaptern för Esplays 2D-replayformat är fortfarande experimentell. Automatisk replayinsamling är avstängd.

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

Tillägget använder behörig metadata för den match som är öppen och kan placera en diskret scoutingrad under spelarnamnen. MutationObserver hanterar omrendering utan dubbletter. Före kartval väntar det; saknas verifierad ID-koppling eller eget underlag visas ”Ingen scoutingdata”.

Esplay-ID och Steam-ID är olika. I spelarprofilens **Koppla verifierat Esplay-ID** kan du spara en koppling efter att du själv kontrollerat profilens Steam-länk. Namnlikhet används aldrig för att skapa kopplingen. Popupen låter dig välja CT/T och uppdatera scoutingen.

Behörigheter: `activeTab`, innehållsskript på Esplays matchsidor och läsåtkomst till den lokala backendservern. Service workern vidarebefordrar aldrig Esplay-cookies eller autentiseringshuvuden. Ett faktiskt installerat tillägg har verifierats på en riktig offentlig slutförd matchsida i en isolerad Brave-testprofil: alla tio scoreboardrader fick en scoutingrad. Omrendering och kartbyte har också testats i en syntetisk fixture. En kommande livelobby genom hela kartvalet återstår att testa.

## Analys och begränsningar

- Position efter 10, 20 och 30 sekunder mäts med högst en sekunds tidsavvikelse. Döda spelare ingår inte.
- Manuella regioner kan ge ett direkt namn på Mirage. Annars används ”Nära” eller ”Mellan” inom begränsade avstånd. Utan säker matchning utelämnas namnet. Inga interna positionsetiketter visas.
- Varje resultat har täljare, nämnare, matchantal, tillgängligt datumintervall och källrundor i en expanderbar detaljvy. Sammanfattningen visar endast slutsatser som klarar miniminivåerna.
- Standardtröskel är 10 mätbara rundor i minst 3 matcher per mått, karta och sida. Ett litet prov är en observation, inte ett långsiktigt beteende.
- Okänt matchdatum markeras och ger ingen aktualitetsviktning. Importtid används aldrig som matchdatum.
- Första duellen mäts från rundans första kill-händelse och levande startpositioner. Det är inte ett mått på aggression eller midkontroll. Re-peek och taktiska motdrag är ännu inte tillförlitligt mätbara.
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

Ett riktigt installationstest av tillägget i en kommande matchlobby, fler verifierade identitetskopplingar, större matchprov samt bilder och kalibrering för blockerade kartor behövs. Re-peek och avancerad aggression kräver bättre geometriskt underlag. Separat 2D-replayimport kräver fortfarande ett behörigt prov och verifierad återanvändning. Automatisk hämtning av matchhistorik och premiumrundor ingår inte.

## Källor och licens

- [demoparser2](https://github.com/LaihoE/demoparser): extern parser med MIT-licens. Offentligt testdemo används endast lokalt vid verifiering och ingår inte i repot.
- [Esplays användarvillkor](https://esplay.com/terms): kontrollera villkoren innan återanvändning av strukturerad replaydata.

Projektlicens har inte valts av ägaren. Ingen LICENSE-fil har lagts till. Beroenden behåller sina respektive licenser.

### Profilkoppling med SteamID64

I installationsguiden och Scout-inställningarna anger du ditt **SteamID64** eller en länk av formen `https://steamcommunity.com/profiles/76561198…`. Fältet är frivilligt. Anpassade länkar med `/id/` stöds inte. Uppgiften väljer din profil; att skriva ett SteamID64 bevisar inte att du äger kontot och ger inga behörigheter.

SteamID64 förblir en sträng i hela flödet för att undvika avrundning i JavaScript. Analysdata identifieras redan med detta ID. Tillägget slår upp lobbyspelarnas interna Esplay-ID:n i sparade lokala/godkända delade kopplingar för att hitta ditt lag. Namn används aldrig som identitetsbevis. Uppslagningen sker i bakgrunden och blockerar inte scouting som redan finns. Nya kopplingar upptäcks utan omladdning; äldre själv-ID-inställningar migreras när en koppling finns.

Detta skapar inte automatiskt nya verifierade kopplingar från Esplays profilwebbplats. Saknas en sparad koppling behövs fortfarande kontroll av profilens Steam-länk och registrering i dashboarden, eller lagval för den aktuella matchen. Steam-inloggning och godkänd automatisk profilhämtning är separata kommande steg.
