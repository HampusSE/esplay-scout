# Mätdefinitioner

## Position efter frysslut

För varje spelare, runda och mättid 10/20/30 sekunder väljs det närmaste levande positionsprovet inom ±1 sekund från `freeze_end + mättid`. Ingen extrapolering görs. Spelare utan ett sådant prov ingår inte i nämnaren. Sida tas från positionsprovet, inte en matchövergripande lagetikett.

För demoimport krävs parser v2: frysslut är den första observerade livepositionstiden efter en faktisk freeze-period inom rundgruppen. Ett avslutssegment från föregående runda används inte. Äldre demoimporters tidsmått visas först efter omimport med v2. Grupper utan observerad freeze-till-live-övergång hoppas över.

Måttet använder namngivna närområden när kartregistret har en närliggande callout-referens (för närvarande Mirage). De märks med ”Nära” och är inte exakta polygoner; se [KARTOR.md](KARTOR.md). Utanför täckningen visas ”Okänt område” med radarcell på 0,1 × 0,1 eller världscell på 256 × 256 källenheter. Kartor analyseras separat. Demots `last_place_name` sparas som källmetadata men används inte som positionsbevis.

Täljare: antalet mätbara rundor i den vanligaste regionen/cellen. Nämnare: alla mätbara rundor för den spelaren, kartan, sidan och mättiden. Rå andel är täljare/nämnare. Matchantal avser unika källor och matchnycklar.

## Evidenskvalitet

`begränsat underlag`: färre än `SCOUT_MIN_ROUNDS` (standard 10) eller `SCOUT_MIN_MATCHES` (standard 3). Annars `måttligt underlag`. Detta är ingen statistisk sannolikhet eller garanti om framtida spel. Urvalsbias från importerade matcher och levande spelare kvarstår.

Datumintervall kommer från källans `played_at`. Saknas det visas inget falskt intervall. För helt daterade prov beräknas dessutom en viktad andel med vikt `2^(-ålder_i_dagar / SCOUT_HALF_LIFE_DAYS)`, standard 60 dagar. Råa antal ändras inte. Den viktade andelen finns i API:t; gränssnittet visar råa antal.

## Saknat stöd

Defensiv site, exakta taktiska öppningsrutter, rotationer, CT-pushar, midaggression, re-peek och eco-/gun-skillnader har ännu inte verifierade definitioner och implementeras inte som slutsatser i denna MVP. Ett re-peek kräver framtida metod för geometri, kontakt, reträtt och ny exponering; två skott räcker inte.

## Lagring och omräkning

Råa normaliserade rundor, positioner och händelser sparas. Deriverade observationer innehåller källmatch och rundnummer. Profiler räknas om vid läsning och lagras som cache; import/radering ogiltigförklarar cachen. Vid ändrad mätdefinition kan `POST /api/analysis/rebuild` återskapa observationerna från sparade matchdata utan ny demoimport.
