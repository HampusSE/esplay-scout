# 0.6.0 — en kartmatch per spelare

Implementerad 8 november 2026. Molndelen är driftsatt. Tilläggspaketet är byggt separat; denna ändring återkallar inte den pågående Google-granskningen av 0.5.2.

## Användning

1. Starta den uppdaterade lokala analystjänsten och använd tillägg 0.6.0. Dashboard och redan sparad molnscouting fungerar fortsatt utan analystjänsten.
2. Öppna en Esplay-matchlobby. Vid **Lag A** och **Lag B** visas **Hämta demos från Lag A/B**. Knapparna aktiveras efter kartval.
3. Välj ett lag. Scout läser profiler via stabilt Esplay-ID och omvandlar profilens Steam account ID32 till SteamID64 med heltalsaritmetik. Spelarnamn är endast visningsnamn och profilreferens.
4. Scout läser upp till tio senaste matcher på exakt vald karta per spelare och väljer en senaste match med Esplays HasDemo-flagga. Den aktuella lobbyn utesluts. Ingen annan karta används som ersättning.
5. Samma match dedupliceras mellan spelarna. Lokala importer och kompatibla centrala analyspaket återanvänds före en kvotbelagd demolänk begärs. Källpaket kräver befintlig bidragsgivaråtkomst i hjälptjänsten; den vanliga molnscoutingen fungerar med läsåtkomst.
6. Saknade demos hämtas med Esplays ordinarie inloggade begäran. En kort reservation hindrar flera lokala flikar från att begära samma demolänk. Länkar begärs först när hämtaren kan ta emot dem. Inga automatiska försök mot Esplay görs efter nekad åtkomst eller kvotfel.
7. Analys sker i bakgrunden. Sparad scouting ligger kvar och uppdateras när importer blir klara. Byte av karta/lobby stoppar återstående begäranden. En redan accepterad import får slutföras för sin ursprungliga karta.

## Rapportens innebörd

När underlaget inte räcker för återkommande mönster visas en separat rapport från en match, exempelvis **Senaste Mirage-matchen i underlaget: Window vid 20 s: 4/7 rundor**. CT och T hålls åtskilda. Datum, täljare och nämnare visas. Rapporten märks **1 match · inget fastställt spelmönster**. Okänt matchdatum ger formuleringen **Senast analyserade**.

Gränsen för ett återkommande mönster är fortfarande minst tio mätbara rundor i tre matcher. Okända platsnamn gissas inte. Finns inga mätbara observationer på vald sida sägs det uttryckligen. ”Senaste” avser det tillgängliga underlaget, inte en garanti att varje senare spelad match är analyserad.

Esplays match-ID avkodas med dess publika klients alfabet och tidsepok. Matchdatumet sparas innan observationerna skapas; det är inte importtiden. Tidigare lokala importer kan kompletteras med datum och verifierade identitetskopplingar utan omparsning. Nya kopplingar från återanvända paket delas endast när befintligt aktivt delningsval, källrättigheter och skrivrätt tillåter det.

## Dataflöde och gränser

- Profil- och matchhistorik läses på Esplays egen origin. Sessionscookies stannar där.
- Den auktoriserade demolänken överförs i minnet till den lokala hjälptjänsten, aldrig till Cloudflare, databasen eller loggar.
- Hämtaren accepterar offentlig HTTPS med verifierad TLS, kontrollerar och låser DNS-adressen och kontrollerar varje omdirigering. Privata adresser, IP-litteraler och URL-inloggning nekas.
- Hämtning och uppackning begränsas till 512 MiB vardera. Rå demo, gzip, bzip2 och zip med en demo stöds. CS2-filens magiska signatur måste stämma.
- Kön analyserar filen och kontrollerar karta och efterfrågade Steam-ID:n. Tillfälliga filer tas bort efter lyckad analys. Egna manuellt nedladdade original rörs inte. En misslyckad analys kan behålla sin köfil för felsökning tills importen avbryts och kön rensas.
- Inga nya Chrome-behörigheter eller betalresurser har lagts till. Enbart normal Esplay-åtkomst används; Premium- och veckogränser avgörs av Esplay.
- Central delning är frivillig och går via befintligt delningsval. Råa demos laddas inte upp till molnet.

## Verifiering

- 142 Python-tester passerade med legitim demofixtur och lokala kartpaket; 19 moln-API-tester passerade.
- 27 webbläsartester passerade i ren miljö; ett separat privat demotest hoppades över där. Strikt TypeScript-kontroll och produktionsbygge passerade.
- Nya regressionstester omfattar kartfilter, exakt en match per spelare, gemensam match mellan fem spelare, SteamID64, befintlig scouting, omrendering, kartval, kartbyte under hämtning, saknad analystjänst, 429 utan automatisk omhämtning, reservationer mellan flikar, avbrott, DNS-kontroll, begränsad uppackning och delningsval.
- Esplays ordinarie knapp användes på den av användaren angivna matchen `HqNMKdNpvGHh`. Den riktiga demon på 221 859 659 byte analyserades i en isolerad databas: 12 CT-rundor och 11 T-rundor för den verifierade testspelaren. Båda sidor gav en-matchsrapporter med korrekt datum; importkön hade noll filer efteråt.
- Riktigt centralt uppslag via match-ID återanvände ett Nuke-paket med 708 observationer utan demohämtning eller parsning.
- Verkligt byggt tillägg i en isolerad Brave-profil läste dashboard och lobbystatistik från den driftsatta molntjänsten med lokalservern avstängd.
- Begränsning: den nya lagknappens fullständiga inloggade nätverkskedja är testad med protokollfixturer. Ingen pågående riktig förmatchlobby fanns att testa hela den nya knappen i. Den ordinarie livehämtningen och parsningen av den riktiga filen verifierades separat. Det är inte samma sak som ett fullständigt liveprov av det nya flödet.

Worker-version: `5d84708a-3d14-4e9e-8355-bb07df947dcf`.

Paket: `release/esplay-scout-0.6.0.zip`, 17 tillåtna filer, 41 287 byte.
SHA-256: `43c5fb9d4b0f444d30f35ec9847ecb8da207e82f6e93d7eae1975b191cddc532`.

Publika primärkällor som kontrollerades: [Esplays klient](https://esplay.com/index-8uQlOUcUz4.js), [profilvyn](https://esplay.com/UserProfile-psu6-A_29l.js), [matchklienten](https://esplay.com/index-hVNdyml9F9.js). Filnamnen är versionsbundna. D1-uppslag använder [bundna parametrar](https://developers.cloudflare.com/d1/worker-api/prepared-statements/); driftsättningen följer projektets installerade [Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/).
