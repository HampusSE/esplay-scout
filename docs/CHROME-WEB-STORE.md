# Chrome Web Store — 0.7.0 inskickad

## Inskickad 0.7.0, 9 november 2026

Google har bekräftat **Your extension was submitted for review**, **Item submitted**
och **Pending review**. Automatisk publicering efter godkännande är markerad.
Distributionen förblir kostnadsfri och olistad. Paketvyn verifierade utkast 0.7.0
mot nu publicerad 0.6.1. Inga nya manifestbehörigheter infördes.

Butikstexten är sparad och verifierad från en separat flik: kodaktivering,
kontobunden kvothantering och fortsatt krav på lokal analystjänst för nya demos.
Den ännu avstängda centrala hämtningen beskrivs uttryckligen som under införande.
Operatören bad att skicka denna begränsade pilot nu trots kvarvarande servertest.
Se [releasekontroll](RELEASE-0.7.0.md) och [exakt butikstext](store-description-0.7.0.txt).
Titel, ikon och befintlig enda galleribild behölls. Bekräftelsebild:
`release/store-0.7.0/review-submitted.png` (lokal, inte i Git).

## Inskickad 0.6.1, 8 november 2026

Google har tagit emot version 0.6.1 med status **Pending review** och automatisk publicering efter godkännande. Distributionen förblir kostnadsfri och olistad. Den tidigare granskningen av 0.5.2 avbröts på operatörens uttryckliga begäran att uppdatera butiken till 0.6.1. Den redan publicerade 0.5.1-versionen ligger kvar tills den nya versionen godkänns.

Butiksgalleriet innehåller exakt en ny bild, baserad på operatörens bildreferens. Samma motiv används som liten förhandsvisningsbild. Butiksbeskrivningen är uppdaterad för automatisk Steam-koppling och en kartdemo per lagspelare. Ikon och titel är oförändrade. Se [releasekontroll](RELEASE-0.6.1.md), [exakt butikstext](store-description-0.6.1.txt) och [bildfiler med prompt](../assets/store/README.md).

## Uppdatering 0.5.2, 8 november 2026

0.5.1 är godkänd och publicerad som olistad. Rättningen 0.5.2 skickades tidigare in med automatisk publicering efter godkännande. Dess granskning ersattes av 0.6.1 den 8 november. Dashboarden öppnas nu i tillägget och molnläsning kräver ingen lokal tjänst. Se [releasekontrollen](RELEASE-0.5.2.md).

## Ursprunglig inskickning, 7 november 2026

- Tilläggs-ID: `okngemnndlpkadnfofopdlakniilfoef`.
- Utgivarnamn: Seeberg. Offentlig kontaktadress verifierad; butikens supportfunktion aktiverad.
- Version 0.5.0 uppladdad med svensk beskrivning, spelkategori, ikon och två demonstrationsbilder.
- Distribution sparad som kostnadsfri och olistad: åtkomst via länk, ingen öppen butikssökning.
- Integritetsformuläret anger kontoidentifierare, autentiseringsuppgifter för Scout, IP-adress, relevant aktuell Esplay-sida och webbplatsinnehåll. Ingen fjärrkod används.
- Separat återkallningsbar läsmedlem för Google aktiverad. Operatören godkände uttryckligen att läsnyckeln anges i Googles konfidentiella testformulär. Ingen skrivrätt, operatörsnyckel eller publik nyckel ingår.
- Operatören godkände de tre dataintygandena och inskickningen. Google bekräftade mottagandet med status **Pending review**. Automatisk publicering efter godkännande är vald; distributionen förblir kostnadsfri och olistad.
- [Utvecklarkonsolens status](https://chrome.google.com/webstore/devconsole/c7980349-f4f1-43fe-954a-f86f9a4b31c2/okngemnndlpkadnfofopdlakniilfoef/edit/status). Inskickning innebär inte att Google godkänt produkten.
- Senaste kodkontrollen på GitHub passerade för `6847b87`.

## Titeljustering 0.5.1

Titeln ändrades på operatörens begäran till exakt **Scout för Esplay**. Paketjämförelse bekräftar att endast manifestets namn och version ändrats. Det tidigare granskningsärendet återfördes till utkast för paketbyte och version 0.5.1 skickades därefter in med samma automatiska publicering som olistad pilot.

## Färdigt underlag

- Namn: **Scout för Esplay**.
- Kort beskrivning: Kart- och sidspecifik CS2-scouting direkt i Esplays matchlobby. Fristående projekt, inte skapat av Esplay.
- Enskilt ändamål: Visa tillgänglig, kart- och sidspecifik CS2-matchanalys under spelarnamnen i den aktuella Esplay-lobbyn.
- Webbplats: https://esplay-scout-shared.seeberghampus.workers.dev/
- Integritet: https://esplay-scout-shared.seeberghampus.workers.dev/privacy
- Support och dataskydd: seeberghampus@gmail.com (operatörens uttryckligen valda offentliga kontakt).
- ZIP: `release/esplay-scout-0.6.1.zip`; SHA-256 i intilliggande fil. Manifestet ligger i arkivets rot.
- Ikoner: 16, 32, 48 och 128 px; egen vektorkälla i `extension/icons/source.svg`.
- Galleribild: `assets/store/scout-brand-0.6.1.png`, 1280 × 800, RGB PNG. En enda varumärkesbild ersätter de två tidigare demonstrationsbilderna. Samma motiv används i `scout-small-promo-0.6.1.png`, 440 × 280. Inga spelarnamn eller matchuppgifter ingår.

## Förslag till lång beskrivning

Förbered nästa CS2-match med tillgänglig scouting direkt i Esplays matchlobby. Scout visar observationer för den valda kartan och CT/T-sidan, till exempel vanliga positioner vid bestämda tidpunkter och deltagande i första duellen.

Sparat underlag kan visas före matchstart utan manuell omladdning. Saknas tillräckligt underlag visar Scout det tydligt. Verktyget gissar inte aggression, re-peek eller rotationer som analysen inte kan styrka.

Denna version är en begränsad pilot. Delad scouting kräver personlig pilotåtkomst, men ingen lokal Python-tjänst. Import och analys av egna demofiler kräver den separata lokala hjälptjänsten. Med lagknapparna kan en senaste tillgänglig demo på vald karta hämtas per spelare. Hämtning och analys kräver den lokala analystjänsten och sker inom Esplays inloggning, abonnemang och kvoter. Import och delning är frivilliga; installationsguiden kan slutföras utan tio demos.

Scout är ett fristående projekt. Det är inte skapat av, anslutet till eller en officiell produkt från Esplay eller Valve.

Kom igång: öppna Scout-dashboarden i tillägget och importera din personliga läsanslutning. Dashboarden och molnscouting fungerar utan en lokal Python-tjänst. Lokal demoimport är en separat, valfri funktion.

## Behörigheternas ändamål

- `storage`: lokala inställningar, aktivt delningsval och personlig läsåtkomst. Inga administratörs- eller skrivarhemligheter ingår i paketet.
- `activeTab`: popupens kontroll av den aktiva Esplay-matchen och användarens manuella uppdatering.
- Innehållsskript på `https://esplay.com/*`: scouting under spelarnamnen samt den uttryckligen önskade inställningsknappen på startsidan.
- Värdåtkomst till den exakta Scout-tjänsten: läsa delade scoutingprofiler via HTTPS.
- `http://127.0.0.1:8000/*`: kommunikation med den valfria lokala tjänsten för egen demoanalys.

Ingen generell webbhistorik, lösenordsåtkomst, fjärrkörd kod, annonsfunktion eller åtkomst till samtliga webbplatser behövs. JavaScript är bundlat i paketet; servern levererar endast data.

## Innan en uppladdning skickas för granskning

1. Ägaren har slutfört kontoregistrering, kontodeklaration och kontaktverifiering hos Google. Hantera framtida kontokrav direkt i Google-kontot.
2. Fyll butikens aktuella integritetsformulär utifrån verkliga dataflöden: spel-/kontoidentifierare, matchinnehåll, endast relevant aktuell Esplay-sida och personlig autentiseringsinformation för pilotåtkomst. Markera inte att verktyget saknar användardata.
3. Beskriv pilotbegränsning och hjälptjänst tydligt. Ge granskaren en separat, återkallningsbar **läsåtkomst** och testinstruktioner; skicka aldrig operatörens eller en bidragsgivares nyckel.
4. Dokumentera operatörens rättsliga grund och intresseavvägning för andra spelares uppgifter före bred lansering. Esplays godkännande och importörens samtycke är separata frågor.
5. Verifiera en riktig förmatchlobby med den publicerade kandidatversionen när en sådan finns. Fixtures och avslutade matcher ersätter inte detta kontrollfall.
6. Börja med en begränsad/unlisted pilot och mät kostnad, svarstid och fel innan öppen distribution.

Google avgör godkännande. Ett byggt och testat paket innebär inte att det är granskat eller godkänt av butiken.

Källor: [förberedelser](https://developer.chrome.com/docs/webstore/prepare), [datapolicy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), [fjärrkod](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code), [utvecklarkonto](https://developer.chrome.com/docs/webstore/register).
