# FeedBackSchack

[Try it!](https://christernilsson.github.io/2026/177-FeedbackSchack/index.html)

## Idé

Man spelar ett parti schack mellan två människor.
Efter varje drag ser man dragets styrka, och kan då ångra draget.

Partiet spelas bäst mellan två spelare på en gemensam iPad i porträttläge.

På iPad kan du öppna sidan i Safari och välja **Dela → Lägg till på
hemskärmen**. Slå på **Öppna som webbapp** om alternativet visas. Starta
sedan Feedbackschack från hemskärmen för att spela utan Safaris flikar och
adressfält. [Apples iPad-guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)

## Indata

* Domarens styrkebegränsning, t ex 1M noder, 1 sekund, 20 nivåer
* Betänketid: t ex 15 minuter och 10 sekunder per drag

## Utdata

* Senaste dragets värde i CPL, dvs Centi Pawn Loss.
* PGN
* Länk till Lichess

## Inställningar

Ange spelarnas namn under **Vit** och **Svart** i partiinställningarna.
Namnen visas i draglistan och sparas i PGN. Tomma fält ger Vit och Svart.

### Startställning

* **Blankt** ger klassiskt schack. Du kan också ange en egen FEN.
* **0–959** väljer en exakt FischerRandom-ställning enligt Scharnagls
  numrering. 518 ger den klassiska uppställningen.
* **960** lottar en FischerRandom-ställning från 0 till 959 vid varje partistart.

Numret visas i inställningarna. I FischerRandom gör du rockad genom att välja
kungen och sedan det egna tornet. PGN innehåller varianten och startställningen.

###  Antal bräden

* **Ett gemensamt bräde** (standard) ligger stilla. När spelaren godkänner sitt drag
  flyttas knapppanelen till motståndaren och pjäserna vrids 180 grader.
  Den aktiva spelaren ser motståndarens namn på andra sidan brädet.
  Om spelaren ångrar draget stannar panelen kvar.

* **Två bräden** ger varje spelare ett eget bräde.
  Motståndarens bräde visar draget först efter godkännandet.

### Betänketid

* Minuter anger bastiden
* Sekunder anger inkrementet

### Domarens sökgräns

Här anger man hur mycket energi programmet ska lägga på att utvärdera ett drag.
Ange ett av följande alternativ
* Noder (default 1.000.000 drag)
* Tid
* Sökdjup

### PGN
Visar partiets PGN. 

### Lichess
Länk till Lichess. Partiet skickas med för vidare analys.

## Användning

### Initialt

Gå till Inställningar genom att trycka på den grå knappen.
Klicka på Starta parti.

### Spel

1. Flytta genom att klicka på startruta och slutruta
2. Nu analyseras draget
3. Avläs dragets värde och acceptera genom att klicka på grön ruta eller knapp
4. Ångra med röd ruta eller knapp

Mittknappen visar skillnaden i antal ångringar. Varje parti börjar på 0.
När vit ångrar minskar värdet med 1. När svart ångrar ökar det med 1.
Positiva tal visas på vit bakgrund, negativa på svart och 0 på grå.

Välj **Ångersaldo** i inställningarna innan partiet startar.

* **0** stänger av ångringar. Dragbedömningen visas fortfarande.
* **±1** (standard) tillåter en ångring mer än motståndaren.
* **±2** tillåter två ångringar mer än motståndaren.

En spelare kan ångra så länge det nya värdet ligger inom det valda intervallet.

Spelarna sitter vid varsin kortsida av iPaden. När Stockfish har bedömt
draget blir till-rutan grön. Godkänn draget genom att trycka på
den gröna knappen eller på till-rutan igen. Om du har ångerrätt kan du
ångra genom att trycka på den röda knappen eller på den röda från-rutan.
Klockan fortsätter gå under analysen och tills du väljer. Använd tid dras även om draget ångras.
Båda klockorna börjar med grundtiden plus det första tidstillägget.
Vid 15+10 visar de alltså 15:10. När ett drag godkänns får spelaren
tidstillägget för sitt nästa drag.

Tryck på ångerrättsindikatorn i mitten för
att öppna partiinställningar, PGN och draglista. I den vyn döljs brädena.
Klockorna pausas i inställningsvyn och fortsätter när du går tillbaka.

CPL visas i hela centibönder. Ett perfekt drag visas som en grön nolla.
Draglistan visar CPL för varje godkänt drag. Om Stockfish föredrog
ett annat drag visas det i grått inom parentes på samma rad. Ångrade drag sparas inte.

## Kör lokalt

Kör `node serve.mjs` från projektmappen och öppna <http://127.0.0.1:8080>.
Spelet körs i moderna webbläsare med WebAssembly. Motorn och schackreglerna
ligger i projektet, så själva partiet kan spelas utan internet.

**Ladda ned PGN** sparar hela partiet. Lichess-länken öppnar den aktuella
ställningen. Klistra in PGN i analysbrädet på Lichess för att spela igenom
hela partiet, även från en egen FEN.

[Stockfish.js 17.1.0 (källkod, GPLv3)](https://github.com/nmrugg/stockfish.js/tree/v17.1.0)
och [chess.js 1.4.0 (BSD-2-Clause)](https://github.com/jhlywa/chess.js/tree/v1.4.0)
levereras med sina licenser i `vendor/`.

Brädet använder [Lichess Brown](https://github.com/lichess-org/lila/blob/master/public/images/board/brown.png)
(AGPLv3+) och [Maestro-pjäserna](https://github.com/lichess-org/lila/tree/master/public/piece/maestro)
av sadsnake1 (CC BY-NC-SA 4.0). Licenserna finns i `vendor/`.
