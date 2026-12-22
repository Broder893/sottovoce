# Mettere online i siti

Ogni sito diventa un Cloudflare Worker con il proprio indirizzo HTTPS. Le farmacie hanno anche un piccolo server con memoria (Durable Object) per chiave e prenotazioni. Il codice sorgente resta con gli indirizzi locali: `npm run online` ne fa una copia in `dist/` con quelli pubblici.

## Una volta sola
1. Crea un account gratuito su https://dash.cloudflare.com.
2. In **Workers & Pages** scegli il nome del tuo sottodominio `workers.dev`. È pubblico e compare in ogni indirizzo: evita il tuo nome. Proposta: `marlhaven`, la città inventata delle farmacie.
3. Scrivi quel nome in `sites.json`, alla voce `"account"`: solo il nome, senza `.workers.dev`.
4. Nel terminale, dalla cartella del progetto: `npx wrangler login`. Si apre il browser: accetta. Nessuna chiave va copiata nel progetto.

Gli indirizzi saranno, con `marlhaven`:
- https://sottovoce.marlhaven.workers.dev
- https://harbour-street-pharmacy.marlhaven.workers.dev
- https://old-mill-chemist.marlhaven.workers.dev
- https://lantern-pharmacy.marlhaven.workers.dev

## Ogni volta
```shell
npm run build
npm run online                  # prepara dist/ e la controlla, non pubblica
npm run online -- --deploy      # pubblica: prima le farmacie, poi Sottovoce
npm run check -- --online       # il controllo dei giudici sugli indirizzi pubblici
```

`npm run online -- --try` serve gli stessi file con il motore di Cloudflare sul tuo computer, senza account, su http://127.0.0.1:8080. Ferma prima `npm run dev`.

Wrangler è lo strumento ufficiale di Cloudflare. `npx` lo scarica quando serve; non è una dipendenza del progetto. Se propone di installare altri strumenti, puoi ignorarlo.

## Dopo la prima pubblicazione
- [ ] `npm run check -- --online` passa, senza più l'avviso HTTPS.
- [ ] Una ricerca e una prenotazione vere, con la tua chiave, dal computer e dal telefono.
- [ ] Limite di CPU: fai 10 ricerche di fila. Se una farmacia non risponde, guarda in **Workers & Pages > farmacia > Metrics** se compare "Exceeded CPU". Il piano gratuito dà 10 ms per richiesta. Una risposta ne usa 3-7, misurati con il motore di Cloudflare su un server; la prima dopo una pausa arriva a 8-13, e i server veri possono essere diversi. Prova quindi anche una ricerca dopo qualche minuto di pausa. Se non basta, il piano a pagamento toglie il problema per circa 5 $ al mese.

## Che cosa cambia online
- Le pagine mandano una Content-Security-Policy: gira solo codice del sito, e nessun altro sito può mettere la pagina in una cornice per rubare un clic su "Allow".
- I log di Cloudflare per i Worker sono spenti. Cloudflare vede comunque l'indirizzo IP di chi visita, e conserva le chiavi delle farmacie: la pagina lo dice tra i limiti.
- Il limite di 12 ricerche in 10 minuti vale per ogni connessione. Il server ricorda solo un codice derivato dall'indirizzo, e lo cancella dopo 10 minuti.
- Le prenotazioni e la chiave della farmacia restano anche dopo una nuova pubblicazione.

## Togliere tutto
`npx wrangler delete --config dist/<rete>/wrangler.json` per ogni sito. Cancella anche chiave e prenotazioni.
