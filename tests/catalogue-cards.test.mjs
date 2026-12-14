import assert from "node:assert/strict";
import { test } from "node:test";
import { escapeHtml, renderCatalogue, renderCategoryIcon } from "../src/catalogue.js";
import { packs } from "../src/lib/catalogue.mjs";

test("cards have one destination, the task icon and a complete distinguishing summary", () => {
  const free = packs.filter(pack => !pack.paid);
  assert.equal(free.length, 87);
  for (const pack of free) {
    const listing = renderCatalogue([pack]);
    assert.equal(listing.split('data-group="').length - 1, 1, pack.id);
    const card = listing.match(/<article[^>]*>([\s\S]*?)<\/article>/)[1];
    assert.equal(card.split('<a ').length - 1, 1, pack.id);
    assert.ok(card.includes(renderCategoryIcon(pack.type)), pack.id);
    assert.ok(card.includes('href="/packs/' + pack.id + '/"'), pack.id);
    assert.ok(card.includes('>' + escapeHtml(pack.title) + '</a>'), pack.id);
    assert.ok(card.includes('<p class="mp-card-description">' + escapeHtml(pack.cardDescription) + '</p>'), pack.id);
    for (const [key, label] of [['staffUi', 'Staff UI configuration'], ['evidenceCompanion', 'Evidence companion']]) {
      assert.equal(card.includes(label), Boolean(pack.native?.includes[key]), pack.id);
    }
    assert.doesNotMatch(card, /Maintained by|Free on request|mp-pack-art-label|data-publicschema/);
  }
  const description = id => free.find(pack => pack.id === id).cardDescription;
  assert.match(description('programme-enrollment'), /eligibility/i);
  assert.match(description('public-transport-stops'), /live arrivals/i);
});
