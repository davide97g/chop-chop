# Chop Chop

Gioco della serie "Videogiochi della mia infanzia". Arcade di tagli a tempo (90 s): la frutta vola su dal banco del
mercato, tu la tagli col dito o col mouse. Tre o più frutti in un solo fendente fanno combo con bonus crescente (dalla
quarta, rallentatore). Power-up: gelo, abbondanza, punti doppi. Prima bomba: campo spazzato, combo persa, −10;
seconda bomba: fine partita. `?prova` è l'allenamento (file da 3 a 10 frutti, niente tempo né bombe).

Three.js. Frutta fatta nel codice (`src/fruits.ts`: forme deformate, bucce e polpe disegnate su canvas, materiali
fisici con cera / velluto / rilievo). Il taglio è vero: ogni metà è il modello intero tagliato da un piano di clipping
che la segue, l'interno è il retro delle facce in colore polpa più un disco di polpa disegnato. Banco del mercato di
sera in `src/scene.ts`, bloom + vignetta in post-processing, tarantella ed effetti generati con Web Audio
(`src/audio.ts`), classifica condivisa della serie (`src/scores.ts`, GAME = chop-chop).

```sh
bun run build   # dist/
bun run dev     # build + http://localhost:5186
bun run check   # typecheck
```

Comandi: trascina col mouse premuto o col dito. M audio, P pausa, Spazio riprova.
Debug: `?bot` gioca da solo (screenshot e riprese), `?bot&boom` taglia anche le bombe.
