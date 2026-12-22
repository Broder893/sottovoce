// Serve every site locally, each on its own origin. Ctrl+C stops them.
import { loadSites, networkUrl, originOf, startServers } from "./lib.mjs";

const sites = loadSites();
try {
  const { children, stop } = await startServers(sites, { quiet: true });
  for (const s of sites) console.log(`${s.name}\n  page:    ${originOf(s)}/\n  network: ${networkUrl(s)}`);
  console.log("\nCtrl+C to stop.");
  process.on("SIGINT", () => { stop(); process.exit(0); });
  process.on("SIGTERM", () => { stop(); process.exit(0); });
  children.forEach((c) => c.on("close", () => { stop(); process.exit(1); }));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
