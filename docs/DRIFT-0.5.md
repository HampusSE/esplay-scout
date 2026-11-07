# Pilotdrift 0.5

## Faktisk tjänst

- API: https://esplay-scout-shared.seeberghampus.workers.dev
- D1: `esplay-scout`, EU-jurisdiktion verifierad vid skapande.
- Workers/D1 använder kontots befintliga fria resurser. Ingen betalplan har aktiverats. Gratisgränser är inte obegränsad drift.
- `cloud/wrangler.jsonc` är konfigurationskällan. MCP är anslutet för kontohantering; projektet driftsätts med fastlåst Wrangler 4.158.0.
- Normala testanrop: `/health` utan autentisering, därefter `/v1/maps` och `/v1/scouting?ids=esplay:…&map=de_mirage&side=ct` med personlig medlemstoken.

## Personliga pilotåtkomster

Operatörens privata filer ligger i `data/cloud/`, som ignoreras av Git. Läsfilen importeras i tilläggets **Profil och delning → Anslut till piloten**. Bidragsfilen används enbart av hjälptjänsten. Dessa filer innehåller hemligheter och ska inte publiceras, bifogas butikspaketet eller klistras in i chatt.

Skapa en separat läsåtkomst för varje vän/installation:

```text
node cloud/create-member.mjs VANNENS_MEDLEMS_ID read https://esplay-scout-shared.seeberghampus.workers.dev
npx wrangler d1 execute esplay-scout --config cloud/wrangler.jsonc --remote --file data/cloud/VANNENS_MEDLEMS_ID.member.sql
```

Överlämna endast den personens `.connection.json` via en privat kanal. `write` används bara för särskilt godkända bidragsgivare. Tillägget accepterar endast läsfiler för exakt denna tjänst. Medlemsfiler kan inte skapa administratörsåtkomst.

Hjälptjänsten laddar `data/cloud/active-contributor.connection.json`, eller filen i `SCOUT_SYNC_CONNECTION_FILE`. Miljövariablerna `SCOUT_SYNC_URL`, `SCOUT_SYNC_TOKEN` och `SCOUT_SYNC_RIGHTS_REFERENCE` kan överstyra konfigurationen. Nycklar skrivs aldrig till konsolen. En beskrivande `ScoutHelper`-User-Agent används enligt Cloudflares dokumentation för workers.dev-klienter.

Delning kräver aktivt samtycke, operatörens källreferens, individuell skrivrätt och en verifierad Esplay-matchreferens. Ett fristående testdemo omfattas inte av Esplay-källreferensen och får `waiting_source`. Tester med isolerade databaser läser inte operatörens medlemsfil.

## Radering, invändning och återkallelse

Verifiera först att den som begär åtgärden äger berört konto. Be aldrig om lösenord eller engångskoder. Ta en skyddad återställningspunkt före operatörsåtgärder, och återför aldrig raderade uppgifter från backup utan att återtillämpa spärrlistan.

```text
node cloud/admin.mjs revoke-member MEDLEMS_ID
node cloud/admin.mjs erase-player STEAMID64
```

Kommandona genererar smalt avgränsade SQL-filer i den privata mappen. Granska rätt fil och kör den med `wrangler d1 execute … --remote --file …`. Radering tar bort spelarens observationer och identitetskopplingar, bevarar andra spelares uppgifter och lägger till en minimal återimportsblockering. En delvis raderad match återanvänds inte som en fullständig lokal analys.

## Underhåll och kostnad

- Matchdata exponeras högst 90 dagar enligt kända match-/importdatum. Daglig cron rensar lagringen; fysisk rensning kan släpa ett dygn.
- Inkommande anrop begränsas per nätverksadress och medlem. Gränserna är ungefärliga per Cloudflare-plats, ingen global hård budget.
- Läsningar samlas per lobby och cachas kort i tilläggets bakgrundsprocess. Endast kompakta mått hämtas till läsare.
- Inga råa demos lagras centralt. Normaliserade lokala matcher bevaras för omanalys; centrala prov räcker inte till godtyckliga framtida analyser.
- Observability har gles sampling och borttagna frågeparametrar. Logga aldrig token, kakor eller matchpaket.
- D1 Time Travel finns automatiskt: för Free upp till sju dagar enligt [Cloudflare](https://developers.cloudflare.com/d1/reference/time-travel/). Det är separat från den aktiva matchlagringen.
- Följ D1-storlek/lästa och skrivna rader samt Worker CPU och anrop. Gratis Worker har begränsad CPU; normal pilottrafik har verifierats men en stor publik belastning har inte lasttestats.

## Driftsättning

```text
npm ci
node --test cloud/worker.test.mjs
npx wrangler d1 migrations apply esplay-scout --config cloud/wrangler.jsonc --local
npx wrangler deploy --config cloud/wrangler.jsonc --dry-run
npx wrangler d1 migrations apply esplay-scout --config cloud/wrangler.jsonc --remote
npx wrangler deploy --config cloud/wrangler.jsonc
```

Säkerhetskopior, medlemsnycklar, `.wrangler`-tillstånd och byggmappar ignoreras av Git. Migreringar och Worker-versioner återställs separat. Automatisk fjärrhämtning av nya Esplay-demos är fortfarande utanför 0.5-piloten; använd vanliga nedladdningar och den bevakade importmappen.

## Analysrevisioner

`analysis_version` beskriver paketformatet; `ANALYSIS_REVISION` i `backend/versions.py` beskriver analysens kontrollerade revision. Vid en ändrad analysdefinition eller en avsiktligt uppgraderad geometri ska operatören höja revisionen, testa och driftsätta den kompatibla klienten. En ändrad geometri med samma revision avvisas; den ersätter inte tyst en tidigare analys.

En nyare revision av samma filhash kan ersätta observationer och kompakta mått i en atomisk batch. Äldre revisioner får inte skriva över nyare. En skrivmarkör skyddar mot konkurrerande uppdateringar. Ursprunglig `created_at` bevaras, så omanalys förlänger inte retentionen. Raderingsspärrar gäller även vid omanalys. Äldre hjälptjänster accepterar inte nyare analysrevisioner som om de vore samma analys.

Direkt filimport känner även igen Esplay-formade tolvsiffriga/alfanumeriska matchreferenser i filnamnet och registrerar dem i importkön. Detta är en filreferens från den betrodda bidragsgivarens import, inte ett kryptografiskt bevis från Esplay. Konflikter med tidigare match/karta skapar ingen ny delningsreferens och visas som ett importmeddelande. Godtyckliga provfiler utan sådan källa delas inte. Lokal källvalidering och betrodda skribenter behövs fortfarande; en öppen, anonym skriv-API erbjuds inte.

Vanliga läsmedlemmar får kartregister, identitetsuppslag och kompakta scoutingprofiler. Observationspaket med koordinater för återanvändning är begränsade till betrodda bidragsmedlemmar. Ingen av dessa vägar ger åtkomst till råa demos eller röster.
