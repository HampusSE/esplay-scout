# 0.7.0 — förenklad aktivering och förberedelse för central analys

9 november 2026. Operatören begärde uttryckligen att denna version skickas till
granskning innan den nya centrala hämtningen aktiveras. Den tidigare rekommendationen
att invänta fullständigt servertest ersätts för denna begränsade pilot: driftflaggan
för central hämtning förblir avstängd och begränsningen anges i butikstexten.

Personlig inbjudningskod kan nu aktivera läsåtkomst. Befintliga läsfiler fungerar
fortfarande. Dashboarden och molnscouting kräver ingen lokal analystjänst; nya demos
kräver tills vidare den lokala tjänsten. Esplays individuella kvoter respekteras.
Ett kontos kvotfel släpper reservationen och stoppar inte andra användare.

## Verifiering

- Strikt TypeScript-kontroll och produktionsbygge passerade.
- 137 portabla Python-tester passerade; 11 privata resurstester hoppades över i
  senaste körningen. Tidigare full körning före probe-tillägget: 147 passerade.
- 30 molntester och 9 riktade lobby-/demotester passerade, inklusive två separata
  browserkontexter där det ena kontot får kvotfel och det andra kan hämta.
- Native-analys på Google Linux och Windows gav identiska normaliserade analyspaket.
  Detta var en redan hämtad behörig demo; serverhämtning från Esplay är inte verifierad.
- Ett riktigt lobbytest före matchstart med den centrala transporten återstår.

## Paket

`release/esplay-scout-0.7.0.zip`, 17 uttryckligen tillåtna filer, 44 926 byte.
SHA-256: `5cd33b742338ee4af2cfe9f618572113bc3ce44b61bbc451c14adfce361a41a6`.
Inga nya manifestbehörigheter jämfört med 0.6.1. Inga privata token, databaser eller
råa demos ingår. Butikstexten finns i `store-description-0.7.0.txt`.
Titel, ikon och den enda befintliga galleribilden behålls.

## Inskickning

Google bekräftade mottagandet 9 november 2026: **Your extension was submitted for
review**, **Item submitted**, **Pending review**. Automatisk publicering efter
godkännande var markerad. Version 0.6.1 ligger kvar publicerad under granskningen.
Inskickat innebär inte att den nya versionen redan är godkänd eller tillgänglig.
