# Version 0.4 — scouting före start, importkö och delad data

## Implementerat och tillgängligt lokalt

- Förmatchflödet väntar inte på demoanalys. Sparade kartprofiler hämtas först, befintliga rader behålls vid uppdatering och täta DOM-ändringar avbryter inte pågående uppslag. Under kartval kontrolleras matchmetadata ungefär var 1,5 sekund. Efter valt kart-ID används rätt karta och normal metadata-cache. Ingen omladdning krävs. Byte till en annan redan vald karta kan ta upp till cirka tio sekunder.
- Stabilt Esplay-ID används i lobbyn. Steam64 används för analys och verifierade identitetskopplingar. Eget SteamID64 eller en numerisk Steam-profillänk kan anges i guiden; sparade Esplay–Steam-kopplingar identifierar laget automatiskt. Äldre inställningar med internt Esplay-ID migreras när en koppling finns; lag 1/2 är ett reservval begränsat till den aktuella matchen. Systemet väljer aldrig fem spelare genom att gissa när det finns fler än fem kandidater eller laget är okänt.
- Persistent SQLite-kö: deduplicering, prioritering av karta och datum, högst två analyser, paus/avbrott/återupptagning, återställning efter processomstart och exponentiell backoff. Matchhash och parserrevision kontrolleras innan en redan analyserad fil parsas igen.
- Lokala Esplay-filer upptäcks automatiskt i konfigurerad importmapp. Filnamn som ett Esplay-ID och korrekt CS2-header krävs för automatisk registrering. Filen ska vara stabil, högst 512 MB och inte vara en symbolisk länk. Endast arbetskopian raderas efter lyckad analys. Ursprungliga nedladdningar lämnas kvar.
- Importmappen är nu inställd på den tidigare använda nedladdningsmappen på denna dator och sparas i den privata databasen. Nya installationer använder `data/inbox` eller `SCOUT_DEMO_INBOX`. Importkön har också en filväljare för varje match och hanterar normaliserad JSON.
- Inställningar för automatisk planering, mål 1/3/5/10 historiska matcher, aktuell karta/andra kartor, uppdatering av gamla profiler och samtidighet är kopplade till backend. Tillräckliga aktuella profiler kan stoppa onödig import. Saknat matchdatum räknas inte som bekräftad aktualitet.
- Ny installationsguide erbjuder upp till tio lokala matchfiler, profilinställning och frivilligt delningssamtycke. Ingen fastnar för att tio filer saknas, backend är offline eller några importer misslyckas. Guiden öppnas vid nyinstallation och kan nås via **Profil och delning** i Scout-panelen.

## Tillåten insamling kontra spärrad hämtning

[Esplays aktuella villkor](https://esplay.com/terms), granskade 6 november 2026, beskriver nedladdningsbara matchinspelningar och analys som användningsområde men kräver också skriftligt tillstånd för kopiering av innehåll. Något uttryckligt godkännande av automatisk historikinsamling, massnedladdning eller vidare delning har inte kunnat verifieras. Därför startar prototypen inga nya historik-, demo- eller Premium-replayhämtningar från Esplay.

Lokal historik upptäcks från redan analyserade matcher och dedupliceras automatiskt. Saknade matchreferenser kan köas, men utan tillåten fil står de som **Inväntar din matchfil** med orsak **provider_permission_required**. När en legitimt nedladdad fil blir tillgänglig går analysen automatiskt vidare. Detta kräver inte mer Esplay-kvot. Den faktiska återstående kontokvoten är okänd och visas aldrig som en uppfunnen siffra.

Kön innehåller en atomisk veckoliggare för en framtida godkänd hämtadapter och tester för kvotgräns och Retry-After. Ingen sådan extern hämtadapter är aktiverad. Användarsamtycke till delning gör inte Esplays åtkomstregler mindre strikta.

För att aktivera verklig helautomatisk insamling behövs skriftligt tillstånd och ett verifierat gränssnitt för kontoidentitet, spelarhistorik, nedladdningsrätt och aktuell kvot. Därefter kan en adapter kopplas till kön; inga alternativa konton eller Premium-omvägar behövs eller finns implementerade.

## Kartstöd: vad som faktiskt är färdigt

Esplays eget register omfattar 51 aktiverade kartor i den verifierade ögonblicksbilden, inte bara Active Duty. Den publika metadataresponsen kontrollerades igen och innehöll 87 poster före filtrering.

En egen extraktor läser `env_cs_place`, ursprung, QAngle, skalning och fysikens konvexa volymer ur installerade VPK-filer med officiella ValveResourceFormat/Source2Viewer-CLI 20.1. Planekvationer kontrolleras mot källans vertexpositioner innan de används. Ingen kod eller grafik från CS2Callouts kopierades. Lokal användning av spelmaterial innebär inte rätt att distribuera det; alla extraherade filer ligger under ignorerad `data/` och följer inte med Git.

| Karta | Exakta callout-volymer | Radarplan |
|---|---:|---:|
| Mirage | 23 | 1 |
| Dust II | 43 | 1 |
| Anubis | 62 | 1 |
| Inferno | 46 | 1 |
| Ancient | 18 | 1 |
| Nuke | 58 | 2 |
| Cache | 66 | 1 |
| Vertigo | 50 | 2 |
| Overpass | 26 | 1 |
| Train | 26 | 2 |
| Pool Day | 0 namngivna volymer i källan | 1 |

Det ger 418 exakta volymer på tio kartor samt radar och kalibrering för Pool Day. Ytterligare 40 registerkartor saknar motsvarande lokala källfiler. Fullständigt stöd för alla 51 är alltså **inte** uppnått. Avsaknad av regiondata eller bild redovisas per karta i `/api/map-coverage` och i kartbiblioteket. Inga gissade världsceller visas. Extraktorn stöder även lokalt installerade Workshop-paket identifierade via registrets Workshop-ID, men inga av de saknade registrerade Workshop-kartorna fanns installerade vid kontrollen.

Exakt platsidentifiering använder hela 3D-volymen. Nuke, Train och Vertigo använder verkliga höjdgränser ur overview-filerna. Punkter på gränsen, i överlappande motstridiga områden eller med ogiltiga koordinater får inget namn. Explicit radarrotation stöds; spelets HUD-flagga `rotate` misstolkas inte som en 90-graders rotation av en nordorienterad radarbild.

## Observationer och tolkningar

Kartoberoende, med samma minimiunderlag per karta och sida:

- Observerad startposition samt position vid 10, 20 och 30 sekunder.
- Namngivna områden vid 10/20/30 sekunder som en observerad sekvens. Sekvensen påstår inget om vägen mellan provpunkterna.
- Deltagande i första duellen.
- Skada mot motståndare under de första 20 sekunderna. Negativa resultat kräver demoformatets händelseström och täckning genom mätfönstret. Postum utility-skada kan ingå.

Aggression, pushar, taktiska rotationer, lurk och re-peek är inte belagda av dessa mått och får fortfarande inga sådana etiketter. För re-peek behövs bland annat tätare positioner och verifierad kontakt/sikt. Ett spelarnamn som förekommer på Mirage används aldrig som belägg för en Nuke-profil.

## Delad databas och samtycke

`cloud/` innehåller en implementerad Workers/D1-tjänst och migrationer. `backend/shared_sync.py` har cache, bakgrundsuppslag, identitetsuppslag, persistent utkorg, återförsök och återanvändning av redan analyserade hashvärden. Två installationer kan dela observationer via tjänsten när den är konfigurerad. Lokal och central evidens för samma match slås inte ihop två gånger.

Skrivåtkomst kräver en individuell medlemstoken, servergodkända källrättigheter och uttryckligt lokalt samtycke med versionsnummer. Nya användare får inte automatiskt skrivbehörighet till den gemensamma databasen. Pilotens medlemmar behöver godkännas av operatören. Uppgifter som saknar tillstånd skickas inte. Läsnycklar kan vara separata från bidragsnycklar.

Delningsformatet innehåller matchhash/valfritt verifierat match-ID, analys-/geometriversion, karta, känt datum, Steam-/Esplay-kopplingar med bevisreferenshash och avgränsade observationer med utvalda positionsprov. Det innehåller inte spelarnamn, röster, cookies, sessionstokens eller råa demofiler. Spelar-ID:n är fortfarande personanknutna uppgifter; formatet är inte anonymt.

Schemalagd rensning tar bort central matchdata efter 90 dagar och tar bort identiteter utan kvarvarande matcher. Samtycke kan återkallas i guiden. Det stoppar framtida bidrag; redan delade uppgifter hanteras av operatören enligt informations-/raderingsrutinen. Instruktioner och kostnadsjämförelse finns i [DRIFT-OCH-DELNING.md](DRIFT-OCH-DELNING.md).

**Den centrala tjänsten är inte publicerad eller ansluten på denna dator.** Inga privata importer har laddats upp. Konto, D1-ID, medlemsnycklar och ett faktiskt godkännande av delningskällan saknas. Att koden och lokala tester fungerar är inte ett påstående om en aktiv gemensam produktionstjänst.

## Verifiering och begränsningar

- Byggkontroll och TypeScript godkända.
- 115 Python-tester, inklusive lokal VPK-geometri på tio kartor och verklig demo, godkända vid full körning.
- 6 Workers-tester med riktig SQLite bakom D1-gränssnittet: två medlemmar, skriv-/läsrätt, samtycke, deduplicering, kartseparering och validering.
- 16 Playwright-tester: inklusive förmatchfixture med kontinuerliga DOM-uppdateringar och kartval utan omladdning, importkö och installationsguide.
- Installerat tillägg i isolerad Brave: en verklig, ej avslutad match visade 11 Scout-rader, inklusive matchens extra/ersatta deltagare. Fem motståndare identifierades för den explicit valda testidentiteten. Inga externa demos hämtades. Datan för de spelare som saknades i lokal databas visades som saknad, aldrig som påhittade beteenden.
- Användarens tidigare länk var redan avslutad vid kontrollen. Exakt kartvalsförlopp på användarens egen inloggade lobby kunde inte återspelas; detta täcks av förmatchfixture och behöver även återkontrolleras vid nästa faktiska match.
- 13 redan importerade demos på sex kartor byggdes om lokalt: Mirage, Ancient, Anubis, Dust II, Nuke och Overpass. 6 743 namngivna prov stämde överens med den nya motorn. Oidentifierade prov lämnades utan namn. Inga råa matchdata behövde hämtas igen.

Körinstruktioner för lokala mappar och verifiering:

```powershell
python scripts/extract-local-maps.py --cli C:/verktyg/Source2Viewer-CLI.exe --game 'C:/din-CS2-installation/game/csgo'
python -m scripts.audit-local-analysis
$env:SCOUT_TEST_DEMO='C:/din-legitima-match.dem'
$env:SCOUT_LOCAL_MAP_TESTS=(Resolve-Path data/map-packs).Path
python -m pytest -q
npm run build
npm run test:e2e
node --test cloud/worker.test.mjs
```
