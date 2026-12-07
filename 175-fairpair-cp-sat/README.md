# Fairpair CP-SAT

Denna undersökning sattes igång när jag insåg att FairPair inte återskapade den rena berger-lösningen  
med där sexgrupper återskapas (116.67). Jag undersökte CP-SAT och upptäckte att den lyckades åstadkomma ett  
elogapssnitt på 103.33. Detta gäller 30 spelare.   
FairPair lyckades hitta 115.67 vilket är något bättre än Berger, men klart sämre än CP-SAT.

Orsaken till att FairPair misslyckas är att varje rond optimeras för sig.
CP-SAT optimerar över alla ronder och hittar det globala minimat.

Nackdelen med CP-SAT är att den är långsammare i WASM (en kärna) och därför behöver ligga på en server och köra Python med fyra kärnor.


[Starta lottningen](https://christernilsson.github.io/2026/175-fairpair-cp-sat/index.html)

Webbversionen använder samma match- och färgregler som `cp-sat.py`. Den minimerar summan av `diff ** 1.01` med CP-SAT via WebAssembly. Den laddar den portabla versionen av [cpsat-js](https://github.com/owen-lacey/cpsat-js) från esm.sh och jsDelivr och kör lottningen lokalt i en webbworker med en lösartråd.

Pythonversionen minimerar först det genomsnittliga Elo-gapet. När det lägsta snittet har bevisats används återstående söktid till att minimera standardavvikelsen vid samma snitt.

Vid körning med en FairPair-fil skrivs den ursprungliga lottningsmatrisen först i `<filnamn>-matriser.txt` bredvid indatafilen. Därefter läggs varje förbättrad lösnings lottningsmatris till med Elo-gapets medelvärde, standardavvikelsen och namnet på lösningens numrerade JSON-fil.

Viktad Blossom bygger en startlottning, en rond i taget, med unika motståndare. CP-SAT försöker först sätta färger på parningarna och använder sedan resultatet som söktips för den fullständiga modellen. Om färgsättningen misslyckas används bara parningarna som söktips. Stegen delar på den angivna söktiden.

För lokal körning, starta `python -m http.server` i projektmappen och öppna [index.html](http://localhost:8000/index.html).

Kör `python cp-sat.py --export` för att skapa [lottningsmatriser.txt](lottningsmatriser.txt) och [lottningar.json](lottningar.json) för fem ronder med varje jämnt spelarantal från 6 till 32. Varje turnering får högst 60 sekunders söktid. Spelarnas Elo slumpas oberoende som heltal från 1600 till 2000 vid varje export.
