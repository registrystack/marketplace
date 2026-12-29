import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('Astro generates all archive-matched starters and rich native detail', () => {
  const catalogue = JSON.parse(read('data/starter-catalogue.json'));
  assert.equal(catalogue.starters.length, 83);
  for (const starter of catalogue.starters) {
    const page = read('dist/packs/' + starter.id + '/index.html');
    for (const anchor of ['starter-title', 'records-title', 'actions-title', 'access-title', 'whats-inside']) assert.ok(page.includes('id="' + anchor + '"'), starter.id + ': ' + anchor);
    for (const type of starter.recordTypes) assert.ok(page.includes('id="record-' + type.id + '"'));
    assert.match(page, /noindex,nofollow/);
    assert.ok(page.includes('Request free access'), starter.id);
    const instructions = read('dist/studio/' + starter.id + '/index.html');
    assert.ok(page.includes('Base Registry Engine ' + starter.source.breg.version), starter.id);
    assert.ok(page.includes(starter.source.publicschema.revision), starter.id);
    assert.ok(page.includes('/blob/' + starter.source.breg.revision + '/products/breg/README.md'), starter.id);
    if (starter.format === 'project') {
      const selection = starter.source.publicschema.selectionSha256;
      assert.equal(page.includes('PublicSchema selection checksum'), Boolean(selection), starter.id);
      if (selection) assert.ok(page.includes(selection), starter.id);
      assert.equal(page.includes('Includes the pinned PublicSchema selection'), Boolean(selection), starter.id);
      assert.equal(page.includes('Uses earlier PublicSchema content with attribution'), !selection, starter.id);
      assert.ok(page.includes('Local setup instructions'), starter.id);
      assert.ok(page.includes('BReg ' + starter.source.breg.version), starter.id);
      assert.ok(!page.includes('Technical action identifier'), starter.id);
      assert.ok(page.includes('Source and licence details'), starter.id);
      assert.ok(instructions.includes('Verify the release'), starter.id);
      assert.ok(page.includes('Project components'), starter.id);
      assert.ok(instructions.includes('rstack breg check . --runtime-config runtime.example.yaml --deny-warnings'), starter.id);
      assert.ok(!instructions.includes('Studio and native tooling instructions'), starter.id);
      if (starter.id === 'professional-licensing') {
        assert.ok(read('dist/index.html').includes('registered nursing'));
      }
      assert.match(page, /Native BReg project/);
      assert.match(instructions, /registry.yaml/);
      assert.doesNotMatch(page + instructions, /Use in Studio|registry-studio start|0 configuration values|0\.44\.0|breg.timezone.required|Generate a project/);
    } else {
      assert.match(instructions, /registry-studio start/);
    }
  }
});
test('source recipe cards and details name Registry Evidence', () => {
  const home = read('dist/index.html');
  for (const id of ['dhis2-tracker', 'opencrvs-event-search']) {
    const card = home.split('data-free-pack="' + id + '"')[1].split('</article>')[0];
    const page = read('dist/packs/' + id + '/index.html');
    assert.match(card, /class="mp-card-description">[^<]*Registry Evidence\b/, id);
    assert.match(page, /class="mp-detail-summary">[^<]*Registry Evidence\b/, id);
    assert.match(page, /class="mp-scope-lead">[^<]*Registry Evidence\b/, id);
  }
});
test('solution collections retain all website memberships without moving its stories', () => {
  const data = JSON.parse(read('data/collections.json'));
  const collections = Array.isArray(data) ? data : data.collections;
  assert.equal(collections.length, 7);
  for (const collection of collections) {
    const page = read('dist/collections/' + (collection.id || collection.key) + '/index.html');
    for (const id of collection.starterIds) assert.ok(page.includes('/packs/' + id + '/'), id);
    assert.match(page, /https:\/\/registrystack\.org\/solutions\//);
    assert.deepEqual([...page.matchAll(/data-free-pack="([^"]+)"/g)].map(match => match[1]), collection.starterIds);
    assert.deepEqual([...page.matchAll(/data-open-first="([^"]+)"/g)].map(match => match[1]), collection.openFirst);
    assert.ok(!page.includes('data-group="evidence"') && !page.includes('data-group="integration"'));
  }
});
test('a starter with direct record operations is not described as having no changes', () => {
  const page = read('dist/packs/public-transport-stops/index.html');
  assert.ok(page.includes('No named Actions are defined'));
  assert.ok(!page.includes('Can record:</strong> No changes'));
});
test('optional component availability is explicit even when all are absent', () => {
  const catalogue = JSON.parse(read('data/starter-catalogue.json'));
  for (const starter of catalogue.starters) {
    const page = read('dist/packs/' + starter.id + '/index.html');
    assert.ok(page.includes('data-optional-components'), starter.id);
    if (Object.values(starter.includes).some(included => !included)) assert.ok(page.includes('Not included'), starter.id);
  }
});

test('historical enrollment links resolve to the single active listing', () => {
  const { starters } = JSON.parse(read('data/starter-catalogue.json'));
  const enrollment = starters.find(s => s.id === 'programme-enrollment');
  assert.equal(starters.filter(s => ['programme-enrollment', 'social-registry'].includes(s.id)).length, 1);
  for (const section of ['packs', 'studio']) {
    const old = read('dist/' + section + '/social-registry/index.html');
    if (enrollment) {
      assert.ok(old.includes('content="0;url=/' + section + '/programme-enrollment/"'));
      assert.match(old, /noindex,nofollow/);
      assert.doesNotMatch(old, /data-pack-request-form/);
    } else assert.match(old, /data-pack-id="social-registry"/);
  }
});

test('all native projects distinguish staff configuration from a running interface', () => {
  const { starters } = JSON.parse(read('data/starter-catalogue.json'));
  assert.equal(starters.filter(row => row.format === 'project').length, 83);
  assert.ok(starters.some(row => row.includes.clients));
  for (const row of starters) {
    const page = read('dist/packs/' + row.id + '/index.html');
    assert.ok(page.includes('Staff UI configuration'), row.id);
    assert.ok(!page.includes('<span class="mp-meta-chip"></span>'), row.id);
    assert.equal(/Client examples<\/dt>\s*<dd>Included<\/dd>/.test(page), row.includes.clients, row.id);
    assert.equal(page.includes('requires a compatible host and human sign-in'), row.includes.staffUi, row.id);
  }
});

test('parked starters have no listing, setup page or request link', () => {
  const id = 'firearms-possessors';
  for (const section of ['packs', 'studio']) {
    assert.equal(existsSync(new URL('../dist/' + section + '/' + id + '/index.html', import.meta.url)), false);
  }
  for (const path of ['dist/index.html', 'data/downloads.json', 'data/collections.json']) {
    assert.ok(!read(path).includes(id), path);
  }
});
