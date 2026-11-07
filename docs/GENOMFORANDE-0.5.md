# Genomförande 0.5 — leverans 7 november 2026

Arbetsplanens samtliga steg godkändes av operatören. Följande är genomfört:

- Automatisk identifiering av eget lag från Esplays befintliga sessionsendpoint; reservlag borttaget. Steam64 är fortsatt statistiknyckel.
- Kortare meny, separata moduler för identitet och inställningsvy. Dubbla placeringsval och importtekniska reglage borttagna från tillägget.
- Validerad SQLite-säkerhetskopia före borttagning av oanvända dubbla rund-/positions-/händelsetabeller. Match-JSON är huvudkälla. Befintlig databas komprimerades från 259 608 576 till 109 506 560 byte med oförändrade postantal.
- Profiluppdatering begränsad till berörda spelare/kartor, gemensam spelarfråga, inkrementell delningskö, förnyelse och återkallelse av delade identiteter.
- Slutkontroll: 125 Python-tester, 16 moln-API-tester, strikt TypeScript och produktionsbygge passerar. Webbläsarsviten har 19 fall; 18 passerar utan privat demofil och demoimportfallet kontrolleras separat med ett legitimt lokalt demoprov.
- Riktig Brave-extension mot driftsatt moln utan lokal hjälptjänst gav en färdig profil med sex matcher och sju mått. Fyra kontroller på operatörens avslutade matchlänk passerade: Scout ensamt, med Enhancer och båda laddningsordningarna; tio spelarrader och inga uppmätta överlappningar.
- Ett okänt eget lag får inte längre dölja all tillgänglig scouting när ett lagfilter är valt. Namnbyten uppdaterar även cachade profiler på andra kartor. Mörk inställningsdialog fick korrigerad textkontrast.
- Cloudflare MCP verifierad; officiella färdigheter installerade. Wrangler är projektets verktyg, version 4.158.0.
- Cloudflare Worker publicerad på https://esplay-scout-shared.seeberghampus.workers.dev och D1 skapad med EU-jurisdiktion. Ingen betalplan aktiverad.
- Personlig läsåtkomst för tillägg och separat bidragsåtkomst för hjälptjänst. Nycklar ligger endast i privata data/cloud-filer, aldrig i Git eller paket.
- Moln-API med kompakta matchmått, samlade lobbyuppslag, medlemskontroll, begränsning av anrop och daglig rensning. Radering/återimportsblockering samt återkallelse har tester.
- Publik friståendetext, support och integritetspolicy med operatörens angivna kontaktadress. Begränsad driftspårning med borttagna frågeparametrar.

## Källgodkännande

Operatören rapporterade 6 november 2026 att Esplays skapare Pani gett tummen upp till projektet och användningen, under villkoret att det inte framställs som kopplat till eller skapat av Esplay. Detta är ett av operatören rapporterat besked, inte en separat kontrollerad skriftlig licens eller ett påstående att Esplay officiellt godkänt produkten.

Referens: provider-owner-approval-reported-by-operator-2026-11-06. Vanliga konto-, abonnemangs- och nedladdningsgränser gäller fortfarande. Delning kräver dessutom användarens aktiva val och individuell skrivrätt. Endast importer med en Esplay-matchreferens från den betrodda bidragsgivaren är berättigade enligt denna referens; filnamnet är inte ett kryptografiskt äkthetsbevis. Fristående demoprover omfattas inte.

## Leverans och återstående begränsningar

Version 0.5.0 har ett rent ZIP-paket med 14 tillåtna filer, egna ikoner, syntetiska butiksbilder, publicerad integritetspolicy och svenskt butiksunderlag. Personliga anslutningsnycklar finns endast lokalt. Paket och källkod kontrolleras mot dessa nycklar före leverans. Kontoadressen publiceras endast enligt operatörens uttryckliga val: seeberghampus@gmail.com.

13 befintliga, berättigade matcher har synkroniserats till pilotens gemensamma databas med det tidigare aktiverade delningsvalet. Ett fristående demoprov delas inte. Ingen rå demofil laddas upp centralt. Den lokala säkerhetskopian från lagringsmigreringen finns kvar; utrymmesjämförelsen ovan avser den aktiva databasen.

Förmatchvisning, kartval utan siduppdatering och fortsatt visning medan nya importer väntar är verifierade med fixtures. Ingen riktig pågående förmatchlobby har funnits tillgänglig under slutkontrollen. Detta behöver verifieras vid nästa riktiga match.

Automatisk fjärrhämtning av nya Esplay-demos ingår ännu inte i piloten. Vanliga auktoriserade nedladdningar och den bevakade importmappen fungerar. Tio-matchersintroduktionen är frivillig och kräver tillgängliga filer; installationen låses inte av saknade demos. En ny molnanvändare behöver en personlig läsanslutning från operatören.

Operatören slutförde Chrome Web Store-kontot och kontaktverifieringen. Version 0.5.0 skickades därefter in efter uttryckligt godkännande av dataintygandena och granskarens separata läsåtkomst. Google visar Pending review; automatisk publicering som kostnadsfri, olistad pilot är vald. Inför bred lansering behövs dokumenterad grund för delning av andra spelares uppgifter, riktig förmatchkontroll och en begränsad belastningspilot. Tillägget är ännu inte godkänt eller publicerat av Google. Ingen betalplan har aktiverats för Scout-tjänstens drift.

Ladda om det befintliga tillägget i Brave och därefter Esplay för att ta den nya versionen i bruk. Läsanslutningen kan importeras i introduktionen under Profil och delning. Skrivaranslutningen ska stanna i den lokala hjälptjänsten.

