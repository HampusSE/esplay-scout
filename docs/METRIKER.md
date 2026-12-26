# Mätdefinitioner

## Position efter frysslut

För varje spelare, runda och mättid 10/20/30 sekunder väljs det närmaste levande positionsprovet inom ±1 sekund från `freeze_end + mättid`. Ingen extrapolering görs. Spelare utan ett sådant prov ingår inte i nämnaren. Sida tas från positionsprovet, inte en matchövergripande lagetikett.

För demoimport krävs parser v2: frysslut är den första observerade livepositionstiden efter en faktisk freeze-period inom rundgruppen. Ett avslutssegment från föregående runda används inte. Äldre demoimporters tidsmått visas först efter omimport med v2. Grupper utan observerad freeze-till-live-övergång hoppas över.

Positioner identifieras i ordningen manuell höjdbegränsad region, begränsad närhet, mellan två tillräckligt nära områden och annars inget namn. Osäkra namn är null och räknas aldrig som påhittade regioner. Nämnaren behåller alla mätbara levande positioner, även när inget namn kan ges. Koordinater visas endast som punkter på radarn, inte som text. Se [kartdokumentationen](KARTOR.md) för karttäckning.

Täljare: antalet mätbara rundor i den vanligaste regionen/cellen. Nämnare: alla mätbara rundor för den spelaren, kartan, sidan och mättiden. Rå andel är täljare/nämnare. Matchantal avser unika källor och matchnycklar.

## Evidenskvalitet

`begränsat underlag`: färre än `SCOUT_MIN_ROUNDS` (standard 10) eller `SCOUT_MIN_MATCHES` (standard 3). Annars `måttligt underlag`. Detta är ingen statistisk sannolikhet eller garanti om framtida spel. Urvalsbias från importerade matcher och levande spelare kvarstår.

Datumintervall kommer från källans `played_at`. Saknas det visas inget falskt intervall. För helt daterade prov beräknas dessutom en viktad andel med vikt `2^(-ålder_i_dagar / SCOUT_HALF_LIFE_DAYS)`, standard 60 dagar. Råa antal ändras inte. Den viktade andelen finns i API:t; gränssnittet visar råa antal.

## Saknat stöd

Defensiv site, exakta taktiska öppningsrutter, rotationer, CT-pushar, midaggression, re-peek och eco-/gun-skillnader har ännu inte verifierade definitioner och implementeras inte som slutsatser i denna MVP. Ett re-peek kräver framtida metod för geometri, kontakt, reträtt och ny exponering; två skott räcker inte.

## Lagring och omräkning

Råa normaliserade rundor, positioner och händelser sparas. Deriverade observationer innehåller källmatch och rundnummer. Profiler materialiseras i import-, omanalys- och raderingstransaktionerna. GET-anrop läser endast och skriver aldrig profilcache. En cache med andra analysregler eller annat datum ersätts av en läsberäkning utan skrivning. Vid ändrad mätdefinition kan `POST /api/analysis/rebuild` återskapa observationerna från sparade matchdata utan ny demoimport.


## Deltagande i första duellen

Rundans första kill efter frysslut mellan verifierat motsatta CT/T-sidor väljs. Självmord och friendly fire räknas inte. Spelaren deltar om denne är skytt eller offer. Endast rundor med registrerad kill och ett levande positionsprov nära frysslut ingår. Det är ett observerat deltagande, inte ett mått på aggression, initiativ eller kontroll. Sammanfattningen kräver samma miniminivåer som andra mått.


## Fördelning per tidpunkt

Rapporten visar högst tre namngivna områden per tidpunkt. Antalet namngivna positioner räknas före den begränsningen. Även en uppmätt position utan känt områdesnamn ingår i nämnaren. Om två områden har samma högsta antal anges delad förstaplats. Andelen gäller då vart och ett av områdena. Importordningen avgör aldrig vilket område som visas som vanligast.

Positioner efter 10, 20 och 30 sekunder räknas separat. De kan komma från olika rundor. En följd av områden beräknas endast när alla tre observationerna finns i samma runda och inget område är ungefärligt.

I den lokala spelarvyn kan en tidsstämplad position öppnas i matchutforskaren. Scout matchar källa, match, runda och spelare och använder den faktiska provtiden. Delade rapporter utan lokalt matchunderlag har inga uppspelningslänkar.
