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

## Add a pharmacy

The example is called `fern_hill`. Use lowercase letters and underscores.

1. Copy `sites/old_mill/` to `sites/fern_hill/` and `servers/old_mill/` to `servers/fern_hill/`.
   In the new site, delete `old_mill.hocon` and `old_mill.network.json`.
2. In `sites/fern_hill/shop.js`, set `shop: "fern_hill"`, then the name, colour, address, opening
   hours and services. `callers` lists the exact Sottovoce origins that may reserve here.
3. In `servers/fern_hill/stock.js`, change the `shop.js` path and the stock. This file stays on the
   server: never put it in `sites/`.
4. Add the site to `sites.json`, with a free port, its `stock` file and `worker`, the name it will
   have on Cloudflare.
5. Make `index.html` and `styles.css` your own. Everything else in the folder is copied from the
   kit, so change it there.
6. Run `npm run build`, `npm test` and `npm run check`.

The pharmacy now works alone, and any agentic website may ask it. For Sottovoce to ask it too, add
its origin and name to `sites/sottovoce/app/pharmacies.js`, `sottovoce.hocon`,
`agent-manifest.json` and the links in `index.html`. One message can reach four sites at most, so
four pharmacies is the limit there.

## Before real use

This is a demonstration. The stock is a file, not a pharmacy system, and the code has had no outside
security review. Anyone can search for 4 medicines at a time, up to 12 times in 10 minutes. The
catalogue here has 20 entries, so 5 searches are enough to learn everything a pharmacy lists.
