# Kartor och positionsnamn

Aktuellt register och verifierade pooler beskrivs i [PRODUKTITERATION.md](PRODUKTITERATION.md). Registret har 51 aktiva Esplay-poster, nio i matchmakingpoolen. Sex kartor har tillgänglig huvudbild, Nuke har endast övre bild och 44 kartor har ännu ingen verifierad radarbild i projektet. Kalibrering finns för tio kartor, men en transform ersätter inte en saknad bild.

## Licensierade illustrationer

Mirage, Dust II, Inferno, Ancient, Anubis, Nuke och Cache använder oförändrade SVG-filer från **setpos.gg / setposgg**, [cs2-minimaps](https://github.com/setposgg/cs2-minimaps), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution och länk finns i kartans expanderbara källinformation. Illustrationerna kan släpa efter speluppdateringar.

Mirages referenspunkter är bearbetade från **CSbePRO**, [Mirage map data](https://csbepro.com/counter-strike-2/mirage/), CC BY 4.0. Urval, namnförkortningar, radier och konservativa interiörpolygoner är Scouts bearbetningar. Det är inte Valves exakta platsvolymer. Andra kartor får inga påhittade namn.

## Koordinater och våningsplan

`radar_x = (world_x - posX) / scale`, `radar_y = (posY - world_y) / scale`. Hela bilden används utan rundberoende skalning. Redan normaliserade radarpositioner multipliceras med radarSize.

Nukes gräns är -495 Z, Vertigos 11700 Z och Trains -50 Z. Gränser och ytterligare kalibrering är kontrollerade mot översiktsmetadata från [MurkyYT/cs2-map-icons](https://github.com/MurkyYT/cs2-map-icons/tree/main/data/radar_info). Övre och nedre punktmängder hålls isär; en nedre punkt läggs inte på övre bild som ersättning. Om vald våningsbild saknas visas en tydlig bildbegränsning. Bildlicens och kalibrering är separata registerfält.

## Utökning

Varje post innehåller visningsnamn, verifierat Esplay-ID, pooler, workshop-ID där det finns, faktiskt internt namn när det är känt, bild, kalibrering, våningsplan, regioner, referenspunkter och tillgänglighetsstatus. Ny metadata kan läggas till i registret utan att ändra analysmotorn.

För poster som saknar underlag lämnas uppgiften tom. Workshopkartor kopplas inte till en standardkarta genom namnlikhet. För att låsa upp en blockerad post behövs en tillåten kartbild, rätt världskalibrering och dess faktiska kartbeteckning. För nya callouts behövs tillförlitlig geometri eller tydliga referenser med höjdvillkor.

`POST /api/analysis/rebuild` räknar om befintliga matchers observationer utan ny nedladdning. Resultat kan ändras när regioner förbättras; källpositionerna behålls.
