# Drift av den centrala analystjänsten

Detta installeras en gång av tjänstens operatör. Tilläggsanvändare ska inte
installera Docker, Python eller Node. En Google Cloud-pilot är nu upprättad; se
[aktuell driftstatus och provkredit](gcp/README.md).

Central analys är aktiverad sedan 10 november 2026. Esplays filvärd har verifierats,
Zstandard-formatet stöds och verklig central köanalys med delad återanvändning har
testats. Instruktionerna nedan gäller installation eller framtida återställning.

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

## Verifiera före utrullning

1. Ren Linux-build och native-import, därefter samma godkända demo som lokalt.
2. Två olika läsmedlemmar begär samma match och bara en får en nedladdningslease.
3. Bekräfta att analysen publiceras och syns i den andra användarens lobby med
   localhost avstängt. Testa dessutom en faktisk lobby före matchstart.
4. Stäng av arbetaren: nya beställningar ska stoppas, sparade profiler ska finnas.
5. Kontrollera att råfiler och krypterade länkar rensas, att inga hemligheter finns
   i loggar, och att kvoter/omstart beter sig som de automatiska testerna.
6. Granska butikens datadeklaration och publicera först därefter 0.7.0. Paketet
   får inte beskrivas som fullt fungerande central analys före dessa kontroller.

## Kostnadsbedömning, 2026-11-09

| Alternativ | Kontrollerad information | Bedömning för denna implementation |
| --- | --- | --- |
| OVHcloud VPS-2 | Publika globala sidan visar 4 vCores, 8 GB RAM och från 8,50 USD/månad. Slutpris, moms, avtalsperiod och EU-lager kontrolleras i svensk beställning. | Kandidat till billig pilotdrift med förutsägbar månadsavgift. |
| Hetzner Cloud | EU-drift och Linux/Docker stöds; planpriser var inte läsbara i den aktuella publika kalkylatorn. | Jämför en x86-server med 8 GB i beställningen, utan att anta ett gammalt pris. |
| Scaleway DEV1-L | 4 vCPU, 8 GB, cirka 31,27 EUR/månad före skatt för själva instansen. | Dyrare än OVH:s annonserade frånpris; disk och IP behöver jämföras separat. |
| Cloudflare Containers | Workers Paid från 5 USD/månad plus användning över inkluderade nivåer. | Den nu byggda pollande arbetaren passar en VPS. För att få lönsam avstängning mellan jobb behövs en separat väckningsadapter; 5 USD är inte ett löfte om totalpriset. |

Primärkällor: [OVHcloud](https://www.ovhcloud.com/en/vps/),
[Hetzner](https://www.hetzner.com/cloud/),
[Scaleway](https://www.scaleway.com/en/pricing/virtual-instances/),
[Cloudflare Containers](https://developers.cloudflare.com/containers/platform/pricing/).

Tidigare kostnadsförslag (ersatt av Google Cloud-provet): behåll Workers/D1 och använd **en EU-VPS med
8 GB**. Sätt en preliminär serverbudget på ungefär 100–150 kr/månad, som en
uppskattning tills moms, valutakurs och slutpris är kontrollerade. Användaren valde därefter Google Cloud Free Trial. Ingen uppgradering till
betalkonto har gjorts; se pilotguiden ovan.
