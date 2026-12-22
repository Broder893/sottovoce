// The medicines a patient can pick from. Public, and the same for every site: ids must match
// between the patient's page and the pharmacies. Generic names only, never brands. `also` holds
// other generic names for the same medicine, which the patient's page looks for as well.
export const CATALOGUE = [
  { id: "amoxicillin-250-suspension", name: "Amoxicillin", form: "250 mg/5 ml oral suspension", also: ["amoxycillin"] },
  { id: "amoxicillin-500", name: "Amoxicillin", form: "500 mg capsules", also: ["amoxycillin"] },
  { id: "atomoxetine-40", name: "Atomoxetine", form: "40 mg capsules" },
  { id: "clozapine-100", name: "Clozapine", form: "100 mg tablets" },
  { id: "estradiol-patch-50", name: "Estradiol", form: "50 microgram patches", also: ["oestradiol"] },
  { id: "furosemide-40", name: "Furosemide", form: "40 mg tablets", also: ["frusemide"] },
  { id: "insulin-glargine-100", name: "Insulin glargine", form: "100 units/ml pens", also: ["glargine"] },
  { id: "lamotrigine-100", name: "Lamotrigine", form: "100 mg tablets" },
  { id: "levothyroxine-50", name: "Levothyroxine", form: "50 microgram tablets", also: ["thyroxine", "levotiroxina"] },
  { id: "lisdexamfetamine-30", name: "Lisdexamfetamine", form: "30 mg capsules", also: ["lisdexamphetamine"] },
  { id: "lithium-carbonate-400", name: "Lithium carbonate", form: "400 mg tablets", also: ["lithium", "litio"] },
  { id: "metformin-500", name: "Metformin", form: "500 mg tablets" },
  { id: "methotrexate-2-5", name: "Methotrexate", form: "2.5 mg tablets" },
  { id: "methylphenidate-18", name: "Methylphenidate", form: "18 mg prolonged-release tablets", also: ["metilfenidato"] },
  { id: "methylphenidate-36", name: "Methylphenidate", form: "36 mg prolonged-release tablets", also: ["metilfenidato"] },
  { id: "quetiapine-25", name: "Quetiapine", form: "25 mg tablets" },
  { id: "salbutamol-100", name: "Salbutamol", form: "100 microgram inhaler", also: ["albuterol"] },
  { id: "semaglutide-1", name: "Semaglutide", form: "1 mg pens" },
  { id: "sertraline-50", name: "Sertraline", form: "50 mg tablets" },
  { id: "tenofovir-emtricitabine", name: "Emtricitabine/tenofovir", form: "200 mg/245 mg tablets" },
];

export const findMedicine = (id) => CATALOGUE.find((m) => m.id === id) ?? null;
