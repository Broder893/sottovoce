# Piano

Scadenza: **lunedì 11 gennaio 2027, ore 17:00 italiane**. Obiettivo: consegnare il 10.
Le date sono una proposta: spostale in base agli esami.

## 0. Preparazione (22-23 dicembre)
- [x] `npm run setup` finisce con quattro OK (Chrome sostituito da Brave: `CHROME="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"`)
- [ ] `npm run demo`: provati i due siti ufficiali collegati, con una mia chiave
- [ ] Iscritto su Devpost; chiesto il voucher Otari (primi 100 iscritti)
- [ ] Riletto e corretto `docs/PROGETTO.md`

## 1. I due siti, senza AI (24-28 dicembre)
- [ ] `sites/lakeside`: profilo, roster, regole, calendario, richiesta scrim a mano
- [ ] Logica degli orari in moduli separati, con test (fusi, sovrapposizioni, buffer, cambio data)
- [ ] `sites/kestrels`: stessa logica, dati e aspetto diversi

## 2. Gli agenti (29 dicembre - 1 gennaio)
- [ ] `sites/lakeside_agentified` con la skill ufficiale
- [ ] `sites/kestrels_agentified` con la skill ufficiale
- [ ] `npm run test` passa

## 3. Il collegamento (2-4 gennaio)
- [ ] Letture condivise in entrambe le direzioni
- [ ] `request_scrim` nella finestra del partner
- [ ] Provato con modello vero: accetto, rifiuto, nessun orario comune, partner spento
- [ ] `npm run check` passa

## 4. Online (5-6 gennaio)
- [ ] Repo pubblica con licenza e README in inglese
- [ ] Due siti HTTPS su origini diverse, con il file `_headers`
- [ ] Sostituiti gli indirizzi locali (tools, link_labels, allowed_peers, callerOrigins)
- [ ] Controllo ufficiale sui due indirizzi pubblici, senza `--local-site`
- [ ] Aggiunto alla lista ufficiale dei siti con una pull request (facoltativo)

## 5. Consegna (7-10 gennaio)
- [ ] Solo correzioni e grafica, niente funzioni nuove
- [ ] Video, screenshot e testo in inglese
- [ ] Consegna inviata il 10 e riaperta per controllo
