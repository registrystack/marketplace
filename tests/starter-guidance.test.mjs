import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogue } from '../src/lib/catalogue.mjs';

const page = id => readFileSync(new URL('../dist/packs/' + id + '/index.html', import.meta.url), 'utf8');
const beforeRequest = id => page(id).split('data-request-access')[0];

test('the owner sees boundaries and the developer sees the project before requesting it', () => {
  for (const [id, phrases] of Object.entries({
    'programme-enrollment': ['eligibility decision', 'Registry model', 'direct read access'],
    'public-transport-stops': ['live arrivals', 'Client examples', 'coordinates'],
    'population-register': ['citizenship', 'eligibility', 'sign-in', 'civil registration', 'Evidence companion', 'Client examples'],
    'health-facilities': ['Staff UI configuration', 'Evidence companion', 'human sign-in'],
    'dhis2-tracker': ['2.43', 'access rules'],
  })) {
    for (const text of phrases) assert.ok(beforeRequest(id).includes(text), id + ' needs ' + text);
  }
  assert.ok(!beforeRequest('programme-enrollment').includes('No optional components'));
  assert.ok(page('health-facilities').includes('health-facilities-recorded-state'));
  assert.ok(page('health-facilities').includes('inventory counts'));
  assert.ok(page('public-transport-stops').includes('Statistical datasets'));
  assert.ok(page('population-register').includes('residence area'));
});

test('linked results do not widen the direct read lists', () => {
  for (const [id, role, types] of [
    ['companion-animals', 'finder', ['microchip']],
    ['land-parcels', 'reader', ['tenure-unit', 'parcel-right']],
  ]) {
    const starter = catalogue.starters.find(row => row.id === id);
    const profile = starter.accessProfiles.find(item => item.id === role);
    assert.deepEqual(profile.recordTypes, types);
    const rendered = page(id).split('data-profile="' + role + '"')[1].split('<h4>Required scopes')[0];
    assert.equal(rendered.split('data-readable-fields').length - 1, types.length);
    for (const type of types) assert.ok(rendered.includes('<code>(' + type + ')</code>'));
  }
});

test('direct operations and linked access are explicit in profile summaries', () => {
  for (const [id, role, phrases] of [
    ['public-transport-stops', 'maintainer', ['Create', 'correct', 'jurisdiction']],
    ['public-transport-stops', 'map-reader', ['coordinates', 'counts']],
    ['public-transport-stops', 'directory-reader', ['kind', 'status', 'coordinates']],
    ['companion-animals', 'finder', ['chip number', 'animal', 'code, name and species', 'Keeper']],
    ['land-parcels', 'reader', ['tenure unit', 'holder code, kind and name', 'directly']],
  ]) {
    const profile = page(id).split('data-profile="' + role + '"')[1]?.split('</summary>')[0];
    for (const text of phrases) assert.ok(profile?.includes(text), id + '/' + role + ' needs ' + text);
    assert.ok(page(id).includes('Directly readable record types'));
  }
});

test("direct history changes and inventory counts are visible beside the relevant roles", () => {
  assert.match(page('population-register'), /create and correct identifier assignments and citizenship records directly/);
  assert.match(page('health-facilities'), /count retained facilities without a separate statistical dataset/);
});
