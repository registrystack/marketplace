// These summaries describe the project's documented journeys. Direct field
// lists alone cannot describe a linked read, an allowed count or a write.
export const profileNotes = {
  'population-register': {
    registrar: 'Registrars can create and correct identifier assignments and citizenship records directly.',
  },
  'health-facilities': {
    'statistics-reader': 'Statistics readers can count retained facilities without a separate statistical dataset. The count does not show how many facilities are operating today.',
  },
  'public-transport-stops': {
    maintainer: 'Create and correct stops in the assigned jurisdiction. Read a known stop by ID.',
    'map-reader': 'View coordinates across jurisdictions. Exact counts are unavailable.',
    'directory-reader': 'Count stops across jurisdictions by kind and status. The directory excludes coordinates.',
  },
  'programme-enrollment': {
    recorder: 'Record a confirmed enrollment and change its status. No direct record reads.',
    reader: 'Check the recorded enrollment by ID.',
  },
  'companion-animals': {
    finder: 'Look up an exact chip number to see the linked animal’s code, name and species. Keeper details stay private. The finder cannot browse animals.',
  },
  'land-parcels': {
    reader: 'Follow a tenure unit to see holder code, kind and name. This profile cannot read holders directly.',
  },
};

export const moduleNames = {
  'animal-health-status': 'animal-health-certification-recorded-state',
  'supplier-prequalification': 'supplier-prequalification-recorded-state',
  'representation-mandates': 'representation-mandates-recorded-state',
  'health-facilities': 'health-facilities-recorded-state',
  'education-institutions': 'provider-authorization-recorded-period',
  'plant-protection-products': 'product-authorization-recorded-state',
  'business-register': 'business-registration-recorded-period',
  'environmental-permits': 'environmental-permit-recorded-state',
};

export const components = {
  staffUi: 'Staff UI configuration',
  evidenceCompanion: 'Evidence companion',
  clients: 'Client examples',
  statistics: 'Statistical datasets',
  modules: 'Modules enabled by default',
};
