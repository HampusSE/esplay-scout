# Rättning 0.5.2 — 8 november 2026

Butiksversion 0.5.1 öppnade dashboarden på localhost även när ingen lokal analystjänst fanns. Kartregistret hämtades dessutom genom samma anslutning; ett anslutningsfel kunde stoppa hela lobbyrenderingen innan någon förklaring visades.

0.5.2 öppnar en bundlad dashboard i tillägget. Den kan visa en paginerad spelarlista och kart-/sidspecifika profiler från den gemensamma molntjänsten utan Python. Demoimport är tydligt markerad som en separat lokal funktion och öppnas först efter en kontroll av den lokala tjänsten.

Kartmetadata ingår i paketet. Saknad anslutning visas under spelarnamnen med en väg till dashboarden. När personlig molnåtkomst läggs till eller ändras förnyas både scoutingcache och lobbyvisning utan sidomladdning. Anslutningsfiler kontrolleras mot molnet innan de sparas; återkallad åtkomst får inte skriva över en fungerande anslutning.

Den nya spelarlistan kräver samma medlemsåtkomst som övrig scouting, är begränsad till 50 spelare per sida och följer 90-dagarsretentionen. Inga gemensamma nycklar finns i paketet och ingen anonym läsåtkomst har införts.

## Verifiering

- Strikt TypeScript och produktionsbygge passerar.
- 17 moln-API-tester passerar, inklusive åtkomstskydd och retention för spelarlistan.
- Ren webbläsarsvit: 21 passerar, ett test kräver ett privat demoprov och hoppas över.
- Nyinstallation utan lokal tjänst: synlig anslutningsuppmaning i lobbyn, följd av statistik utan omladdning efter anslutning.
- Riktigt Brave-tillägg och driftsatt Cloudflare, med lokal tjänst avstängd: import av personlig anslutning i dashboarden, spelarlista, profil med sex matcher och sju mått samt inline-statistik i en syntetisk Esplay-lobby. Detta ersätter inte ett test i en riktig pågående förmatchlobby.

## Drift

Cloudflare-version `beaf9c85-abb2-4779-b2d0-2ad67be30dfb` är driftsatt. Paketet har 17 uttryckligt tillåtna filer. Version 0.5.2 är inskickad till samma Web Store-post som tidigare, med automatisk publicering efter granskning. Version 0.5.1 ligger kvar som publicerad tills Google godkänner uppdateringen.

En personlig läsanslutning krävs fortfarande. För befintliga 0.5.1-installationer kan den importeras under Profil och delning → Anslut till piloten; ladda sedan om Esplay. I 0.5.2 kan den även importeras direkt i dashboarden och befintliga lobbyflikar uppdateras automatiskt.
