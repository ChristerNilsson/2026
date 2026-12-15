# FeedBackSchack

[Try it!](https://christernilsson.github.io/2026/177-FeedbackSchack/index.html)

## Idé

Man spelar ett parti schack mellan två människor.
Efter varje drag ser man dragets styrka, och kan då ångra draget.

Partiet spelas bäst mellan två spelare på en gemensam iPad i porträttläge.
Spelvyn ligger still när du sveper. I inställningarna kan du scrolla som vanligt.

På iPad kan du öppna sidan i Safari och välja **Dela → Lägg till på
hemskärmen**. Slå på **Öppna som webbapp** om alternativet visas. Starta
sedan Feedbackschack från hemskärmen för att spela utan Safaris flikar och
adressfält. [Apples iPad-guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)

## Indata

* Spelarnas namn
* Antal bräden
* Ångersaldo
* Startställning
* Betänketid
* Domarens sökgräns

## Utdata

* Senaste dragets värde i CPL, dvs Centi Pawn Loss.
* PGN
* Länk till Lichess

## Inställningar

Gå till Inställningar genom att trycka på den grå knappen.
Klicka på Starta parti.

### Antal bräden

* **Ett gemensamt bräde** visar svarts klocka upptill och vits nedtill.
  Båda klockorna och motståndarens namn är vända mot den aktiva spelaren.
* **Två bräden** samlar klockor, dragbedömningar och mittknapp mellan
  brädena. Varje spelare ser sin klocka och sin dragbedömning intill
  varandra till vänster om mittknappen, rättvända från sin sida.
  Mittknappen är vänd mot den aktiva spelaren. Namnen döljs på spelskärmen.

### Ångersaldo

* **0** stänger av ångermöjlighet. Dragbedömningen visas fortfarande.
* **±1** (standard) tillåter en ångring mer än motståndaren.
* **±2** tillåter två ångringar mer än motståndaren.

### Startställning

* **Blankt** ger klassiskt schack.
* **FEN** ger en valfri ställning. Klistra in FEN-strängen direkt i fältet **Startställning**.
* **0–959** väljer en exakt FischerRandom-ställning enligt Scharnagls
  numrering. 518 ger den klassiska uppställningen.
* **960** lottar en FischerRandom-ställning från 0 till 959 vid varje partistart.

I FischerRandom gör du rockad genom att välja
kungen och sedan det egna tornet. PGN sparar startställningen som FEN och
dess nummer i taggen `Chess960Position`. Vid slumpval sparas det lottade numret (0–959).

### Betänketid

* Minuter anger bastiden
* Sekunder anger inkrementet

### Domarens sökgräns

Här anger man hur mycket energi programmet ska lägga på att utvärdera ett drag.
Ange ett av följande alternativ
* Noder (default 1.000.000 drag)
* Tid (default 1 sekund)
* Sökdjup (default 20)

### PGN
Visar partiets PGN

### Lichess
Länk till Lichess. Partiet skickas med för vidare analys.

## Användning

### Spel

1. Flytta genom att klicka på startruta och slutruta
2. Nu analyseras draget
3. Läs av dragets värde i panelen, en fjärdedel in från vänster.
4. Tryck på den gröna till-rutan för att godkänna eller på den röda från-rutan för att ångra.

Mittknappen visar skillnaden i antal ångringar. Varje parti börjar på 0.
När vit ångrar minskar värdet med 1. När svart ångrar ökar det med 1.
Positiva tal visas på vit bakgrund, negativa på svart och 0 på grå.

En spelare kan ångra så länge det nya värdet ligger inom det valda intervallet.

Spelarna sitter vid varsin kortsida av iPaden. När Stockfish har bedömt
draget blir till-rutan grön. Från-rutan blir röd om du har ångerrätt.
Klockan fortsätter gå under analysen och tills du väljer. Använd tid dras även om draget ångras.
Båda klockorna börjar med grundtiden plus det första tidstillägget.
Vid 15+10 visar de alltså 15:10. När ett drag godkänns får spelaren
tidstillägget för sitt nästa drag.

CPL visas i hela centibönder. Ett perfekt drag visas som en grön nolla.
I panelen och draglistan visas alla värden från 999 och uppåt som 999.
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
