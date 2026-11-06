# Designsystem

## Principer

Scouting ska kunna läsas snabbt. Hierarkin är spelarens identitet, tillförlitlig slutsats eller tydlig brist på underlag, sedan radar och expanderbara observationer. Färg används sparsamt för primär handling, valt tillstånd och lag på radarn. Ingen dekorativ gradient, illustration eller badge ska konkurrera med underlaget.

## Gemensamma värden

`shared/design.css` innehåller färger, textstorlekar, spacing, radier, skugga och rörelsekurva. Primäraccenten är dämpad sand. CT och T har separata, dämpade datafärger. Typografiska huvudnivåer är 30–34, 19, 14, 13 och 11 px. Spacing bygger på 4, 8, 12, 16, 24, 32, 48 och 64 px. Knappar har tydliga primary-, secondary- och ghost-varianter.

Webbappen importerar samma fil som kopieras till extensionens popup och bäddas i dess isolerade skugg-DOM. `web/src/ui.tsx` erbjuder gemensamma knappar, paneler, sidrubriker, tomlägen och status. Formfält, menyer och tabblika segment följer samma tokenvärden och fokusmarkeringar.

## Interaktion

Hover och tillstånd växlar över 140 ms. Laddningsskelett används medan profiler hämtas. Inaktuella profilsvar ignoreras efter spelar-, kart- eller sidbyte. Detaljer använder tillgängliga HTML-details och summary. Knappar och kontroller har synlig tangentbordsfokus. `prefers-reduced-motion` stänger av rörelse.

## Responsivitet

Vid smala skärmar blir sidomenyn en horisontellt skrollbar navigering, listor och profiler staplas och kartan håller sin kvadratiska koordinatrymd. Spelardetaljer, import, lobby och matchutforskare kontrolleras vid 390 px utan horisontellt sidspill. Desktop kontrolleras vid 1440 px. Horisontell skrollning inne i mobilmenyn är avsiktlig och får inte bredda hela sidan.

## Inspiration

[Taste Skill](https://www.tasteskill.dev/) har granskats för lågmälda appytor, typografisk hierarki och medveten spacing. [Animate UI](https://animate-ui.com/) har granskats för korta, tillståndsdrivna interaktioner och tillgängliga kontroller. Ingen kod har kopierats, inga hela designer har återanvänts och ingen extern skill har installerats.
