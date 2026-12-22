import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogue, packs } from '../src/lib/catalogue.mjs';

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

test('standalone pack descriptions identify the pack, its purpose and how to get it', () => {
  for (const pack of packs) {
    const html = page(pack.id);
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(description?.includes(pack.title), pack.id);
    assert.ok(description.includes(pack.kind), pack.id);
    assert.ok(description.includes(pack.scope || pack.summary), pack.id);
    assert.equal(html.match(/<meta property="og:description" content="([^"]+)"/)?.[1], description);
    if (pack.paid) {
      assert.match(description, /planned service kit.*no release is available/i);
      assert.doesNotMatch(description, /free|request/i);
    } else {
      assert.match(description, /free on request/i);
    }
    if (pack.native) assert.ok(description.includes(pack.reference), pack.id);
    else assert.doesNotMatch(description, /Base Registry Engine|BReg/);
  }
});

test('each native project points to its matching release and distinguishes example data from model sources', () => {
  for (const starter of catalogue.starters) {
    const html = page(starter.id);
    const compatibility = html.split('id="compatibility-title"')[1].split('</section>')[0];
    const version = starter.source.breg.version;
    assert.ok(compatibility.includes('Base Registry Engine ' + version), starter.id);
    assert.ok(compatibility.includes('href="https://github.com/registrystack/registry-stack/releases/tag/v' + version + '"'), starter.id);
    assert.match(compatibility, /latest Registry Stack release may differ/i);
    assert.match(compatibility, /synthetic data/);
    assert.ok(html.includes('PublicSchema ' + starter.source.publicschema.version), starter.id);
    assert.ok(html.includes(starter.source.publicschema.repository + '/tree/' + starter.source.publicschema.revision), starter.id);
  }
});
