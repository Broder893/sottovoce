# Sottovoce

Entry for the Open Agentic Web Challenge (Cognizant, Devpost). A patient's site and several
pharmacy sites, each on its own origin. Their agents find who has a medicine without the AI or
the pharmacies learning which one; only the pharmacy the patient reserves at reads the name.
Deadline: **11 January 2027, 17:00 Italian time**. Solo developer. Talk to the user in
Italian; write code, comments, site text, README and submission text in English.

## Read first
- `docs/PIANO.md`: phases with checkboxes. Work on the first unfinished phase; tick items when verified.
- `docs/PROGETTO.md`: product, data model, agents, actions, demo script, scope limits.
- `docs/REGOLE.md`: what must be submitted and what disqualifies.
- `docs/FONTI.md`: the only facts and figures we may cite, with their caveats.
- Official spec: `vendor/agentic-web/docs/worldwide_agentic_web_mvp_spec.md`
- Working linked example: `vendor/agentic-web/examples/guesthouse_agentified` and `harbor_tours_agentified`

## Commands
- `npm run doctor`: is this computer ready
- `npm run demo`: serve the two official example sites, linked
- `npm run dev`: serve our sites (ports and hosts in `sites.json`)
- `npm run build`: rebuild generated files after any `.hocon` or `agent-manifest.json` change
- `npm run test`: Node tests with a scripted model, no key needed
- `npm run check`: everything, including the judges' conformance check (takes minutes; stop `dev` first)
- `npm run new-pharmacy -- <id> --name "<Name>"`: make a pharmacy from the kit
- `npm run online`: prepare `dist/` for Cloudflare. `-- --try` serves it with Cloudflare's engine here, `-- --deploy`
  publishes (ask first), then `npm run check -- --online`. Steps in `docs/ONLINE.md`

## Layout
- `kit/`: what any pharmacy can reuse, explained in `kit/README.md`. `kit/sealed-search.js` is the encrypted search; tests in `kit/tests/`.
- `kit/pharmacy-site/`: the pharmacies' agent, actions, chat and reservation window. The build copies it into
  each pharmacy, where only `shop.js`, `index.html`, `styles.css`, `favicon.svg` and `fonts/` are the site's own.
  It also copies `runtime/` and, for Sottovoce, `kit/`. `kit/copies.json` lists the copies: commit it.
- `kit/pharmacy-server.js`: each pharmacy's `/api/`. `kit/catalogue.js`: the medicines, shared by all sites.
- `servers/<pharmacy>/`: private stock and Cloudflare entry. Never copy these into `sites/`.
- `sites/`: one folder per site, each deployed on its own origin.
- `tests/`: the sites' tests. Never in `sites/`, where they would be served.
- `claude-config/`: source of `.claude/settings.json` and commands, copied once by `npm run setup`.
- `sites.json`: which sites the scripts use, with ports and network names.
- `.claude/skills/agentify-website/`: the official skill. Use it to agentify a site and for all linking work.
- `vendor/agentic-web/`: official repository, read only, not in git.

## Rules
- Plain HTML, CSS and JavaScript modules. No framework, bundler or npm dependency unless the user agrees.
- Never edit by hand: `runtime/`, `*.network.json`, `agent-mcp.json`, `.well-known/`,
  `bridge/action-bridge.html`, `bridge/agent-manifest.json`, and any copy of a kit file. Change the source and run `npm run build`.
- **The medicine name never reaches a model.** Not in tool results, errors, instructions, chat history
  or consent cards. Agents say "item 1". Private values travel only as `sly_data`.
- Stock and private keys stay on each pharmacy's server, never in a file the browser loads.
- Matches, availability and limits are computed by site functions, never by the model.
  Agents only state facts that come from tool results.
- No medical advice: prescriptions, doses and substitutions are for the pharmacist or doctor.
- Keep the two host names different locally. On a shared one, the visitor's key cookie reaches the partner site.
- Never ask for, print or commit an API key. The user types it in the page's own settings panel.
- Store times in UTC; show them with the time zone.
- Pharmacies, stock and reservations are invented, and the pages say so. Generic medicine names only,
  never brands (see `docs/REGOLE.md`).
- Partner calls: at most 1 per partner network and 4 in total per visitor message, 90 s, no chat history.
  The consent card shows 140 characters, so keep requests shorter.
- Before saying something works, run it. Before ticking a phase, run `npm run check`.
- Commit small working steps. Never push or deploy without asking.
