# Drift och gemensam databas

Prisuppgifter granskade 6 november 2026. Gratisnivåer är begränsade resurser, inte en garanti för obegränsad kostnadsfri drift.

## Rekommenderad första pilot

Behåll demotolkningen lokalt och använd Cloudflare Workers + D1 för godkända kompakta observationer. Då behövs ingen kontinuerligt körande Python-server i molnet och inga stora demofiler laddas upp. Implementation finns i `cloud/`, klient i `backend/shared_sync.py`. Detta är ett val för den implementerade prototypen, inte ett redan öppnat eller publicerat konto.

| Alternativ | Verifierad gratisnivå | Bedömning för Scout |
|---|---|---|
| Chrome storage | Local cirka 10 MB per installation; Sync cirka 100 KB totalt och 8 KB per post, mellan samma användares webbläsare | Inställningar och liten cache. Ingen gemensam scoutingdatabas mellan olika personer och ingen API-hosting. [Chrome-dokumentation](https://developer.chrome.com/docs/extensions/reference/api/storage?hl=en). |
| Cloudflare Workers + D1 | Workers 100 000 anrop/dag, 10 ms CPU/anrop. D1 5 miljoner lästa rader och 100 000 skrivna rader/dag, 500 MB per gratisdatabas, 5 GB sammanlagt per konto | Bra liten pilot när parsern körs lokalt. För låg CPU-gräns för demoparsning. [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1-priser](https://developers.cloudflare.com/d1/platform/pricing/), [D1-gränser](https://developers.cloudflare.com/d1/platform/limits/). |
| Supabase | 500 MB Postgres, 1 GB fillagring, 50 000 aktiva användare/månad och 5 GB utgående trafik; gratisprojekt kan pausas efter en veckas inaktivitet | Smidigare färdig inloggning, databas och behörigheter vid publik lansering. Pro från 25 USD/månad. [Officiell prislista](https://supabase.com/pricing). |
| Neon | 1 GB databas/projekt och 100 CU-timmar/månad/projekt; även Auth och Functions med separata begränsningar | Bra Postgres-alternativ. Kräver anpassad API-/datamodell för denna D1-prototyp. [Officiell prislista](https://neon.com/pricing). |
| Cloudflare R2, vid större datamängd | Objektlagring med egen gratisnivå och inga avgifter för utgående trafik enligt prislistan | Möjlig nästa plats för komprimerade, tillåtna analysarkiv. Inte aktiverat i denna version. [Officiell prislista](https://developers.cloudflare.com/r2/pricing/). |

Workers betald grundplan börjar enligt prislistan på 5 USD/månad och D1:s maximala databasstorlek ökar till 10 GB. Skala inte genom att räkna kontoövergripande gratislagring som en enda 5 GB-gratisdatabas; varje gratisdatabas har 500 MB-gränsen.

De 13 lokala testmatchernas tänkta delningspaket var ungefär 69–187 KiB, median 142 KiB, utan faktisk uppladdning. Som grov beräkning upptar 1 000 liknande matcher cirka 139 MiB före index, identiteter och databasöverbyggnad. En 500 MB-databas räcker därför till en liten pilot, inte till en obegränsad publik community. Kostnadsuppföljning ska göras på verklig D1-lagring, lästa rader och API-belastning. CPU-gränsen behöver mätas på Cloudflare; lokala Node-tester bevisar inte en viss faktura eller svarstid där.

## Vad som sparas och vad som går förlorat

Lokalt sparas redan normaliserade positioner kring 2 Hz och relevanta händelser. Därifrån kan flera framtida analyser räknas om utan en ny nedladdning. Köns arbetskopior tas bort efter lyckad import, men användarens ursprungliga nedladdningar raderas inte.

Centralt sparar prototypen enbart utvalda positionsprov och härledda observationer, med analys- och geometriversion. Det håller lagringen liten men bevarar **inte** all information som behövs för helt nya analyser. Re-peek och siktanalys kan kräva originaldemo eller tätare data än 2 Hz. Det finns ingen förlustfri lösning där alla källuppgifter raderas och godtyckliga framtida analyser ändå blir möjliga.

Vid ökat behov kan tillåtna, komprimerade normaliserade tidsserier läggas i versionsmärkta R2-objekt, med tidsbegränsad retention och storleksbudget. Detta är ett framtida tillägg, inte en dold rådemouppladdning i dagens kod. Nuvarande centrala retention är högst 90 dagar. Alla uppgifter måste även omfattas av verklig källrätt och en informations-/raderingsrutin.

## Aktivering: det som fortfarande behövs

1. Ett Cloudflare-konto som ägaren kontrollerar och ett beslut att använda denna pilotlösning. Kontot ska inte skapas eller betalsätt aktiveras automatiskt.
2. Skapa D1-databas, välj lämplig dataplacering och för in dess ID i `cloud/wrangler.jsonc`.
3. Kör migrationen och publicera Worker med ägarens inloggning. Använd Workers/D1:s gratisplan tills faktisk belastning motiverar annat.
4. Skapa en separat medlemstoken per installation med `node cloud/create-member.mjs MEDLEMS_ID read` (eller `write` för godkända bidragsgivare) och kör den genererade SQL-filen mot D1. Endast dess SHA-256 lagras i `members`; standard är läsbehörighet. Skrivbehörighet ges bara till godkända bidragsgivare. Dela inte en administratörsnyckel i tillägget.
5. Dokumentera faktiska rättigheter för de specifika datakällorna. Först därefter får operatören sätta `SHARING_ALLOWED=true` och en verklig `APPROVAL_REFERENCE`. Exempelvärden i konfigurationen är inte tillstånd.
6. Ange lokalt `SCOUT_SYNC_URL` (HTTPS), `SCOUT_SYNC_TOKEN` och, för godkända bidrag, `SCOUT_SYNC_RIGHTS_REFERENCE`. Nycklar hör hemma i lokal miljö eller skyddad konfiguration, aldrig i Git eller chatt.
7. Varje användare väljer själv delningssamtycke i installationsguiden. Enbart installation eller import innebär inget samtycke. Även med samtycke krävs serverns källgodkännande och medlemmens skrivrätt.

Exempel på deploykommandon när ägaren är inloggad och har valt konto:

```text
npx wrangler d1 create esplay-scout
# För in databasens verkliga ID i wrangler.jsonc.
npx wrangler d1 migrations apply esplay-scout --config cloud/wrangler.jsonc --remote
npx wrangler deploy --config cloud/wrangler.jsonc
```

Prototypen använder samma lokala Python-tjänst för parser och som klient till den delade tjänsten. Enbart Chrome Web Store-installation installerar inte Python-tjänsten. En framtida publik distribution behöver en paketerad lokal hjälptjänst eller separat parserlösning, och ett konto-/medlemsflöde som ersätter pilotens manuellt utfärdade nycklar.

## Drift och rättigheter

- Autentisering ligger före alla delade läs-/skrivvägar utom den opersonliga hälsokontrollen. Användare får inte ändra någon annans identitetskoppling.
- Den centrala databasen har inga råa demos eller röster. Samtycke och källrättigheter är separata krav.
- D1:s schemalagda rensning tar bort gamla matcher och föräldralösa identiteter. Operatören hanterar begäran om rättelse/radering med riktade databasåtgärder och återkallade medlemstoken.
- Tillbakadraget lokalt samtycke stoppar nya uppladdningar. Det återkallar inte automatiskt redan tidigare delade data; användaren informeras om detta i guiden.
- Aktuella testresultat visar lokal funktion och två simulerade installationer. Ingen riktig central driftsättning eller utvärdering med användarens vän har genomförts.

Publik självanmälan och automatisk skrivrätt är avsiktligt inte aktiverade. En klient kan manipulera sina bidrag; pilotens operatör ska bara godkänna betrodda bidragsgivare. En öppen lansering behöver konto-/missbruksskydd, validering och moderering utöver denna pilot.
