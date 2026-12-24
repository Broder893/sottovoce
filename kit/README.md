# The pharmacy kit

What a pharmacy needs to answer sealed searches: a server that keeps the stock private, an
assistant that other sites' agents can call, and a window where the visitor confirms a
reservation. The three demo pharmacies are all made from it. No npm packages, no build tools
beyond Node.js 22.

| File | What it does |
| --- | --- |
| `sealed-search.js` | The encrypted search and the sealed reservation, on Web Crypto only |
| `pharmacy-server.js` | `/api/answer`, `/api/open` and `/api/reserve`: stock, holds and limits |
| `pharmacy-worker.js` | The same server on Cloudflare Workers |
| `catalogue.js` | The medicines a search can name. Both sides must use the same list |
| `pharmacy-site/` | The agent network, its actions, the chat and the reservation window |
| `examples/` | The sealed search used for something other than medicines |

## Add a pharmacy

```
npm run new-pharmacy -- fern_hill --name "Fern Hill Pharmacy"
```

The id takes lowercase letters and underscores. `--address`, `--phone` and `--colour "#5a2a52"` are
optional. The command writes `sites/fern_hill/` and `servers/fern_hill/`, adds the site to
`sites.json` with a free port, and builds it. A wrong or taken id is refused before anything is
written, and if a step fails, everything the command made is removed.

It works in a copy of this whole repository, because the build takes the browser runtime from the
official skill in `.claude/skills/`.

Then edit by hand:

- `sites/fern_hill/shop.js`: opening hours, services and the texts, which are placeholders.
  `callers` lists the exact Sottovoce origins that may reserve here.
- `sites/fern_hill/index.html`, `styles.css`, `favicon.svg` and `fonts/`: the page starts with the
  look of Old Mill Chemist, in another colour. It says "Times are UK time", and the tests expect UK
  time and a shop that is open on Monday at 15:00.
- `servers/fern_hill/stock.js`: the stock, an invented example. This file stays on the server: never
  put it in `sites/`.

Everything else in the site's folder is a copy or is generated. Change it in the kit, for all
pharmacies. After any change run `npm run build`, `npm test` and `npm run check`.

The pharmacy now works alone, and any agentic website may send it a sealed search. Reservations are
only for the origins in `callers`. Sottovoce does not ask it by itself: the command prints the lines
to add there. One message can reach four sites at most, so four pharmacies is the limit there.

## Use the sealed search for something else

`sealed-search.js` knows nothing about medicines. It answers "do you have any of these?" for any
list of short texts that both sides write in the same way, up to 8 in a question and 64 in the list.

```
node kit/examples/private-question.mjs
```

In this example somebody asks a legal advice service which of two topics it helps with. It prints
what was sent, what the service could read, what the person learned and what is not protected.

Between two agentic websites, the sealed values travel as `sly_data`: beside the message, where no
model reads them, and never in its text. This is how the pharmacies do it:

1. An action on the asking page calls `sealSearch` once for each site. It returns the requests in
   `sly_data` and names the key in `slyData.writes`. The secrets stay in the page's memory. See
   `seal_search` in `sites/sottovoce/site-actions.js`.
2. The asking agent sends a fixed sentence that says only that a sealed search comes with it. Its
   `allow.to_downstream` names the key to send, and `allow.from_downstream` the answers to accept.
3. The answering site shares an action with `slyData.reads` and `slyData.writes`. It passes the
   request to its own server, which calls `answerSearch`, and returns the answer in `sly_data`. See
   `pharmacy-site/bridge/bridge-actions.js`.
4. The answering agent's `allow.to_upstream` names the key of the answer, or the runtime drops it.
   See `pharmacy-site/pharmacy.hocon`.
5. A second action on the asking page reads the answers and calls `openAnswer`.

Give each site's answer its own key, such as `sealed_answer_old_mill`, because answers under the same
key overwrite each other. What the last action returns is read by the model, so return "item 1", not
its name. The answering site's list and any limit on requests belong on its server.

## Before real use

This is a demonstration. The stock is a file, not a pharmacy system, and the code has had no outside
security review. Anyone can search for 4 medicines at a time, up to 12 times in 10 minutes from one
network address. The catalogue here has 20 entries, so 5 searches are enough to learn everything a
pharmacy lists.
