# Verifieringsprotokoll

## Verkligt underlag

Den offentliga testfilen från <https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem> hämtades lokalt. SHA-256: `84a1a4191302bdd2a3bbb5a727842093744b1fb1a228aeec630369e44b622cb2`.

Importen gav Mirage, 10 spelare, 10 rundor och 17 781 positionsprov. Ett positionsmått räknades fram från dessa verkliga positioner och visades i React-gränssnittet. Detta är en parserutvecklares offentliggjorda demo, inte verifierad Esplay-data. Råfilen och spelaruppgifterna ingår inte i repot.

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
