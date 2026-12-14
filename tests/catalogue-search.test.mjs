import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packs } from '../src/lib/catalogue.mjs';
import { searchTerms, matchesPack } from '../src/lib/search.mjs';

const search = query => packs.filter(pack => !pack.paid && matchesPack(
  searchTerms(pack.id, pack.title, pack.cardDescription), query,
)).map(pack => pack.id);

test('matches public names, reordered words and reviewed aliases without indexing badges', () => {
  for (const query of ['transport stops', 'STOPS transport', 'bus stops', 'stops', 'public-transport-stops']) {
    assert.deepEqual(search(query), ['public-transport-stops'], query);
  }
  for (const query of ['programme enrolment', 'enrollment', 'social registry']) {
    assert.deepEqual(search(query), ['programme-enrollment'], query);
  }
  assert.ok(search('passenger access').includes('public-transport-stops'));
  assert.ok(search('programme authority').includes('programme-enrollment'));
  assert.deepEqual(search('population register'), ['population-register']);
  assert.equal(search('transport').length, 2);
  assert.deepEqual(search('DHIS2'), ['dhis2-tracker']);
  assert.deepEqual(search('free on request'), []);
  assert.equal(search('  ').length, 87);
});
