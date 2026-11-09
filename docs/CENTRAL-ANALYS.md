# Central analys och enkel aktivering

## Analys före implementation, 2026-11-09

Nuvarande läsningar använder Cloudflare Workers/D1, medan alla pipeline-anrop
går till localhost. En butikinstallation kan därför läsa sparade profiler men
inte analysera nya demos. Lösningen är att behålla läs-API:t och flytta den
befintliga Python-parsern till en separat, betrodd körprocess.

1. D1 lagrar jobb, deduplicering, kvoter och tidsbegränsade reservationer.
2. Tillägget kontrollerar central kapacitet före Esplays kvotbegränsade anrop.
   Browsern hämtar endast en behörig demolänk med sin befintliga session.
3. Länken skickas över HTTPS, krypteras med AES-GCM i kön, hämtas av den
   betrodda analystjänsten och tas bort vid hämtning eller fel. Utgångna länkar kan inte hämtas; fysisk rensning sker vid nästa kökontroll eller den dagliga rensningen.
   Inga Esplay-kakor eller lösenord lämnar browsern.
4. En separat Python-process hämtar och analyserar en fil åt gången, återanvänder
   befintliga mätdefinitioner och publicerar via befintlig validering i molnet.
   Temporära råfiler raderas även vid fel. Körprocessen behöver minnes-/CPU-gräns.
5. Endast analystjänstens särskilda skrivmedlem kan hämta källänkar och lämna
   analysresultat. Vanliga läsare får begära analys efter ett aktivt samtycke,
   men kan inte skicka egen statistik till databasen.
6. Personlig aktivering ska kunna göras med en kod i tillägget. Inga gemensamma
   hemligheter byggs in, och offentlig anonym skrivrätt införs inte.

Central analys hålls avstängd tills en riktig analystjänst är ansluten,
krypteringsnyckeln är konfigurerad och integritetstexten beskriver det nya flödet.
Befintliga installationer och lokala analyser ska fortsätta fungera.

## Kontroller som krävs

- Två användare som begär samma match får högst en reservation/nedladdning.
- Stale jobb frigör kapacitet. En försenad arbetare får inte avsluta en ny lease.
- En vanlig medlem ser aldrig signerade länkar, interna leases eller rådata.
- Utan samtycke, kvot, serverheartbeat eller aktivering görs inget demoanrop.
- Den verkliga parsern måste producera samma mätvärden centralt som lokalt.
- Bevarad scouting visas under tiden, och användaren får tydliga felmeddelanden.

## Driftbeslut

Användaren saknar server och vill ha förslag på billig drift. Ingen betalplan
eller server beställs automatiskt. Docker-paketering gör körprocessen portabel.
Val av VPS eller containerplattform görs efter kontroll av aktuell prissättning
och ett verkligt parsningstest. Privat kartgeometri får inte bakas in i en
publik image; samma verifierade geometri måste monteras privat för kartpositioner.

## Genomförd implementation

- `cloud/central-analysis.mjs` och migrering 0005: en global reservation åt gången,
  krypterad kortlivad källa, separata interna arbetarrutter och status utan källänkar.
- `backend/central_worker.py`: behörig HTTPS-hämtning med befintliga SSRF-/DNS-/TLS-
  kontroller, avgränsad native-parser, samma observationer som lokalt och publicering
  med separat servermedlem. Ingen webbläsare får skicka egna analysresultat.
- `cloud/access.mjs` och migrering 0006: engångskoder med personlig läsmedlem,
  atomisk konsumtion och återhämtning av tappat aktiveringssvar.
- Tillägget väljer central transport när arbetaren är ansluten, behåller valet
  under hela lagjobbet och kräver särskilt aktivt samtycke före insamling.
  Befintlig lokal transport och läsfiler fungerar fortsatt.
- Inställningarnas analysstatus öppnar den inbyggda dashboarden. Primära länkar
  skickar inte nya användare till localhost. Lokal filimport är ett avancerat val.

## Verifiering och kvarvarande drift

29 molntester, 36 webbläsartester och 136 portabla Python-tester gick igenom.
Elva Python-tester kräver privata resurser och hoppades över i den portabla körningen.
Med de behörigt tillhandahållna demo- och kartresurserna gick därefter samtliga
147 Python-tester igenom.
En separat verklig demo på 221 859 659 byte analyserades med den nya centrala
funktionen och befintlig privat geometri: 1 194 observationer, sju mätkategorier,
cirka 2,4 sekunder lokal körning och cirka 849 MiB processpeak. Inga råfiler eller
URL:er ingick i resultatet. Detta test använde den redan behörigt hämtade filen,
inte en ny serverhämtning från Esplay, och fastställer inte kapacitet på en VPS.

Lokala D1-migreringar och Wrangler dry-run gick igenom. Även verklig `workerd`
testades lokalt för kodaktivering, personlig läsåtkomst, nekad kodåteranvändning,
serverheartbeat, reservation, AES-GCM-kryptering/dekryptering, arbetarkrav och
rensning/status utan signerade länkar.

Docker saknas på utvecklingsdatorn. Linux-imagekontroll har lagts till i projektets
CI men måste verifieras på en Linux-runner före aktivering. Cloudflares Wrangler-
inloggning var inte längre aktiv vid slutkontrollen; därför har varken fjärr-
migreringarna eller den nya API-versionen driftsatts i denna omgång.

Innan skarp drift behövs vald server/konto, verifierade officiella demo-/redirect-
värdar, privat geometri på servern, en separat servermedlem, AES-hemlighet,
uppdaterad integritetstext med faktisk driftleverantör och ett riktigt integrerat
server-/lobbytest. Central analys är explicit avstängd i konfigurationskällan.
0.7.0 ska inte skickas till Web Store innan dessa steg är klara.
