// Keep synonyms narrow. A historical listing can cover a smaller task today.
const aliases = {
  'programme-enrollment': 'social registry',
  'public-transport-stops': 'bus stops',
};

function normalize(value) {
  return value.toLowerCase().replaceAll('enrolment', 'enrollment')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function searchTerms(id, title, summary) {
  return normalize([id, title, summary, aliases[id]].join(' '));
}

export function matchesPack(terms, query) {
  return normalize(query).split(' ').every(word => terms.includes(word));
}
