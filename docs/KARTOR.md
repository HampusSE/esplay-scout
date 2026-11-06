# Kartor, callouts och källor

## Radarbilder

Sju lokala SVG-kartor från **setpos.gg / setposgg**, [cs2-minimaps](https://github.com/setposgg/cs2-minimaps), licens [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Mirage, Dust II, Inferno, Ancient, Anubis, Nuke och Cache. SVG-bilderna är oförändrade; Scout lägger separata positioner, spår och text ovanpå dem. Upphovsperson och källänk visas i gränssnittet. Bilderna är förenklade illustrationer, inte Valves originaltexturer, och kan släpa efter kartuppdateringar.

Kalibreringen från källans `maps.json` sparas i `backend/map-data.json`. För världspunkter används:

```text
radar_x = (world_x - posX) / scale
radar_y = (posY - world_y) / scale
```

Hela bilden och samma fasta koordinatrymd används. Ingen beskärning eller anpassning till rundans yttersta positioner görs. Radarkoordinater från normaliserade importer multipliceras i stället med bildens radarSize. Positioner utanför bilden döljs.

Nuke-källan har endast övre plan. Positioner under Z = -495 visas därför inte på övre radarn. Mirage har överlappande höjder; en närhetsmatchning kan inte skilja dem säkert.

## Namngivna närområden på Mirage

Referenspunkterna är ett bearbetat urval ur **CSbePRO**, [Mirage map data](https://csbepro.com/counter-strike-2/mirage/) och dess [JSON-fil](https://csbepro.com/wp-content/uploads/data/cs2-mirage-data.json), CC BY 4.0. Källan beskriver CS2 build 1.41.8.8. Scout använder bland annat dokumenterade spawncentrum, plantreferenser och den uttryckliga ståpunkten vid Window; inte felplacerade entity-origins för dessa punkter.

Scouts bearbetning: kortare namn, urval av referenser och egna begränsade radier. Radierna är approximativa produktval och kommer inte från Valves exakta områdesgeometri. Punkter märkta med exempelvis ”Nära Connector” betyder:

1. Punkten ligger inom den referensens begränsade radie i radarkoordinater.
2. Ingen annan täckt referens ligger närmare.
3. Om två referenser är nästan lika nära (mindre än 5 radarpx skillnad) lämnas punkten okänd.

Metoden kan inte ta hänsyn till väggar, siktlinjer eller överlappande våningar och ska inte tolkas som exakt tillhörighet till en taktisk zon. Andra kartor har i nuläget kalibrerad bild men inga callout-referenser. Scout hittar aldrig på ett namn för en punkt utan täckning: koordinatcellen visas som ”Okänt område”.

Exakta polygoner med höjdintervall och fler kartors callouts är nästa precisionssteg. Referenspunkterna och deras radier är separerade från analyskoden för att kunna uppdateras.

## Befintliga matcher

`POST /api/analysis/rebuild` räknar om observationerna från sparade positioner med det aktuella kartregistret. Ingen ny nedladdning eller demoimport behövs. Förändrade namngrupper kan ändra täljaren för det vanligaste närområdet; nämnaren är fortfarande samma antal mätbara rundor.

## Testning

Tester kontrollerar värld-till-radar, Y-riktning, Window och CT Spawn, radarkoordinater, okända kartor, avlägsna punkter och lokala bildfiler. Webbläsartester kontrollerar laddning av samtliga sju SVG-bilder, namnväxling, kartbyte och riktiga spelarpositioner på radarn. Den importerade användarmatchen har räknats om lokalt; privat matchdata ingår inte i repot.
