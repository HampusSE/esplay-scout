# Aktuell verifiering

För den aktuella produktiterationen och återstående kart-/lobbybegränsningar, se [PRODUKTITERATION.md](PRODUKTITERATION.md). Protokollet nedan beskriver även tidigare milstolpar; äldre kartbegränsningar ska inte läsas som aktuell UI-funktion.

# Verifieringsprotokoll

## Verkligt underlag

Den offentliga testfilen från <https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem> hämtades lokalt. SHA-256: `84a1a4191302bdd2a3bbb5a727842093744b1fb1a228aeec630369e44b622cb2`.

Den första importen gav Mirage, 10 spelare, 10 grupper och 17 781 positionsprov. Dessa ursprungliga antal räknade även med avslutssegment. Efter korrigeringen av rundtider nedan används endast rundor med observerad freeze-till-live-övergång. Ett positionsmått räknades fram och visades i React-gränssnittet. Detta är en parserutvecklares offentliggjorda demo. Råfilen och spelaruppgifterna ingår inte i repot.

En användartillhandahållen Esplay-demo har därefter importerats och kontrollerats lokalt, inklusive filidentitet, spelare, positionsmått och korrekt frysslut. Ingen sådan matchdata eller råfil ingår i repot. Detta verifierar demoimport från Esplay, inte den separata 2D-replayadaptern.

## Rättning av rundtider

`total_rounds_played` ökar vid rundslut. En grupp kan därför börja med föregående rundas avslutssegment, där `is_freeze_period` redan är falskt. Den första falska flaggan i gruppen är inte ett giltigt frysslut. Parser v2 kräver nu observerad frysfase följd av live, filtrerar bort det föregående avslutet och hoppar över grupper utan verifierbar övergång. Tester täcker felet och uppgradering av tidigare importer. Positionsmått från äldre demoimporter undertrycks tills originalfilen har importerats igen; samma fil kan då uppgraderas utan att skapa en dublett.

## Genomförda kontroller

- Python: validering, kompakta spelardeltan, behörig rundfiltrering, säker identitetsmappning, koordinatkonvertering, rundgränser, saknade/döda positioner, aggregat, minimiprov, API, atomiska importfel, dublettskydd, utökad rundtäckning, radering och lokala ursprungskontroller.
- Verklig demo: demoparser2, normalisering, positionsobservationer.
- Webbläsare: import via filväljare, API-lagring, spelarval, sidval, synligt positionsmått samt navigering.
- Tillägg: TypeScript-byggnad, URL- och synlig-ID-identifiering i webbläsare med simulerat Chrome-API, dashboardlänk.
- Produktionsbygge: TypeScript för webbapp och tillägg samt Vite/esbuild.
- Produktionsberoenden: npm audit utan rapporterade sårbarheter vid kontrolltillfället.

Webbläsartestet upptäckte en konkurrensbugg vid sidbyte: ett gammalt CT-svar kunde skriva över T-profilen. Inaktuella svar ignoreras nu och testet passerar.

## Återstående verifiering

Installation av ett riktigt MV3-tillägg kunde inte testas här: Chromium med tillägg kunde inte startas i miljön. Chrome-API:erna simulerades därför i komponenttestet; detta ersätter inte en verklig installationskontroll.

Liveanslutning till Esplay kunde inte återanslutas. Förstarundans payload har inte exporterats och decoderresultatet har inte jämförts visuellt med replayen. Esplay-adaptern är experimentell och automatisk import avstängd.

Ingen jämförelse mot en kalibrerad kartbild, automatisk lagidentifiering, avancerad aggression eller re-peek har verifierats. De delarna är inte färdiga funktioner.
