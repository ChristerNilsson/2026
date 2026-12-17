# Chess960

[Try it!](https://christernilsson.github.io/2026/178-960-mainlines/index.html)

Listan visar vits åtta pjäser från a1 till h1. Klicka på en rad, använd ↑ och ↓ eller ange ett nummer och tryck på Enter. Under brädet visas de åtta första dragen för båda sidor. Klicka på ett drag eller stega ett halvdrag i taget med ← och →. Klicka på den valda raden för att återgå till startläget.

↑ från 000 går till 959 och ↓ från 959 går till 000. Home och End väljer första respektive sista raden. PgUp och PgDn flyttar markeringen en sida i taget och stannar vid listans ändar.

## Skapa alla 960 varianter

Installera Python, Node.js och Python-paketet chess. Kör följande från projektmappen i 2026-repot.

```
python -m pip install chess==1.11.1
python main.py
```

Programmet använder Stockfish 19 Lite WASM från `../171-5334-anki/assets/stockfish/`. Om filen saknas söker det efter Stockfish i PATH. Du kan också välja en annan motor med exempelvis `python main.py C:\motorer\stockfish.exe`.

Python kör upp till 16 startställningar parallellt. För varje halvdrag får Stockfish söka igenom 100 000 noder och spela sitt förstaval. Det blir 16 halvdrag per ställning och totalt 15 360 sökningar.

Programmet visar förloppet var 50:e ställning. Vid avbrott kan du köra samma kommando igen. Färdiga varianter finns i `.analysis.jsonl`. När alla är klara skriver programmet ut dragen i nummerordning, ersätter `lines.js` och tar bort den tillfälliga filen.

Brädet använder Lichess Brown och [Maestro](https://github.com/lichess-org/lila/tree/master/public/piece/maestro) ([licens](maestro/LICENSE)).
