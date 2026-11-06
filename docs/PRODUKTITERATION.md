# Produktiteration 0.2

## Verifierad kartpool

Esplays egen läsbara metadata, `https://esplay.com/api/globals/maps/get`, granskades i en behörig webbläsarsession den 6 november 2026. Klientens flaggdefinitioner kontrollerades: Disabled=1, Matchmaking=2, RankedGathers=4, UnrankedGathers=8, UnrankedSuperGathers=16. Endast poster utan Disabled och med en aktiv poolflagga ingår i `backend/esplay-pool.json`.

Resultat: **51 aktiva poster**, varav **9 matchmakingkartor**. Matchmakingpoolen är Ancient, Anubis, Dust II, Inferno, Mirage, Nuke, Vertigo, Overpass och Cache. Rankade gathers tillför bland annat Train, Cbble, Tuscan, Thera och Season. Övriga aktiva poster omfattar alternativa gather-, aim- och wingmankartor. Avstängda och enbart historiska poster behandlas inte som aktuellt erbjudande.

Workshop-ID sparas separat. Där den riktiga interna filbeteckningen inte är verifierad används en nyckel baserad på workshop-ID; `internal_name` lämnas tomt. Inga filnamn eller kalibreringar gissas.

### Exakt kvarstående databegränsning

Sju befintliga illustrationer från setpos.gg har verifierad CC BY 4.0-licens och kalibrering. **44 aktiva kartor saknar ännu kalibrerad radar med verifierad användningsrätt i detta projekt.** Det omfattar Vertigo, Overpass och Train samt alternativa workshopkartor. Nukes nedre bild saknas också. Dessa begränsningar markeras i registret, API:t och kartbiblioteket.

Offentliga samlingar med extraherade Valve-texturer har granskats. Att ett extraktionsverktyg har MIT-licens ger inte automatiskt samma licens till spelbilderna. Awpy-datas egen licensförklaring skiljer tydligt på skript och Valves material: <https://github.com/pnxenopoulos/awpy-data#licensing>. Workshopkartors material kan också tillhöra andra skapare. Därför har sådana bilder inte paketerats som om de vore fritt licensierade.

Fullständigt radarstöd för alla 51 poster kan **inte** betraktas som färdigt. Nästa underlag som behövs är tillåten kartbild, världskalibrering, verkligt internt kartnamn och eventuella våningsgränser för varje blockerad post. Import och lagring av matchpositioner fungerar oberoende av detta. En felaktig radarkarta visas aldrig som ersättning.

## Positionsidentifiering

1. Små manuellt kalibrerade, höjdbegränsade interiörpolygoner på Mirage kan ge ett direkt namn: Window, Connector, Jungle eller Stairs.
2. Annars används en närliggande referens endast inom dess begränsade radie och rätt höjdnivå.
3. Nästan likvärdiga närliggande referenser kan ge ”Mellan A och B” om punkten också ligger nära förbindelselinjen och mellan dess ändar.
4. I annat fall är namnet null. Ingen teknisk reservetikett visas.

Mirages licensierade illustrations kontur och hål används som en konservativ kartkontur. Den är inte ett exakt navigations- eller kollisionsnät. Polygonerna är manuella produktdefinitioner, inte påstått importerade Valve-volymer. Närhet tar inte hänsyn till siktlinjer eller väggar; den ska inte användas som bevis för kontroll av ett område. Höjdtesterna hindrar exempelvis en punkt under Window från att få Window-etiketten.

Världskoordinater och interna positionsetiketter visas inte i rapporttexter, detaljer eller radartooltips. Koordinaterna finns fortfarande i datamodellen och API:t för spårbar analys och rendering.

## Scouting

Rapportens första del visar endast återkommande slutsatser som klarar konfigurerade miniminivåer, standard 10 mätbara rundor i 3 olika matcher. Annars står ”Otillräcklig data”. Observationer och nämnare går att granska separat. En plats utan säkert namn utelämnas, medan dess position kan visas på radarn.

Nytt mätbart beteende: deltagande i första duellen. Den första registrerade kill-händelsen efter frysslut mellan verifierat motsatta CT/T-sidor väljs. Självmord och friendly fire räknas inte. Spelaren deltar om denne är skytt eller offer. Nämnaren innehåller bara rundor med en sådan händelse och ett levande positionsprov inom en sekund från frysslut. Detta är ingen mätning av vem som initierade kontakten, midkontroll eller aggression. Re-peek och andra ej verifierade mätningar genererar inga etiketter.

## Tillägg och stabil identitet

Den riktiga slutförda matchsidan granskades. Scoreboardens namnlänk är `a.truncate[href^="/u/"]`, inuti flera text- och flexbehållare. Ingen Steam64 syntes direkt i dessa rader. Esplays normala `/api/match/get?id=...` ger matchens valda map_id och användarens stabila numeriska Esplay-ID. Den faktiska offentliga profilsidan visade också en Steam-profillänk.

Tillägget använder samma behöriga metadataanrop, endast för öppnad match. Profilsluggen används för att hitta rätt DOM-rad; scouting slås alltid upp med stabilt Esplay-ID. En lokal, uttryckligt verifierad Esplay-till-Steam-koppling behövs för att koppla till importerade demospelare. Namnlikhet används aldrig för att skapa en sådan koppling. Den kan sparas via spelarprofilens ”Koppla verifierat Esplay-ID” efter kontroll av profilens Steam-länk.

Service workern kan endast läsa ett fast lokalt API. Den vidarebefordrar inga Esplay-cookies, autentiseringshuvuden eller råa API-svar. Inga nya behörigheter för godtyckliga webbplatser behövs. `scripting` har tagits bort. Content script använder MutationObserver, cache, begränsad metadatauppdatering, skugg-DOM och återanvänder en enda komponent per namnfält. Sidbyte, kartbyte och sidval respekteras. Före kartval visas täckning eller vänteläge; utan koppling/underlag visas ”Ingen scoutingdata”.

### Verifieringsgräns för tillägget

Ett faktiskt installerat MV3-tillägg har nu testats i Brave, i en separat tom testprofil utan användarens cookies eller inloggning. På den riktiga offentliga slutförda matchsidan visades scouting under samtliga tio scoreboardnamn och den lokala databasen nåddes. Testet identifierade också att en bredare selector kunde träffa MVP-kort; selektorn begränsades därefter till de observerade scoreboardbehållarna.

Dynamisk omrendering, vänteläge och kartbyte har dessutom testats i en uttryckligen syntetisk lobbyfixture med simulerade Chrome-API:er. En riktig kommande matchlobby genom hela veto- och startförloppet återstår att verifiera. Det installerade testet på en slutförd match ska inte beskrivas som ett sådant livelobbytest.

Reproducerbart script: `scripts/verify-installed-extension.mjs`, med `SCOUT_BROWSER_EXECUTABLE` och `SCOUT_ESPLAY_TEST_URL`. Scriptet använder en isolerad profil och stänger den efter testet; det läser inte användarens browserprofil.

## Designsystem

`shared/design.css` är gemensam källa för webbapp, popup och den isolerade inlinekomponenten: neutrala mörka ytor, sandfärgad primäraccent, läsbar typografisk skala, konsekvent spacing/radier, knappar och fokusmarkering. Webbkomponenterna i `web/src/ui.tsx` återanvänds mellan vyerna. Korta övergångar används endast för tillstånd och hover; `prefers-reduced-motion` stänger av dem.

Inspiration har granskats på <https://www.tasteskill.dev/> och <https://animate-ui.com/>: lågmälda paneler, tydlig hierarki, kontrollerade avstånd och rörelse som stöd för tillstånd. Ingen komponentkod eller hel design har kopierats och ingen tredjepartsskill har installerats från dessa sidor.
