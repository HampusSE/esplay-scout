# Central analyzer

Optional setup for hosting shared demo analysis. Extension users do not need to run this service. The examples below use the original service names; use your own Worker, database, and member IDs for a separate deployment.

## Förutsättningar och separat start

- Linux x86-64 och Docker Compose. Börja med en EU-server med 8 GB RAM för
  marginal vid större demos; en 222 MB-demofil gav cirka 849 MiB processpeak i
  det lokala Windowsprovet. Detta är inte ett Linux-kapacitetslöfte.
- Backendens vanliga kartregister följer med. Verifierade privata kartpaket måste
  monteras i `deploy/map-packs/` för samma positionsanalys som operatörens dator.
  Utan paketen kan vissa positionsmått saknas eller en tidigare geometri ge en
  revisionskonflikt. Byt inte revision bara för att kringgå en konflikt.
- Officiella demo- och redirectvärdar måste först verifieras från en behörig
  Esplay-nedladdning. Ange bara exakta värdnamn, aldrig wildcard eller godtyckliga
  publika domäner. Browserns källreferens är inte ett kryptografiskt Esplay-bevis.
- Integritetstexten måste ange vald driftleverantör innan central analys aktiveras.

Kör följande på operatörens dator när Workers/D1 är migrerade:

```text
node cloud/create-member.mjs central-analyzer write https://esplay-scout-shared.seeberghampus.workers.dev
npx wrangler d1 execute esplay-scout --config cloud/wrangler.jsonc --remote --file data/cloud/central-analyzer.member.sql
```

Överför enbart denna särskilda skrivmedlems token privat till
`deploy/analyzer-token.txt` på servern, läsbar av containeranvändare 10001. Kopiera
aldrig operatörens övriga nycklar, SQLite-databas eller råa demos. Skydda filen med
ägarbehörighet. `analyzer.env.example` kopieras till `analyzer.env` och kompletteras
med de verifierade värdarna. Använd samma rättighetsreferens som Worker-konfigurationen.

Generera en slumpmässig AES-nyckel med 32 byte och spara dess hexvärde som
Workers-hemligheten `DEMO_LINK_KEY` genom Wranglers skyddade stdin/interaktiva
inmatning. Nyckeln ska inte stå i kommandoraden, Git eller tillägget.

I konfigurationskällan `cloud/wrangler.jsonc` sätts sedan:

```text
ANALYZER_MEMBER_ID=central-analyzer
DEMO_DOWNLOAD_HOSTS=VERIFIERADE_VARDAR_SEPARERADE_MED_KOMMA
CENTRAL_ANALYSIS_ENABLED=true
```

Granska konfigurationen och gör vanlig testad Worker-driftsättning. Starta därefter
på servern med `docker compose -f deploy/compose.yaml up -d --build`.
Körprocessen ansluter endast utgående till API:t och behöver ingen publik HTTP-port.
När dess heartbeat syns ska ett kapacitetsanrop med personlig läsåtkomst ge
`available:true`. Tillägget får inte försöka köpa/hämta en demolänk före detta.

Serverkonfigurationen begränsar till en analys samtidigt, 6 GB RAM, två CPU:er,
64 processer och högst 1 GiB tillfälligt minne för filer. Native-parsern körs i
en underprocess med 660 sekunders tidsgräns. Även timeout städar arbetsmappen.
Ett totalt containeravbrott förlorar inte D1-kön men kan kräva en ny behörig länk;
gamla signerade länkar försöks inte automatiskt igen.

## Personlig aktivering

```text
node cloud/create-invite.mjs VANNENS_UNIKA_INBJUDNINGS_ID
npx wrangler d1 execute esplay-scout --config cloud/wrangler.jsonc --remote --file data/cloud/VANNENS_UNIKA_INBJUDNINGS_ID.member.sql
```

Skicka koden från motsvarande privata `.invite.txt` till den personen. Koden gäller
i sju dagar och skapar endast läsåtkomst. Personen klistrar in den i tilläggets
**Profil och delning → Aktivera Scout**. Befintliga läsfiler fungerar fortfarande.
Nyckeln kan återkallas med samma medlemsadministration som tidigare. Medlems-ID
efter aktivering finns i `access_invites.used_by` (slå upp med kodens hash).

En användare kan beställa serveranalys med sin läsmedlem efter separat aktivt
samtycke; användaren får aldrig analystjänstens skrivrätt. Samtycket gäller nya
beställningar och stoppar inte ett redan mottaget jobb. En dags rullande gräns är
tio reservationer per medlem och hundra totalt. Även misslyckade försök räknas.
