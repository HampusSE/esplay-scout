# Kartval och demoanalys med Scout för Esplay

[Installera Scout i Chrome eller Brave](https://chromewebstore.google.com/detail/okngemnndlpkadnfofopdlakniilfoef?hl=sv) och ladda om matchfliken på Esplay. Öppna **Översikt** vid ett lag. Under kartvalet visas de kartor som Esplay skickar till lobbyn. När en karta har valts finns både **Matchhistorik** och **Rundstart**.

## Före kartvalet

**Hämta matchhistorik** frågar Esplay efter högst tio offentliga resultat per spelare i de lag du visar. Scout använder upp till två samtidiga anrop och skickar inga inloggningskakor med dem. Vid en anropsgräns pausas hämtningen. Historiken rensas när laguppställningen ändras eller du lämnar matchen.

Om fem spelare vann samma match räknas det som en vinst. Om dagens lagkamrater spelade mot varandra i en äldre match räknas det resultatet bort för deras lag. Scout hoppar även över den aktuella matchen, resultat som saknas eller motsäger varandra och matcher med annat spelarantal när uppgiften finns. Oavgjorda matcher ingår i antalet spelade matcher.

- Välj **Kvar** för att dölja bortvalda kartor. **Jämförbara** visar de kvarvarande kartor där båda lagen har minst tre matcher var och minst halva respektive lag finns med. Filtren visas när det finns något att välja.
- Öppna **Spelarnas form** för att jämföra de senaste resultaten. Den senaste matchen står först. Klicka på ett resultat för att öppna matchen på Esplay.
- Klicka på en karta för att granska vilka spelare och resultat som ingår. Stapeln visas från tre matcher.
- **Kopiera kartor** tar med de kvarvarande kartor där båda sidor har minst tre matcher var och minst halva respektive lag finns med. Värdena gäller spelarnas tidigare resultat. De säger inget säkert om hur laget spelar tillsammans.
- **Har spelat ihop** kräver minst två matcher i samma lag. Öppna rutan för att se upp till fyra par med länkar till matcherna.
- **Du har mött** visas när Scout känner igen ditt inloggade Esplay-konto och hittar samma match med dig och en av dagens motståndare på motsatta sidor. Resultatet visas från ditt lags perspektiv.

Om Esplay lägger till lagnamnen i länken behåller Scout översikten för samma match. Saknas knapparna efter en uppdatering kan du öppna tillägget och välja **Ladda om matchfliken**. När en karta har valts går det även att öppna demolistan i översikten om rapporter saknas.

## Hämta underlag

Välj **Hämta demos** när kartan är bestämd. Om flera spelare har samma senaste demo på kartan räcker en hämtning. Granska urvalet, låt Esplay-fliken vara öppen och bekräfta antalet matcher. Esplays kvoter och behörigheter gäller. En hämtning kan räknas även om analysen avbryts.

Har du filen på datorn kan du använda **Demobibliotek → Välj demos**. Välj högst tio filer åt gången i formatet .dem, .zst eller .gz. Varje fil får vara högst 384 MB uppackad. Biblioteket rymmer 60 matcher. Öppna listan för att ta bort en match. Samma fil i komprimerad och uppackad form räknas en gång.

## När kartan är vald

Webbläsaren använder spelets senast rapporterade områdesnamn vid mätpunkten. Det är en uppskattning av positionen. En spelare måste kunna kopplas till sitt Steam-ID för att få en rapport i lobbyn. Importdatum för en egen fil räknas inte som speldatum.

Välj vilken sida du vill undersöka. **CT** gäller spelarnas försvarsrundor. Tidsvalet gäller positionen. Den första duellen räknar båda deltagarna, och tidig skada gäller alltid de första 20 sekunderna.

**Inför rundan** visar högst två observationer om olika spelare. Varje mätvärde behöver minst tre matcher, tio uppmätta rundor och ett senaste matchdatum inom 30 dagar. Scout hoppar över rapporter med en varning eller osäker aktualitet.

En position ska förekomma i mer än hälften av de uppmätta rundorna och ha ett entydigt områdesnamn med tillräcklig karttäckning. För öppningsdueller är gränsen 30 procent och för tidig skada 50 procent. Gränserna styr vilka exempel du ser. Enskilda spelares positioner kommer ofta från olika rundor.

**Kopiera** lägger texten i urklipp. Om webbläsaren hindrar kopieringen kan du markera texten själv. Du väljer var du klistrar in den.

## Nästa gång ni möts

Klicka på tillägget i webbläsaren, välj spelare och skriv högst 280 tecken. Spara med knappen eller Ctrl+Enter. När samma Esplay-ID dyker upp i en annan lobby visas anteckningen när du öppnar tillägget. Under **Demobibliotek → Mina anteckningar** kan du söka, redigera och radera.

Anteckningar sparas i tilläggets lokala lagring i den här webbläsarprofilen. De följer inte med i delade texter eller skickas till Esplay eller Scouts server. Om tillägget avinstalleras kan de försvinna.
