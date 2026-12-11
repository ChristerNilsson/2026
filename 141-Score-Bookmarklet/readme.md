https://member.schack.se/ShowTournamentServlet?id=19736

[Öppna projektets index.html](https://christernilsson.github.io/2026/141-Score-Bookmarklet/index.html)

## Invert – växla ljust och mörkt

Skapa ett bokmärke med namnet **invert** och klistra in hela innehållet i
`invert-bookmarklet.txt` som bokmärkets URL/adress. Öppna en webbsida och
klicka på bokmärket för att invertera färgerna. Klicka igen för att återställa
sidans ursprungliga utseende. Efter omladdning behöver bokmärket aktiveras igen.

Bookmarkleten är fristående; `invert.js` behöver inte publiceras eller hämtas.
Text och bakgrunder inverteras med bevarad färgton. Bilder, video, canvas och
inbäddade ramar inverteras tillbaka för att behålla sitt utseende.
Bakgrundsbilder påverkas däremot av inverteringen. Det är en generell
färgväxling, inte sidans inbyggda tema; vissa sajter kan därför få visuella
avvikelser, och webbläsarens interna sidor stöder inte bookmarklets.

Testad i Chrome på https://www.marshallchessclub.org/about:
mörk bakgrund blir ljus, text blir mörk, fotografier bevaras och nästa klick
återställer originalet. Skärmbilder: `invert-before.png` och `invert-after.png`.
Även ljus/mörk testbakgrund och transparent sidbakgrund har kontrollerats.
Testet kan köras med `python test-invert.py` när Playwright och Chrome finns.

## JSON för lottning av nästa rond

Skapa ett bokmärke med namnet **get-json** och använd innehållet i
`get-json-bookmarklet.txt` som URL. Öppna ställningen med detaljer
(`listingtype=2`, eller den sparade `19069.html`) och klicka på bokmärket.
En UTF-8-fil, exempelvis `19069.json`, laddas ned. `get-json.js` måste vara
publicerad på projektets GitHub Pages för att bokmärket ska fungera.

JSON innehåller turnerings-id, namn, källadress och exporttid samt `groups`
med spelarnas nummer, id, namn, klubb, rating, aktuell poäng och alla ronder.
Motståndare anges med `opponentNumber`, som hänvisar till spelarens `number`
i samma grupp. `color` är `white`, `black` eller `null`. `result` är numeriskt
eller `null`; originalets `opponentText`, `resultText` och `ratingText` bevaras.
`bye` markerar F/frirond/W.O./motståndarnummer 0. `status` skiljer mellan
`unpaired`, `pending`, `finished` och `special` (ett annat resultattecken).
Ratingkolumnens rubrik sparas i `ratingLabel`, eftersom RANKING kan avse annan rating än Elo.

`lastPairedRound` är senaste rond med en tilldelad motståndare eller frirond.
`nextRound` är följande rond, eller `null` när alla rondkolumner har lottats.
Tomma resultat räknas inte som remi och poängen ändras inte. Underlaget gör det
möjligt att ta hänsyn till tidigare motståndare och färger vid nästa lottning;
deltagande, uppskjutna partier och särskilda resultat behöver hanteras av den
framtida lottningsfunktionen. Exporten utför ingen lottning.

`19069.json` är en exempel-export från den sparade HTML-filen. Svenska tecken
bevaras med UTF-8.

## Prediktera ospelade ronder

Lägg innehållet i `prediction-bookmarklet.txt` i ett separat bokmärke och öppna
ställningslistan med spelare i rader och ronder i kolumner (till exempel
`ShowTournamentServlet?id=19143&listingtype=2`). Bokmärket använder motståndarnumren
i rondcellerna, beräknar förväntad poäng från spelarnas rating och fyller endast ospelade
rondceller utan att ta bort motståndarnumren. Dessa värden visas kursivt. En ny kolumn, **PRED**, visar
aktuell poäng plus summan av de predikterade rondcellerna.
Rondprediktioner och **PRED** visas med decimalpunkt och två decimaler.
Kolumnen **PR*** använder resultatet mot varje motståndare med känd rating,
inklusive de predikterade resultaten. Ratingtalet löses iterativt ur summan av
Elo-formelns förväntade poäng mot just dessa motståndare. Frirond och walkover
utan ratad motståndare räknas inte. Vid noll eller full poäng finns ingen ändlig
lösning; då visas `–`. **PR*** och **DIFF** visas som heltal. Den tidigare
**KV.P**-kolumnen tas bort helt. **DIFF**
innehåller **PR* minus spelarens rating** (positivt värde betyder högre
predikterad performance än aktuell rating).
Klicka på **PRED**, **PR*** eller **DIFF** för att sortera numeriskt. Första klicket
visar högsta värdet överst; nästa klick vänder ordningen. Värden som saknas visas sist.

Vid 100 poängs Elo-skillnad ger Elo-formeln ungefär 0,64 poäng till den högre
rankade och 0,36 till den lägre. Partier utan känd rating eller lottning lämnas
orörda. Klicka igen för att räkna om; inga extra kolumner läggs till.
Om du har sparat en äldre version av bokmärket, byt dess URL till den aktuella
texten i `prediction-bookmarklet.txt`. Den lägger till ett tidsvärde i skriptadressen
så att webbläsaren hämtar den publicerade senaste versionen.

## Visa spelarnas score i bordslistan

Lägg innehållet i bookmarklet.txt i ett bokmärke

Bookmarkleten kopierar aktuell poäng från resultatlistan till egna POÄNG-kolumner
efter vit respektive svart spelares namn i bordslistan. Spelarna matchas med ID.
Uppskjutna partier (tomt rondresultat med ett motståndarnummer) räknas som 0,5
poäng per parti och läggs till den aktuella poängen i bordslistan.
W.O. får ingen poäng. Upprepade klick uppdaterar poängen utan dubbletter.
Ändringen visas bara i din webbläsare. Kör bokmärket igen efter omladdning eller rondbyte.

Samma bokmärke lägger till **FIDE-ID** efter namnet i ställningslistan, även när
ingen bordslista visas. Id hämtas från spelarens resultatsida och länkar till
FIDE-profilen. Under hämtningen visas `…`; spelare utan FIDE-id får en tom cell.
Misslyckade hämtningar visas med `?` och kan försökas igen genom ett nytt klick.
Upprepade klick ger inga dubbla kolumner och återanvänder redan hämtade id.

## Bordslista från enbart detaljställningen

Använd `score2-bookmarklet.txt` på ställningen med detaljer (`listingtype=2`).
`score2.js` bygger en bordslista från rondcellernas motståndarnummer och färg,
utan att hämta andra sidor. Välj rond i listan; den senaste lottade ronden visas först.
Listan visar namn, Elo, resultat och totalpoäng före vald rond. Rond 1 visar 0 för
alla spelare, rond 2 visar poängen efter rond 1 och så vidare. Uppskjutna partier
före vald rond räknas som 0,5 poäng. Personlig frirond (`F`) med tomt resultat
ger också 0,5 poäng före vald rond. Resultatmarkeringen `b` för personlig frirond
räknas som 0,5 poäng. I resultatkolumnen visas personlig frirond med `b` eller
tomt resultat som `0,5`, även i rond 1. Resultat i vald rond och senare ronder ger
inga extra poäng. Bord sorteras efter spelarnas sammanlagda poäng, högst
först, och vid lika summa efter vits startnummer, eftersom originalets
bordsnummer inte kan härledas ur dessa ronduppgifter. Upprepade klick ersätter listan.

## Alfabetisk namnlista med bord och färg

Lägg innehållet i `names-bookmarklet.txt` i ett separat bokmärkes URL.
Öppna turneringens bordslista för önskad rond och klicka på bokmärket.

En vy som fyller webbläsarfönstret visar **Namn**, **Bord** och **Färg** (Vit eller Svart).
Listan delas automatiskt i flera spalter och textstorleken anpassas så att alla
spelare syns utan skrollning. Varje spalt har egna rubriker. Läs uppifrån och ned,
sedan vidare till nästa spalt åt höger. Layouten anpassas när fönstret ändrar storlek.
Använd gärna webbläsarens helskärmsläge (F11) på den stora skärmen.
Listan sorteras alfabetiskt på hela det visade namnet, alltså förnamnet först,
med svensk sortering (Å, Ä, Ö). W.O. tas inte med som spelare.
Stäng rutan med **Stäng** eller Escape. Fungerar även efter score-bookmarkleten.

Källkoden finns i `names.js`.

## Elo, namn och FIDE-id som textfil

Använd `elos-bookmarklet.txt` på turneringens deltagarlista eller ställningslista.
`elos.js` öppnar en textfil i en ny flik med **Elo**, **namn** och **FIDE-id**,
separerade med kommatecken, en spelare per rad i fallande ratingordning. Om nya flikar blockeras laddas filen
ned i stället. Svenska tecken bevaras med UTF-8.

Värdena hämtas från kolumnen ELO, eller RANKING om ELO saknas. Eventuella
bokstavssuffix tas bort, exempelvis blir `1881S` till `1881`. Det är sidans
visade rating som exporteras; RANKING kan avse snabb- eller annan rating.
Spelare utan rating får ett tomt Elo-fält. W.O. tas inte med.
FIDE-id hämtas från spelarnas deltagarsidor. Fältet lämnas tomt om id:t saknas
eller om deltagarsidan inte kan hämtas.

## Berger table för alla ronder

Lägg innehållet i `berger-table-bookmarklet.txt` i ett bokmärke och kör det på
en turneringssida som visar rondlänkar, exempelvis `ShowTournamentServlet?id=19387`.
`berger-table.js` hämtar varje rond och öppnar en textfil med turnering, grupp
och en lottningstabell per rond. Kolumnerna är **Bord, Vit, Elo, Resultat, Elo,
Svart**, med rondnummer efter Svart och gruppbokstav före varje bordsnummer.
Bord och Resultat centreras. Ratingens bokstavssuffix tas bort; ospelade partier visas med `-`.
Om webbläsaren blockerar den nya fliken laddas textfilen ned i stället.

## Byt logga på namnbrickorna

Skapa ett bokmärke med namnet **logga** och klistra in innehållet i
`logga-bookmarklet.txt` som bokmärkets URL. Öppna exempelvis
https://member.schack.se/PrintNameCards?id=19069 och klicka på bokmärket före utskrift.
Alla bilder med Sveriges Schackförbunds textlogga ersätts med
`seniorschackstockholm.svg`. Sidans placering, storleksregler och vändning av
loggorna behålls. Ändringen gäller bara den öppna sidan; kör bokmärket igen
efter omladdning. Källkoden finns i `logga.js`.

`logga.js` och SVG-filen måste vara publicerade på projektets GitHub Pages
för att bokmärket ska fungera.

`.txt`-filerna är små laddare som hämtar respektive JS-fil från GitHub Pages.
Vid ändringar uppdateras JS-filen; generera inte in hela källkoden i `.txt`-filerna.
När JS-filen publicerats används ändringen via det befintliga bokmärket.
