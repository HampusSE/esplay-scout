# 0.6.1 — automatiska Steam-kopplingar i lobbyn

8 november 2026. Rättar att spelare visades med ”Steam-koppling saknas” trots att deras demostatistik redan fanns under SteamID64.

Tidigare söktes lobbystatistiken med Esplay-ID och krävde en redan sparad databaskoppling. Klientens identitetsuppslag kördes dessutom bara när användaren hade fyllt i sin egen identitet och läste endast befintliga kopplingar. Det direkta profiluppslaget användes av demoknappen, vilket gjorde att visningen inte automatiskt hittade nya spelare.

Nu verifieras alla lobbyspelares kopplingar automatiskt med Esplays ordinarie `profile/get?id=…&steam=1&game_id=1`. Svarets numeriska profil-ID måste stämma med det begärda Esplay-ID:t. Steam account ID32 omvandlas till SteamID64 med BigInt. Namnet används inte för identifiering. Ogiltiga, osäkra eller motsägande svar ger ingen koppling.

Tillgänglig scouting visas under uppslaget. När en koppling verifierats söks scouting direkt med SteamID64 och spelarraderna uppdateras utan sidomladdning. Den gemensamma databasens Esplay-koppling är därmed inget krav för läsning av redan analyserade matcher. Detta ändrar inte databasens skrivbehörigheter och kräver ingen lokal analystjänst, demohämtning eller manuell koppling. Finns ingen analyserad match visas att scoutingdata saknas; en verifierad identitet skapar inte matchdata.

Endast stabila ID:n och verifieringstid sparas i tilläggets lokala cache: högst 200 kopplingar, giltighet högst 24 timmar. Inga profilkroppar, namn, kakor eller sessionsuppgifter sparas där. Profiluppslag körs med högst två samtidiga begäranden. Misslyckade uppslag begränsas till högst ett nytt försök per minut och profil; 401/403/429 stoppar resterande begäranden och Retry-After respekteras. Navigation avbryter pågående uppslag. Inga nya Chrome-behörigheter har lagts till.

## Kontroll

- Esplays riktiga profilsvar kontrollerades för samtliga tio spelare i användarens match `HqNMKdNpvGHh`: tio giltiga och unika SteamID64.
- Riktiga scoutinguppslag med dessa SteamID64 gav två flermatchsrapporter och åtta en-matchsrapporter på Mirage. Ingen av dessa tio läsningar krävde en Esplay-koppling i databasen eller en ny demo.
- Webbläsartester omfattar automatisk koppling av båda lagen, namnbyte, direkt SteamID64-läsning, varm cache utan profilhämtning eller upprepade lagringsskrivningar, 429 och Retry-After samt avvisning av fel profil-ID och ogiltiga Steam-ID:n. Tidigare kontroller av lagidentifiering och demohämtning ingår också.
- Brave kunde inte kontrolleras eller laddas om via datorverktyget eftersom verktyget inte kunde verifiera dess aktuella adress. Ingen annan teknik användes för att styra Brave.

För en befintlig uppackad installation: öppna `brave://extensions`, ladda om **Scout för Esplay** och ladda sedan om Esplay-fliken. Därefter sker uppslagen automatiskt i varje lobby. Web Store-installationer behöver motsvarande publicerade uppdatering; 0.6.1-paketet byggs separat från den pågående granskningen av 0.5.2.

31 webbläsartester passerade i ren miljö; ett separat privat demotest hoppades över. 19 molntester, strikt TypeScript-kontroll och produktionsbygge passerade.

Paket: `release/esplay-scout-0.6.1.zip`, 17 tillåtna filer, 42 241 byte. SHA-256: `c2c9b11c91c0c84b329a1746b551b75e01373a40093cc4480b0e1d4f6a4ee078`.
