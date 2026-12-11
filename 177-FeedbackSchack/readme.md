# Schack med draganalys

[Starta appen via GitHub Pages](https://christernilsson.github.io/2026/177-FeedbackSchack/index.html)

På iPad kan du öppna sidan i Safari och välja **Dela → Lägg till på
hemskärmen**. Slå på **Öppna som webbapp** om alternativet visas. Starta
sedan Feedbackschack från hemskärmen för att spela utan Safaris flikar och
adressfält. [Apples iPad-guide](https://support.apple.com/en-ca/guide/ipad/ipad8f1f7a29/ipados)

Syfte:

Man ska spela ett parti schack mellan två människor.
Efter varje drag ska man få möjlighet att se CPL, dvs Centi Pawn Loss, och då få chansen att ångra draget.
CPL ska vara numeriskt och även visa en färg.

html + js

Indata: 

* domarens styrkebegränsning, t ex 1M noder, 1 sekund, 20 nivåer
* Betänketid t ex 15+10

Utdata:

* PGN
* Länk till Lichess

Ide

stockfish.js används för att beräkna ett drags kvalitet. Bäst är noll.
Partiet ska spelas mellan två spelare på en gemensam iPad i porträttläge.

Spelarna har 
* ett eget bräde
* Knappen undo
* utvärdering. T ex +0.12. Visa med färg styrkan på draget. 0.00 är grönt
* Tid kvar

Centralt placerad finns en indikator som visar vem som har rätt att begära undo.
Den har tre lägen:
* white (vit har rätt att begära undo)
* = (båda har rätt att begära undo)
* black (svart har rätt att begära undo)

Spelarna sitter vid varsin kortsida av iPaden. Spelarens klocka fortsätter
gå medan Stockfish bedömer draget och spelaren väljer **Ok** eller
**Ångra**. Betänketiden som redan använts dras även om draget ångras.
Tidstillägget ges när draget godkänns.
Motståndarens bräde visar draget först efter godkännandet.

Tryck på ångerrättsindikatorn i mitten (**=**, **white** eller **black**) för
att öppna partiinställningar, PGN och draglista. I den vyn döljs brädena.
Klockorna pausas i inställningsvyn och fortsätter när du går tillbaka.

Vid lika många ångringar får båda ångra sitt eget drag. När en spelare har
ångrat en gång mer får den andra spelaren förtur tills antalet är lika igen.
CPL visas i bondenheter, så 0.12 motsvarar 12 centibönder. Ett perfekt drag
visas som grönt 0.00. Bedömningen försvinner när draget godkänns eller ångras.
Vid mattsökningar
räknas forcerad vinst och förlust som +100 respektive −100 bönder oavsett
antalet drag till matt.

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
