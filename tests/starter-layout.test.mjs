import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogue } from '../src/lib/catalogue.mjs';
import { escapeHtml } from '../src/catalogue.js';
const readPage = id => readFileSync(new URL('../dist/packs/' + id + '/index.html', import.meta.url), 'utf8');

test('starter pages provide compact summaries and expandable complete record fields', () => {
  for (const starter of catalogue.starters) {
    const page = readPage(starter.id);
    assert.ok(!page.includes('Staff only'), starter.id);
    assert.ok(!page.includes('changes staff can record'), starter.id);
    assert.ok(page.includes('aria-label="On this page"'), starter.id);
    for (const type of starter.recordTypes) {
      const record = page.slice(page.indexOf('id="record-' + type.id + '"')).split('</article>')[0];
      assert.ok(record.includes('View ' + type.fields.length + ' fields'), starter.id + ': ' + type.id);
      for (const field of type.fields) assert.ok(record.includes(escapeHtml(field.id + ': ' + field.type)), starter.id + ': ' + field.id);
    }
    for (const action of starter.actions) assert.ok(page.includes(escapeHtml(action.id)));
    for (const profile of starter.accessProfiles) {
      assert.ok(page.includes(escapeHtml(profile.id)));
      for (const scope of profile.requiredScopes) assert.ok(page.includes(escapeHtml(scope)));
    }
    for (const key of starter.valuesKeys) assert.ok(page.includes(escapeHtml(key)));
  }
});

test('readable fields only describe direct grants for listed records', () => {
  for (const starter of catalogue.starters) {
    for (const profile of starter.accessProfiles) {
      assert.deepEqual(Object.keys(profile.readableFields), profile.recordTypes, starter.id);
      for (const [record, fields] of Object.entries(profile.readableFields)) {
        const type = starter.recordTypes.find(item => item.id === record);
        assert.deepEqual(type.fields.filter(field => fields.includes(field.id)).map(field => field.id), fields);
      }
    }
  }
  const profile = (id, role) => catalogue.starters.find(s => s.id === id).accessProfiles.find(p => p.id === role);
  const fields = profile('learner-records', 'evidence-source').readableFields['awarded-qualification'];
  assert.deepEqual(fields, ['award-code', 'qualification-title', 'qualification-definition-uri',
    'qualification-awarder-uri', 'issue-date', 'result']);
  for (const id of ['driver-licensing', 'hunter-register']) {
    const [fields] = Object.values(profile(id, 'reader').readableFields);
    assert.ok(!fields.includes('source-reference'));
    assert.ok(fields.includes('registered-subject'));
  }
});
