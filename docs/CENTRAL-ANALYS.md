# Central analys och enkel aktivering

## Aktuell drift, 10 november 2026

Central demoanalys är aktiverad i produktion. Google-arbetaren kör kontinuerligt
med omstartspolicy och Cloudflare rapporterar `available:true`. Exakt Esplay-värd
har verifierats från en användares behöriga nedladdning:
`s3.eu-central-1.wasabisys.com`. Inga wildcard har lagts till.

Den riktiga HTTP-responsen innehöll `Content-Encoding: zstd`; det tidigare
formatstödet saknade Zstandard och avvisade filen som `invalid_demo_file`.
Hämtaren stöder nu strömmande Zstandard med begränsning av komprimerad och
uppackad storlek, tidsgräns, minnesfönster och CS2-header. Ofullständiga/ogiltiga
filer rensas. TLS-, DNS-, redirect- och värdkontroller kvarstår.

Esplays kvoter kontrolleras genom den inloggade användarens vanliga demolänksanrop.
En persons nekade åtkomst ändrar inte tjänstens driftflagga eller andras åtkomst.
Scout har dessutom egna resursgränser (10 reservationer per medlem/dygn och
100 totalt); dessa är separata från Esplays abonnemang och anges som analyskvot.
Central beställning kräver användarens uttryckliga samtycke. Ingen ny extension-
version behövs för denna serveraktivering; 0.7.0 stöder redan central transport.

Verifiering i produktion: en verklig behörig Esplay-länk hämtades från Google-
servern, Zstandard-filen packades upp och native-parsern verifierade Mirage och
spelarna. Därefter kördes samma match genom den ordinarie centrala kön:
`awaiting_link → queued → running → complete`. En annan personlig läsmedlem
begärde samma match och fick `complete` direkt utan ny länk eller hämtning.
Scouting-API:t svarade 200 för den andra medlemmen. Ingen ny Esplay-demolänk
begärdes för testet; den redan godkända tidsbegränsade länken användes.
Tillfälliga källänksfiler och råa arbetskopior rensades efteråt. Det återstår
fortfarande ett observerat test i en pågående lobby före matchstart; detta
serverprov ersätter inte den visuella kontrollen.

Historiken nedan beskriver införandet och de spärrar som gällde före aktiveringen.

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

Linux-imagen har nu byggts och körts på Google Cloud i Belgien. Samma behöriga
Mirage-demo gav exakt samma analyspaket som lokalt: 1 194 observationer i sju
mätkategorier, verifierat med SHA-256 över hela det normaliserade paketet.
Linuxprovet tog 18,17 sekunder och cirka 1 008 MiB processpeak. Serverns särskilda
skrivmedlem har verifierats genom heartbeat mot det verkliga Cloudflare-API:t.
Tillfälliga råfiler på servern raderades efter testet.

Fjärrmigreringarna 0005/0006, API-koden och AES-hemligheten är driftsatta.
Befintlig personlig läsåtkomst och sparade profiler verifierades efteråt.
Google-servern är startad, men central hämtning väntar på verifiering av officiella
demo-/redirectvärdar och ett riktigt integrerat server-/lobbytest. Detta är en
separat driftsättningsspärr, inte en följd av någon användares personliga demokvot.
Befintlig lokal hämtning är fortsatt tillgänglig och ingen global Esplay-kvotspärr
har införts. Ett kontos nekade hämtning släpper dess reservation; andra konton
ska kunna fortsätta. Sparad scouting är oberoende av ny demoinsamling.

Se [Google Cloud-piloten](../deploy/gcp/README.md) för drift och provkredit.
Operatören begärde därefter uttryckligen inskickning av 0.7.0 som begränsad pilot
innan dessa kontroller. Google har tagit emot versionen för granskning. Central
hämtning är fortsatt avstängd och begränsningen framgår av butikstexten.
