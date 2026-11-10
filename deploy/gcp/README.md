# Google Cloud-pilot, uppdaterad 2026-11-10

Google Cloud Free Trial är aktiverat av operatören. Konsolen visade 2 979,29 kr
provkredit och slutdatum 8 februari 2027. Ingen uppgradering till betalkonto har
gjorts. Budgetvarningar är inte kostnadstak.

## Aktuella resurser

- Projekt: `project-98cb8ae3-5db1-435c-b43`, namn `Scout for Esplay`.
- VM: `scout-analyzer`, zon `europe-west1-b` (Belgien), Debian 12,
  `e2-standard-2`, 2 vCPU/8 GiB, 20 GB standarddisk.
- Separat VPC. Enbart SSH via IAP:s adressintervall; inga publika webbportar.
  Ingen service account är ansluten till VM:n.
- Automatisk stoppgräns: `2027-02-06T00:00:00Z`, före provets slut.
- Budget: 2 000 SEK för perioden 9 november–7 februari, endast detta projekt,
  före kreditavdrag, med varningar vid 50/80/100 procent.
- VM:n är startad efter användarens önskemål. Analyscontainern `scout-analyzer-1` kör kontinuerligt med
  `restart: unless-stopped`. Befintlig lokal demohämtning har inte stängts av.

Konsolens uppskattning var cirka 55 USD/månad för motsvarande VM med standardval
av disk. Faktisk disk, publik IPv4 och trafik tillkommer/avviker. Detta är en
provkreditsfinansierad pilot, inte en permanent gratis VM. Kontrollera återstående
kredit i konsolen. Stoppad VM kan fortfarande förbruka diskrelaterad kredit.

## Installation och verifiering

`bootstrap.sh` installerar Docker via Dockers signerade repository för Debian.
Inga hemligheter finns i startup-metadata. `scripts/package-analyzer.py` skapar
ett källpaket utan databas, privata kartpaket eller nycklar. Version 0.7.0 byggdes
på Linux med låst Python-basimage och testades med samma privata kartgeometri som
lokalt. Mirage-provet gav 1 194 observationer, sju mätkategorier och identisk
SHA-256 över hela analyspaketet på Windows och Linux. Serverprovet tog 18,17 s
och cirka 1 008 MiB processpeak. Detta var en redan behörigt hämtad fil, inte en
ny hämtning från Esplay. Serverns tillfälliga demokopior raderades efter testet.

`python -m backend.central_worker --probe` verifierade den separata servermedlemmen
mot produktionens Cloudflare-API utan att hämta eller reservera demos.
Workers/D1-migreringar och AES-hemlighet är installerade. Vanliga medlemmar har
fortsatt endast läsrätt och får aldrig serverns nyckel.

Privata driftfiler finns under `/opt/scout/secure`; Compose-installationen ligger
i `/opt/scout/releases/0.7.0`. Tokenfilen ägs av containeranvändare 10001 och har
läge 0400. Miljöfilen har läge 0600. Privata kartpaket monteras skrivskyddat.
Operatörens SDK-konfiguration, SSH-nycklar och säkerhetskopior hålls utanför Git.

## Aktivering och framtida ändringar

1. Verifiera exakta demo- och redirectvärdar från en vanlig behörig Esplay-länk.
   En användares slut på kvot får inte användas som global avstängningssignal.
   Begär inte någon extra nedladdning förrän den användarens åtkomst tillåter det.
2. Sätt samma exakta värdar i `SCOUT_DEMO_HOSTS` på servern och
   `DEMO_DOWNLOAD_HOSTS` i Workers-konfigurationen. Använd inga wildcard.
3. Starta Compose, aktivera `CENTRAL_ANALYSIS_ENABLED`, verifiera heartbeat och
   ett riktigt behörigt hämtnings-/publiceringsflöde. Kontrollera att en annan
   medlem får resultatet utan lokal tjänst och att scouting visas före matchstart.
4. Granska butikens datadeklaration före aktivering. Operatören begärde att
   0.7.0 skickas tidigare som begränsad pilot med central hämtning avstängd;
   Google tog emot versionen för granskning den 9 november.

`CENTRAL_ANALYSIS_ENABLED=true` är driftsatt sedan 10 november. Esplays verifierade
filvärd är `s3.eu-central-1.wasabisys.com`, och hämtaren hanterar dess Zstandard-
komprimerade `.dem`-objekt. Docker-imagen `scout-analyzer:zstd` är testad och
installerad som `scout-analyzer:latest` för Compose-projektet `scout`.
Esplays personliga kvoter ändrar aldrig flaggan. Kvotfel ska släppa den aktuella
reservationen, visa ett personligt besked och behålla sparad scouting. Inga
Esplay-kakor eller lösenord skickas till servern. Råa demos sparas inte i D1.

## Operatörskommandon

Använd den privata SDK-konfigurationen med `CLOUDSDK_CONFIG`. Inloggning och
SSH går via vanliga Google SDK/IAP-flöden. Varken token eller SDK-konfiguration
ska skickas till tilläggsanvändare.

```text
gcloud compute instances describe scout-analyzer --project=project-98cb8ae3-5db1-435c-b43 --zone=europe-west1-b
gcloud compute ssh scout-analyzer --project=project-98cb8ae3-5db1-435c-b43 --zone=europe-west1-b --tunnel-through-iap
```

Frivillig paus för att spara kredit: `gcloud compute instances stop` med samma
projekt och zon. Återstart sker med `instances start`. Radera inte disk eller
privat konfiguration vid en paus. Provets slut kräver ett nytt driftbeslut;
automatisk stoppgräns är ingen garanti mot alla andra resurskostnader.

Återstart av installerad analyscontainer (root på VM:n):

```text
docker compose --project-name scout --project-directory /opt/scout/releases/0.7.0/deploy -f /opt/scout/releases/0.7.0/deploy/compose.yaml up -d --no-build
```

Compose-projektkatalogen måste vara `deploy` så att miljöfil, tokenfil och privata
kartpaket hittas. Byggkontexten är dess överordnade källkatalog. Ingen publik
HTTP-port behövs. Se `docs/CENTRAL-ANALYS.md` för verifiering och samtycke.
