import catalogue from '../../data/starter-catalogue.json' with { type: 'json' };
import authored from '../../data/packs.json' with { type: 'json' };
import downloads from '../../data/downloads.json' with { type: 'json' };
import collections from '../../data/collections.json' with { type: 'json' };
export { catalogue, collections };
const timezoneRequired = new Set(['animal-health-status', 'business-register', 'education-institutions', 'environmental-permits', 'health-facilities', 'plant-protection-products', 'public-funding-state-aid', 'representation-mandates', 'supplier-prequalification']);
const cardDescriptions = {
  'programme-enrollment': 'Record confirmed enrollments and status changes. The programme authority decides eligibility elsewhere.',
  'public-transport-stops': 'Map passenger stops or count them by status. Reports can be stale and do not show live arrivals.',
};
const scope = {
  'population-register': 'Keep a person’s history and let a service verify one known entry. The register provides no sign-in or civil registration. Decisions about citizenship and eligibility stay with the responsible authority.',
  'professional-licensing': 'Record nursing licences, renewals, suspensions, decisions lifting suspensions and revocations decided elsewhere. This register cannot approve applications, decide eligibility or confirm a current right to practise.',
};
export const packs = [
  ...catalogue.starters.map(starter => {
    const overlay = authored.find(pack => pack.id === starter.id) || {};
    return {
      type: 'starter', kind: 'Registry starter',
      local: ['Your authority, jurisdiction, and institutional rules', 'Access assignments and local source bindings', 'Runtime configuration, checks, and deployment'],
      licence: 'Apache 2.0 + CC BY 4.0',
      ...overlay,
      source: 'https://github.com/registrystack/registry-stack/blob/' + starter.source.breg.revision + '/products/breg/README.md',
      format: starter.format === 'project' ? 'Native BReg project' : 'Starter archive',
      reference: 'Base Registry Engine ' + starter.source.breg.version,
      referenceNote: starter.format === 'project'
        ? 'Run the example locally with synthetic data. Review the rules and access profiles before adapting it for your institution. This project alone does not deliver an end-to-end service.'
        : timezoneRequired.has(starter.id)
          ? 'The bregctl 0.45.0-dev checker refuses this 0.44.0 template with breg.timezone.required because its date-sensitive rules do not declare a project timezone. Review and correct this before use.'
          : 'Run the matching product checks on the generated project. Catalogue inclusion does not establish an end-to-end service.',
      id: starter.id, title: starter.title, summary: starter.summary || starter.task,
      cardTask: overlay.cardTask || starter.summary,
      cardDescription: cardDescriptions[starter.id] || (starter.format === 'project' && overlay.cardDescription) || starter.summary || starter.task,
      scope: scope[starter.id], overview: starter.task, model: starter.recordTypes.map(type => type.label),
      native: starter,
      publicschema: starter.catalogueRows.length > 0 ? starter.source.publicschema : null,
    };
  }),
  ...authored.filter(pack => pack.type !== 'starter'),
].map(pack => ({ ...pack, download: downloads[pack.id] || null, requestHref: pack.paid ? null : 'https://registrystack.org/contact/?' + new URLSearchParams({ type: 'starter', context: pack.title }) }));
export const words = value => String(value).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('-', ' ').replace(/^./, c => c.toUpperCase());
