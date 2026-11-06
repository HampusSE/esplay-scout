# Kompatibilitet och tillägg 0.3

## Uppdatering 0.3.2: ikon under Enhancer

Den synliga Scout-texten är borttagen. Siktesikonen behåller tooltip och tillgängligt namn ”Esplay Scout”. Knappen mäter Enhancers synliga `.ee-rail-in`, får exakt samma bredd och placeras 8 px under den i samma kolumn. En ResizeObserver följer menyn när den fälls ihop eller ändrar storlek. Om Enhancer saknas prioriteras toppositionen i samma vänsterspalt (64 px från vänster, 68 px från toppen i den observerade desktop-layouten). Befintlig kontroll av ledigt utrymme och mobilfallback kvarstår. Rankkortet används inte längre som ankare.

Testet för startsidan kontrollerar ikon utan text, bredd, placering, hopfällning och borttagning av Enhancer. Installationskontrollen verifierar även den faktiska menygeometrin i Brave med officiella Enhancer. Beskrivningen av placering i 0.3.1 nedan är historisk.

## Uppdatering 0.3.1: inställningar på startsidan

Scout-knappen med text och siktesikon finns nu på alla Esplay-sidor, även startsidan och repriser. Den prioriterar en ledig plats direkt till vänster om kortet med den synliga etiketten ”Nuvarande rank” eller ”Current rank”. Vid platsbrist används en annan uppmätt ledig yta. Placeringen följer DOM-uppdateringar, scroll och ändrad skärmstorlek. Scout ändrar inte rankkortet eller Enhancers meny.

Inställningarnas livscykel är nu separat från lobbyns. När en lobby lämnas tas scoutingrader, lobbyns observatör, polling och väntande anrop bort; inställningsknappen finns kvar. Navigation tillbaka återupptar scouting. Pagehide städar även det globala gränssnittet, och återställning från webbläsarens sidcache startar det igen. Startsidan gör inga match-/spelaruppslag.

Rankankringen och mobilfallback verifieras i en syntetisk startsidesfixture baserad på den synliga ranketiketten. Publik startsida och avslutad match testas även med installerade Scout/Enhancer i Brave. Den personliga inloggade rankrutan är inte tillgänglig i den isolerade testprofilen. Äldre beskrivningar nedan om att panelen tas bort vid lobbybyte ersätts av denna uppdatering. Version 0.3.1 har 13 godkända Playwright-tester inklusive verklig demoimport, startsidans inställningar och återinträde i lobby. Samkörning med installerade tillägg passerade åter i samtliga fyra scenarier.


Verifierat 2026-11-06. Resultaten gäller den undersökta versionen och Esplays nuvarande DOM, inte alla framtida ändringar.

## Officiell referens och undersökning

[Esplay Enhancer i Chrome Web Store](https://chromewebstore.google.com/detail/esplay-enhancer/ljajnljophajbkojahcmgkpghmdkokia), version 2.4.22, uppdaterad 2026-10-24. Officiellt CRX hämtades från Googles uppdateringstjänst till en separat arbetsmapp, inte detta repository. CRX SHA256: `9a1ca1ff2fb7d22d13ddb68fefe4e702830d1485c90784134c0ed271fdb846d1`.

Den kördes uppackad i en isolerad Brave-profil utan användarens inloggning eller vanliga tillägg. Den publikt åtkomliga, avslutade matchsidan visade tio extra statistikblock med matcher, rating, aim, utility och taggar. Menyn till vänster öppnar kategorier som Allmänt och Utseende; Allmänt öppnades i webbläsaren och spelarform/statistik var aktiverad. Panelen är en egen sidokomponent, inte ett vanligt dialogelement. Menyn går att fälla ihop. Scout har inte kopierat dess kod, illustrationer eller design.

Observerade integrationspunkter:

- `#esplay-enhancer-runtime-root`, en meny utan Shadow DOM.
- `.esplay-enhancer` och `data-component-id="match-player-stats_…"`: egna element i spelarlistan, inte Shadow DOM.
- Enhancer använder även globala stilar och egna layoutjusteringar, vilket gör isolering och mätning viktigare än en bestämd pixelposition.
- Dynamisk montering efter att Esplays innehåll finns. Båda startordningarna måste fungera; Scout förutsätter därför inte att Enhancer redan finns vid start.

Designreferenserna [Taste Skill](https://www.tasteskill.dev/) och [Animate UI](https://animate-ui.com/) granskades som inspiration för typografi, återhållsam rörelse och kontroller. Inga extra designbibliotek krävs. Befintliga `shared/design.css` används i båda Scout-gränssnitten.

## Implementation

Varje Scout-rad och inställningspanelen ligger i Shadow DOM. Endast egna värdelement får inline-stilar. Scout ändrar inte Esplays eller Enhancers befintliga noder/stilar och använder aldrig användarnamnet som databasidentitet. Namnet lokaliserar raden; stabilt Esplay-ID från behörig matchmetadata används för uppslagning.

Inställningsknappen provar lediga ytor från övre vänster. Den mäter länkar, knappar, navigation, bilder, ikoner och Enhancer-komponenter. Om den ytan är upptagen provas andra ytor, inklusive högerkanten. Finns ingen säker flytande yta används normal dokumentlayout. På den undersökta matchsidan blev högerkantens nedre del den säkra placeringen. Placeringen omprövas vid siduppdateringar, polling och ändrad fönsterstorlek.

Panelen har scoutingfilter, lagval, CT/T, beteendetaggar, detaljvy, kartfilter, underlagsindikator, rundantal, textstorlek, antal taggar, kompakt/utökad layout, Enhancer-anpassning, manuell radplacering, återställning, anslutningsstatus, profilens uppdateringstid, cachetömning och dashboardlänk. Inställningar lagras lokalt i `chrome.storage.local` under `esplayScoutSettings` och tillämpas utan omladdning. Tangentbordsfokus, Escape och fokusåterställning hanteras av inbyggd modal dialog. Panelen ryms även vid 390 px och kan rullas.

Lagval är uttryckligt: Esplays lag 1 eller 2. Om laget inte är valt och bara ett lagfilter är aktivt döljs rader tills ett lag väljs. Scout gissar aldrig kontots lagtillhörighet.

Scouting visas under namnet, eller på egen rad i spelarkortet efter manuellt val. Kompakt läge visar högst två observationer på en textrad; utökat läge visar upp till tre på högst två textrader samt valbart underlag. Med Enhancer eller begränsad bredd väljs kompakt läge automatiskt. Klick öppnar en separat spelarvy. Observationer kapas visuellt vid platsbrist och finns i detaljvyn.

Endast analysmotorns styrkta position och deltagande i första duellen blir taggar. Första duellen kallas aldrig aggression. Rundor, antal matcher, datum, aktualitetsviktning och minimiunderlag kommer från befintlig analysmotor. API:et skickar kompakta mått utan rå evidensrader. Otillräcklig data kan visas eller döljas. Utan kartval visar bred vy endast antal analyserade matcher; kartbeteenden blandas inte till en allmän spelarprofil.

30 sekunders cache, högst 200 poster och sammanslagning av samtidiga likadana uppslag. DOM-observationer debouncas 250 ms och ignorerar interna ändringar. Matchmetadata kontrolleras normalt var tionde sekund när fliken är synlig, så ett kartbyte behöver ingen omladdning. Föråldrade metadataanrop avbryts; generationskontroll hindrar sena svar från att hamna i fel lobby/sida. Vid navigation tas rader, panel, observer, lobbyintervall och resize-lyssnare bort och backendanrop avbryts. En liten navigationskontroll finns kvar för att upptäcka återinträde. Offline visas som status och kan återhämtas utan omladdning.

## Genomförda tester

- Byggkontroll inklusive strikt TypeScript: godkänd.
- 37 Python-tester: godkända, inklusive legitim verklig demo och kompakt API utan rå evidens.
- 12 Playwright-tester: godkända, inklusive verklig demoimport, kartbyte, omrendering, sparade inställningar, lagfilter, detaljer, CSS-isolering, offline/återhämtning och navigation.
- Installerade tillägg i verklig Brave/Chromium, 1440×1000 och 390×844:

| Scenario | Scout-rader | Enhancer-statistikblock | Överlapp mellan dessa | Sparat efter omladdning | Cleanup |
|---|---:|---:|---:|---|---|
| Scout ensam | 10 | 0 | 0 | Ja | Ja |
| Båda, normal start | 10 | 10 | 0 | Ja | Ja |
| Enhancer först | 10 | 10 | 0 | Ja | Ja |
| Scout först | 10 | 10 | 0 | Ja | Ja |

Normal samkörning använder båda paketen utan instrumentering. För att säkert åstadkomma respektive startordning skapar testet tillfälliga kopior och fördröjer enbart det ena innehållsskriptets start med tre sekunder. DOM-monteringens ordning loggas och kontrolleras. Produktpaketen ändras inte. Kopiorna tas bort efter körning.

Skärmbilder granskades visuellt. Ett upptäckt problem med ärvd standardfont och en tidig animation i skärmbilden rättades. Scout-rader ligger över Enhancers separata statistikblock utan att ersätta dem. Inställningsknappen täcker inte Esplays logotyp eller Enhancer-menyn i de granskade vyerna.

Reproduktion i PowerShell efter `npm run build` och startad backend:

```powershell
$env:SCOUT_ENHANCER_PATH='C:/sökväg/till/officiellt/uppackat/tillägg'
$env:SCOUT_ESPLAY_TEST_URL='https://esplay.com/m/DITT_MATCH_ID'
$env:SCOUT_BROWSER_EXECUTABLE='C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe'
node scripts/verify-compatibility.mjs
```

Inga tredjepartspaket, sessionsuppgifter, privata demos, databaser eller skärmbilder med spelardata följer med Git.

## Begränsningar

- Faktisk samkörning verifierades på en avslutad, publikt åtkomlig match. Pågående inloggad gather/veto och kontoanknutna betal-/chattfunktioner har inte verifierats. Kartbyte och dynamiska spelarbyten verifierades med syntetisk DOM och behörig metadatafixture, inte genom att ändra en riktig match.
- Detta är inte en garanti för framtida Enhancer-/Esplay-versioner eller alla möjliga dragna panelpositioner. Den manuella radplaceringen finns för ändrad layout.
- CT/T väljs uttryckligt; Scout gissar inte aktuellt lag/sida eller kontots identitet.
- Utan vald karta finns ingen sammanblandad beteendeprofil över flera kartor. Med kartfilter av får man endast databasens övergripande matchantal tills karta väljs.
- Re-peek, tidig aggression, pushar, rotationsbeteende och öppningsrutter är ännu inte styrkta mått och får inga påhittade taggar. Befintlig karttäckning och krav på minst 10 rundor i 3 matcher kvarstår.
- Riktiga spelare i den importerade enskilda matchen har fortfarande otillräcklig data för långsiktiga slutsatser. Visuella tester med tillräckligt underlag använder tydligt syntetiska testvärden.
