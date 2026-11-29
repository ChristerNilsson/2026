# Fairpair CP-SAT

[Starta lottningen](https://christernilsson.github.io/2026/175-fairpair-cp-sat/index.html)

Webbversionen använder samma match- och färgregler som `cp-sat.py`. Den minimerar summan av `diff ** 1.01` med CP-SAT via WebAssembly. Den laddar den portabla versionen av [cpsat-js](https://github.com/owen-lacey/cpsat-js) från esm.sh och jsDelivr och kör lottningen lokalt i en webbworker med en lösartråd.

Pythonversionen minimerar först det genomsnittliga Elo-gapet. När det lägsta snittet har bevisats används återstående söktid till att minimera standardavvikelsen vid samma snitt.

Viktad Blossom bygger en startlottning, en rond i taget, med unika motståndare. CP-SAT försöker först sätta färger på parningarna och använder sedan resultatet som söktips för den fullständiga modellen. Om färgsättningen misslyckas används bara parningarna som söktips. Stegen delar på den angivna söktiden.

För lokal körning, starta `python -m http.server` i projektmappen och öppna [index.html](http://localhost:8000/index.html).
