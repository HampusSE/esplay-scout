# Demo imports

In the extension, open **Demobibliotek → Välj demos**. Choose up to ten CS2 recordings. Scout supports raw, Zstandard and gzip files up to 384 MB uncompressed. The browser library keeps results from up to 60 matches. You can also use **Hämta demos** in an Esplay lobby after the map is selected. Review the selected matches before confirming. Esplay controls access and quotas.

## Optional Python analyzer

Start the local backend and open http://127.0.0.1:8000 to import a CS2 `.dem` file. Set `SCOUT_DEMO_INBOX` to watch a folder for new demos. Original files stay in place; the queue removes its own working copies after processing.

## JSON fixtures

`POST /api/import/json` accepts normalized match data. This example is synthetic:

```json
{
  "version": 1,
  "source": "synthetic",
  "source_id": "example-match",
  "map": "de_test",
  "coordinate_space": "radar",
  "completeness": "partial",
  "players": [{"id": "example-player", "name": "Example"}],
  "rounds": [{
    "number": 1, "start": 0, "freeze_end": 1000, "end": 40000,
    "positions": [{"player_id": "example-player", "t": 11000, "x": 0.2, "y": 0.4, "side": "ct", "alive": true}],
    "events": []
  }]
}
```

`played_at` is an optional ISO 8601 date. Send SteamID64 values as strings to avoid rounding. Players without a stable identity need match-specific IDs; matching display names aren't enough.

The local `decode_esplay` adapter is experimental and accepts an explicit list of permitted round numbers. It has synthetic tests but has not been validated against an authentic compact replay export. It does not automatically fetch replay data.

Use demos you are allowed to access. Keep raw demos, account information, and authentication headers out of Git.
