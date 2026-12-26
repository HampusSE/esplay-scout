# Integritet i Scout för Esplay

Gäller från version 1.0. Scout fungerar utan ett Scout-konto. Hampus Seeberg ansvarar för Scout. Kontakta [seeberghampus@gmail.com](mailto:seeberghampus@gmail.com) vid frågor, rättelse, invändning eller begäran om radering.

## I matchlobbyn

Scout läser matchens ID, lag, spelarnamn, Esplay-ID och kartval på esplay.com. För att hitta ditt lag frågar Scout Esplay vilket konto du är inloggad på. Bara konto-ID används från det svaret. Scout samlar inte in allmän webbhistorik.

Scout kan hämta offentliga profiler och upp till tio senaste matchresultat per spelare från Esplay. Historiken används för att jämföra kartor och identifiera tidigare möten i den aktuella lobbyn. Kopplingar mellan Esplay-ID och SteamID64 sparas lokalt för upp till 200 spelare och återanvänds i högst ett dygn. Scout använder inte webbläsarens synkronisering.

## Dina demos

När du väljer **Hämta demos** letar Scout efter den senaste tillgängliga matchen på kartan för varje spelare. I webbläsarläget väljer du vilka matcher du vill hämta. Esplay kontrollerar inloggning, behörighet och nedladdningskvot. När du bekräftar kan webbläsaren be om åtkomst till s3.eu-central-1.wasabisys.com. Scout använder den för att hämta den valda demofilen med en tillfällig länk. Filservern får nätverksuppgifter som din IP-adress. Esplays inloggningskakor stannar hos Esplay. Du kan återkalla åtkomsten i webbläsarens tilläggsinställningar eller välja egna filer utan den.

I **Demobibliotek** analyserar Scout filen i webbläsarens minne. Scout laddar inte upp dina lokala filer. Resultaten sparas i din webbläsarprofil för upp till 60 matcher. De innehåller filens kontrollsumma, karta, tidpunkt, spelarnamn, SteamID64, antal rundor, områden, öppningsdueller och tidig skada samt match-ID och speldatum när de är kända. Råfilen och nedladdningslänken sparas inte i biblioteket. Öppna listan över sparade matcher och välj **Ta bort** för att radera en rapport. Dina egna originalfiler lämnas kvar.

## Anteckningar och inställningar

Anteckningar sparas med namn, Esplay-ID och tidpunkt tills du raderar dem under **Mina anteckningar**. De skickas inte till Esplay eller Scouts server. **Kopiera** lägger den valda sammanfattningen på urklippet utan privata anteckningar. Inställningar, eventuellt eget SteamID64 och tidigare anslutningsuppgifter sparas i tillägget. Om du avinstallerar Scout försvinner tilläggets lokala data.

## Valfria anslutningar

Scout kan fråga en lokal analystjänst på 127.0.0.1:8000 efter matchdata. Om du kör den kan den ta emot spelarnas ID, kartval, sida och tillfälliga demolänkar för analys på datorn. Du hanterar själv tjänstens databas, kö och säkerhetskopior.

Tidigare pilotanvändare med en personlig anslutning kan fortfarande läsa delade rapporter. Den tjänsten tar emot spelarnas ID, vald karta och sida samt personlig åtkomsttoken över HTTPS. Delning av analysdata och beställning av central demoanalys kräver separata aktiva val. Vid central analys hanteras en behörig demolänk i en krypterad kö med högst 90 sekunders hämtningstid. Google Cloud i Belgien behandlar arbetskopian tillfälligt. Cloudflare tillhandahåller API, nätverksskydd och databas. Endast behöriga pilotmedlemmar kan läsa de delade rapporterna. De rensas dagligen efter 90 dagar. Återkallad delning stoppar nya bidrag. Kontakta oss för att radera äldre bidrag. Se [villkoren för den tidigare piloten](https://esplay-scout-shared.seeberghampus.workers.dev/privacy) för detaljer om den tjänsten.

Uppgifterna används för matchanalys och drift. Scout säljer inga uppgifter och använder dem inte för annonser. Ange berört SteamID64 vid frågor om delade rapporter. Skicka aldrig lösenord eller engångskoder. Du kan också kontakta Integritetsskyddsmyndigheten.
