# ScrimLink

Entry for the Open Agentic Web Challenge (Cognizant, Devpost). Two esports team websites
whose agents find, compare and agree on a practice match (a "scrim"), each on its own origin.
Deadline: **11 January 2027, 17:00 Italian time**. Solo developer. Talk to the user in
Italian; write code, comments, site text, README and submission text in English.

## Read first
- `docs/PIANO.md`: phases with checkboxes. Work on the first unfinished phase; tick items when verified.
- `docs/PROGETTO.md`: product, data model, agents, actions, demo script, scope limits.
- `docs/REGOLE.md`: what must be submitted and what disqualifies.
- Official spec: `vendor/agentic-web/docs/worldwide_agentic_web_mvp_spec.md`
- Working linked example: `vendor/agentic-web/examples/guesthouse_agentified` and `harbor_tours_agentified`

## Commands
- `npm run doctor`: is this computer ready
- `npm run demo`: serve the two official example sites, linked
- `npm run dev`: serve our two sites (http://127.0.0.1:8080 and http://localhost:8081)
- `npm run build`: rebuild generated files after any `.hocon` or `agent-manifest.json` change
- `npm run test`: Node tests with a scripted model, no key needed
- `npm run check`: everything, including the judges' conformance check (takes minutes; stop `dev` first)

## Layout
- `sites/<team>/`: the plain website, no AI. `sites/<team>_agentified/`: the same site with its agents.
  Edit the agentified copy once it exists; it is the one we deploy.
- `claude-config/`: source of `.claude/settings.json` and commands, copied once by `npm run setup`.
- `sites.json`: which sites the scripts use, with ports and network names.
- `.claude/skills/agentify-website/`: the official skill. Use it to agentify a site and for all linking work.
- `vendor/agentic-web/`: official repository, read only, not in git.

## Rules
- Plain HTML, CSS and JavaScript modules. No framework, bundler or npm dependency unless the user agrees.
- Never edit by hand: `runtime/`, `*.network.json`, `agent-mcp.json`, `.well-known/`,
  `bridge/action-bridge.html`, `bridge/agent-manifest.json`. Change the source and run `npm run build`.
- Schedules, overlaps and conflicts are computed by site functions, never by the model.
  Agents only state facts that come from tool results.
- Keep the two host names different locally. On a shared one, the visitor's key cookie reaches the partner site.
- Never ask for, print or commit an API key. The user types it in the page's own settings panel.
- Store times in UTC; show them with the time zone.
- Teams, players and maps are invented. No game logos, names, art or music (see `docs/REGOLE.md`).
- Partner calls: at most 1 per partner network and 4 in total per visitor message, 90 s, no chat history.
  The consent card shows 140 characters, so keep requests shorter. Do not design multi-round
  bargaining inside one message.
- Before saying something works, run it. Before ticking a phase, run `npm run check`.
- Commit small working steps. Never push or deploy without asking.
