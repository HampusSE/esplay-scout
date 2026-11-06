# Behörig lokal import

## Verifierat och overifierat

Demoimport har testats mot en verklig offentlig CS2-demo. Esplays kompakta v1-format är endast rekonstruerat från den offentliga klientens decoder och testat med syntetiska poster. Ett autentiskt Esplay-payload saknas fortfarande. Webbläsaranslutningen kunde inte återanslutas under implementeringen. Ingen replaytoken eller sessionsinformation har extraherats.

Den tidigare synliga replayen för `HpRFnHfVjCBQ` visade Vertigo, förstahandsrundan, skade- och dödshändelser. Nästa runda öppnade Premium-prompten. Ingen ytterligare runda användes.

## Esplays laddningsflöde

Den offentliga klienten anropar en replay-extraktion, kontrollerar status och laddar därefter ett kompakt JSON-dokument. Klienten använder en tillfällig replaytoken och kan få `data_url` och `round_limit`. Dessa är inte en rättighetskontroll för vår app. Scout gör inga sådana anrop och försöker inte hämta fler rundor.

Den undersökta decodern stöder radarrelativa X/Y, Z, vinkel, tidsstämplar i millisekunder, spelardeltan, hälsovärden, skott, granater, skada, kills och bombhändelser. Positionernas verkliga provfrekvens och kartorientering har ännu inte verifierats mot ett payload. Höjdgränser används för kartvåningar. Numeriska Steam64-värden kan redan vara avrundade av JavaScript och används därför inte för matchöverskridande identitet.

`decode_esplay(raw, source_id, authorized_rounds)` är en experimentell lokal funktion. Den kräver explicit lista över behöriga rundnummer och behandlar inga andra rundor. Den är inte exponerad som automatisk nätimport. Den bevarar ännu inte alla avancerade eventfält; ingen avancerad analys bygger på den.

## Normaliserat JSON

API: `POST /api/import/json` med `Content-Type: application/json`. Överflödiga fält avvisas. Skicka aldrig HAR-filer eller objekt med auth-data.

Nedan är ett **syntetiskt formatprov**, inte en verklig spelares statistik:

```json
{
  "version": 1,
  "source": "synthetic",
  "source_id": "syntetiskt-formatprov",
  "map": "de_test",
  "coordinate_space": "radar",
  "completeness": "partial",
  "players": [{"id": "testspelare", "name": "Syntetiskt prov"}],
  "rounds": [{
    "number": 1, "start": 0, "freeze_end": 1000, "end": 40000,
    "positions": [{"player_id": "testspelare", "t": 11000, "x": 0.2, "y": 0.4, "side": "ct", "alive": true}],
    "events": []
  }]
}
```

Matchdatum är valfritt ISO 8601-fält `played_at`. Steam-ID:n ska skickas som strängar. Om stabil identitet saknas ska ID:t vara matchspecifikt, exempelvis `esplay:matchnyckel:spelarnummer`. Gissa aldrig att två likadana namn är samma person.

## För att verifiera Esplay-adaptern

Behövs: ett legitimt exporterat prov med endast den behöriga första rundan, utan URL-token, cookies eller autentiseringshuvuden. Ett alternativ är att importera samma matchs legitimt nedladdade demo. Jämför minst tre positioner, ett event och frysslut i den synliga replayen. Behåll privata prov utanför Git.
