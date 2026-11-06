# QA för version 0.2

Verifierat den 6 november 2026.

## Godkända kontroller

- 37 Python-tester, inklusive parsing av en verklig användartillhandahållen Esplay-demo, tidsgränser, koordinater, exakta/närliggande/mellan-regioner, golvgränser, kartkonturens hål, avlägsna punkter, identiteter, dublettskydd, importfel och API.
- Nio Playwright-tester: verklig demoimport till spelarprofil, navigering, tilläggsidentifiering, popup, inline-scouting med stabila ID:n, dynamisk omrendering, kartval, radarbilder och produktvyer.
- Desktop vid 1440 px och mobil vid 390 px: spelarprofil och expanderade detaljer kontrollerade för oönskade interna positionsetiketter. Samtliga huvudsidor kontrollerade utan horisontellt sidspill.
- Faktiskt installerat MV3-tillägg i en separat Brave-testprofil på en riktig offentlig slutförd Esplay-match: scouting under samtliga tio scoreboardnamn, utan att återanvända användarens cookies eller browserprofil.
- TypeScript-kontroll för webbapp och tillägg samt Vite/esbuild-produktionsbygge.
- Inga rapporterade sårbarheter i produktionsberoenden vid `npm audit --omit=dev`.

## Fel som rättats under iterationen

- Tekniska reservnamn kunde visas som positionsetiketter. Osäkra platser har nu null som namn och äldre etiketter undertrycks också vid aggregering.
- För breda DOM-selectorer kunde även träffa MVP-kortet. Injektion är nu begränsad till den observerade scoreboardbehållaren.
- Inaktuella inline-svar vid sidbyte kan inte skriva etiketter för fel CT/T-val.
- Rörelsespår bryts vid våningsbyte och större tidsluckor.
- Friendly fire och självmord kan inte räknas som en öppningsduell mellan motståndare.
- Workshopkartor kan kopplas via uttryckligt workshop-ID i kartbeteckningen; filnamnslikhet används inte för att gissa identitet.

## Samtidig lobbyscouting

När alla tio identiteter kopplats till importerade data upptäckte ett verkligt installationstest timeout och SQLite-lås. Orsaken var upprepad avkodning av hela matchpayloaden per observationsrad och cachening som skrev under GET. Profilfrågorna är nu lätta läsningar, cache skapas endast i muterande transaktioner och SQLite använder WAL. Ett regressionsprov kör tio samtidiga profilanrop och kontrollerar att inga INSERT/UPDATE/DELETE sker. Ett lokalt prov med matchens samtliga tio profiler och ett nytt installerat tillägg passerade efter rättningen.

## Kvarstående begränsningar

Detta är inte ett intyg om att hela kartkravet är färdigt. Registret innehåller 51 aktiva verifierade Esplay-poster. Sex har huvudbild, Nuke har endast övre bild och 44 saknar ännu radarbild med verifierad användningsrätt. Kalibrering finns för tio kartor. Se [produktstatus](PRODUKTITERATION.md) och [kartdokumentation](KARTOR.md).

Kommande livelobby genom hela veto- och startförloppet är inte verifierad. Omrendering och kartbyte har testats i fixture; installerad integration har verifierats på en slutförd matchsida. Re-peek och avancerad aggression har inte mätts och genererar inga påhittade statistikvärden.

Privata demofiler, identitetskopplingar, databas och skärmbilder med spelaruppgifter ingår inte i Git-repot.
