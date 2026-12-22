# ScrimLink: il progetto

Bozza di partenza: cambiala quando vuoi, Claude Code la usa come riferimento.

## Problema
Un team che cerca una scrim scrive a decine di altri team su Discord, confronta calendari a mano, sbaglia fuso orario e spesso riceve una cancellazione all'ultimo.

## Idea
Ogni team ha il **proprio sito** con i **propri agenti**. Dal sito della sua squadra il manager chiede una scrim. I suoi agenti leggono il calendario, chiedono al sito avversario quando è libero, propongono gli orari compatibili e, dopo la conferma, fissano la partita. Nessuna piattaforma centrale in mezzo: è il senso dell'open agentic web.

## I due siti (nomi inventati)
| Sito | Rete | In locale |
| --- | --- | --- |
| Lakeside Five | `lakeside_five` | http://127.0.0.1:8080 |
| Iron Kestrels | `iron_kestrels` | http://localhost:8081 |

Stessa struttura, aspetto e dati diversi: roster, livello, regione, server, mappe, regole per le scrim, calendario.

## Agenti (per sito)
- `scrim_manager` (front agent): capisce la richiesta, risponde sul team, chiama il sito partner.
- `calendar_keeper`: l'unico agente che ha `save_scrim` e `cancel_scrim`. Separato, così chi legge il testo del partner non ha strumenti di scrittura. La protezione vera però è del runtime: ogni scrittura apre la sua finestra di conferma, che il modello non può saltare. Nel README va scritto così, senza promettere di più.

## Azioni
| Azione | Effetto | Condivisa con il partner |
| --- | --- | --- |
| `get_team_profile` | read | sì, `"*"` (solo dati già pubblici sulla pagina) |
| `find_open_slots` (date, durata) | read | sì, `"*"`: solo orari liberi in UTC, mai il motivo degli impegni |
| `match_slots` (orari del partner) | read | no: gira sul nostro sito, confronta i nostri orari liberi con quelli restituiti dal partner e restituisce sovrapposizioni e conflitti di regole (server, mappe, buffer, limiti settimanali) |
| `request_scrim` (orario, mappe, server) | irreversible | sì, solo l'origine esatta del partner, mai `"*"`; si apre nella finestra del partner, 3 minuti di tempo |
| `save_scrim` (orario, codice del partner) | irreversible | no |
| `cancel_scrim` | irreversible | no |

La logica (sovrapposizioni, fusi, buffer tra partite, limiti settimanali) sta nelle funzioni del sito ed è testata. Il modello non calcola orari.

Permessi tra i due siti: ognuno mette l'altro in `allowed_peers` (`peer_policy.mode` `"closed"`) e in `link_labels`; le letture condivise usano `callerOrigins: ["*"]`, `request_scrim` solo l'origine esatta del partner.

## Flusso
Il runtime permette **una sola chiamata per partner a messaggio**, quindi la trattativa è in due messaggi:
1. "Trovaci una scrim con gli Iron Kestrels questa settimana" -> lo `scrim_manager` manda al partner una richiesta breve, sotto i 140 caratteri della carta di consenso, per esempio "Free 2h slots 28 Dec-3 Jan UTC? Server region and map pool?". Non manda i nostri orari. Il partner risponde con `find_open_slots` e `get_team_profile`. Poi `match_slots` sul nostro sito calcola sovrapposizioni e conflitti, e l'agente mostra 2 o 3 orari compatibili e il motivo degli scarti.
2. "Ok giovedì alle 20" -> il partner apre `request_scrim` nella sua finestra; il visitatore conferma lì e il partner salva la partita nel `localStorage` della sua origine e restituisce un codice. Nello stesso messaggio il `calendar_keeper` chiama `save_scrim` con quel codice (con la conferma del nostro runtime). Se il visitatore annulla, chiude la finestra o passano i 3 minuti, non si salva nulla e l'agente dice che la partita non è fissata, o che l'esito è sconosciuto se la richiesta era già partita (spec 3.1 e 5).

I siti sono statici, senza server. Per non perdere le partite al ricaricamento si usa `localStorage`, separato per ogni origine. La finestra del partner gira sull'origine del partner, quindi la partita confermata compare anche aprendo la pagina del partner nello stesso browser: utile nel video. Limite da dichiarare: senza server i due calendari vivono nel browser di chi visita.

## Demo (video sotto i 2 minuti)
1. Il problema, da ex pro (15 s)
2. Richiesta e carta di consenso (30 s)
3. Orari compatibili e motivo degli scarti (25 s)
4. Conferma nella finestra del partner, calendario aggiornato (25 s)
5. I file JSON pubblici e perché chiunque può aggiungere il proprio team (15 s)

## Fuori dal progetto
Login, pagamenti, chat tra giocatori, statistiche reali, collegamento ai server di gioco.

## Se resta tempo
1. Terzo team, con cui l'agente confronta due avversari (una chiamata ciascuno)
2. Modello di sito che un altro team può copiare in 10 minuti
3. Esportazione .ics
