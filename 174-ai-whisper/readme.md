# Schack mot Stockfish

[Starta spelet via GitHub Pages](https://christernilsson.github.io/2026/174-ai-whisper/index.html)

Exempel på FEN: `r4rk1/2q1bpp1/p4n1p/npppp2b/4P3/2PPB2P/PPBN1PPN/R3QRK1 w - - 0 16`

Givet en viss schackställning, som visas, visa alla möjliga drag i en listbox.
Man ska med tre tangenter kunna spela schack.
Up, Down, Ok

Man möter datorn i form av Stockfish.
Visa hur mycket det egna draget försämrar ställningen, färgkodat.

## Spela

Klistra in en FEN och tryck **Enter** för att starta från den ställningen. Ett tomt fält ger schackets vanliga startställning. Vid varje nytt parti lottas om du eller Stockfish spelar sidan som står på tur enligt ställningen.

Dra en pjäs till en målruta på brädet, eller välj pjästyp i vänster lista med **↑** och **↓**. Tryck **→** för att gå till dragen, bläddra med **↑** och **↓** och tryck **→** för att spela det markerade draget. **←** tar dig tillbaka till pjästyperna. Bondedragen ligger under **Bonde** och rockaderna under **Kung**. En pil på brädet visar det markerade draget. Vid promotion genom att dra en bonde väljer du pjäs i dialogen.

**Undo** ligger överst och är förvalt i vänster lista. Det backar det egna draget och Stockfishs eventuella svar. Efter avslutat parti kan du också välja **Nytt parti**.

Välj motståndarens styrka från **0 till 20**. Appen visar bara försämringen för ditt senaste drag, jämfört med Stockfishs bästa drag från samma ställning på nivå 20. Grönt betyder ingen försämring, gult mindre än en poäng och rött minst en poäng eller en försämring som gäller matt.

Allt körs i webbläsaren. För lokal körning, kör `python -m http.server 8000` i projektmappen och öppna [localhost:8000](http://localhost:8000/).

Motorn är [Stockfish 18 Lite Single](https://github.com/nmrugg/stockfish.js/releases/tag/v18.0.0), med [källkod för den paketerade versionen](https://github.com/nmrugg/stockfish.js/tree/v18.0.0) och [GPL-licens](vendor/stockfish.LICENSE). Reglerna hanteras av [chess.js](https://github.com/jhlywa/chess.js/tree/v1.4.0). Brädet använder Lichess [Brown](https://github.com/lichess-org/lila/blob/master/public/images/board/brown.png) och [Maestro](https://github.com/lichess-org/lila/tree/master/public/piece/maestro).




