// The pharmacies this page asks. The same origins are in sottovoce.hocon and agent-manifest.json.
export const PHARMACIES = [
  { id: "harbour_street", name: "Harbour Street Pharmacy", origin: "http://localhost:8081" },
  { id: "old_mill", name: "Old Mill Chemist", origin: "http://localhost:8082" },
  { id: "lantern", name: "Lantern Pharmacy", origin: "http://localhost:8083" },
];
export const TIME_ZONE = "Europe/London"; // of all three

export const findPharmacy = (id) => PHARMACIES.find((p) => p.id === id) ?? null;
/** By "host:port", which is how the runtime's trace names a site. */
export const pharmacyAt = (host) => PHARMACIES.find((p) => new URL(p.origin).host === host) ?? null;
