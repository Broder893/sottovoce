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
- `calendar_keeper`: l'unico che può scrivere sul calendario. Separato, così chi legge il testo del partner non può fissare partite.

## Azioni
| Azione | Effetto | Condivisa con il partner |
| --- | --- | --- |
| `get_team_profile` | read | sì, `"*"` |
| `find_open_slots` (date, durata) | read | sì, solo orari liberi, mai il motivo degli impegni |
| `match_slots` (orari proposti) | read | sì, restituisce le sovrapposizioni e i conflitti di regole |
| `request_scrim` (orario, mappe, server) | irreversible | sì, solo origini esatte, nella finestra del partner |
| `save_scrim` | irreversible | no |
| `cancel_scrim` | irreversible | no |

La logica (sovrapposizioni, fusi, buffer tra partite, limiti settimanali) sta nelle funzioni del sito ed è testata. Il modello non calcola orari.

## Flusso
Il runtime permette **una sola chiamata per partner a messaggio**, quindi la trattativa è in due messaggi:
1. "Trovaci una scrim con gli Iron Kestrels questa settimana" -> legge i propri orari, li manda al partner, mostra 2 o 3 orari compatibili e perché.
2. "Ok giovedì alle 20" -> il partner apre la sua finestra di conferma, restituisce un codice, il sito salva la partita.

I siti sono statici, senza server. Per non perdere le partite al ricaricamento si può usare `localStorage`, separato per ogni sito. Limite da dichiarare: senza server i due calendari vivono nel browser di chi visita.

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
