import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mergeProjects } from "../scripts/sync-starters.mjs";

const read = name => JSON.parse(readFileSync(new URL("../data/" + name + ".json", import.meta.url)));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function fixture() {
  const catalogue = read("starter-catalogue");
  const downloads = read("downloads");
  const collections = read("collections");
  const incoming = structuredClone(catalogue);
  delete incoming.marketplaceImport;
  for (const row of incoming.starters) {
    row.download.path = "downloads/" + row.id + "-starter.zip";
    if (row.format === "template") row.title = "Ignore this upstream template";
  }
  return { current: { catalogue, downloads, collections }, incoming };
}

test("import keeps existing template rows, integration metadata and collections across repeated imports", () => {
  const { current, incoming } = fixture();
  const before = structuredClone(current);
  const project = incoming.starters.find(row => row.id === "professional-licensing");
  project.title = "Updated licence model";
  const bytes = JSON.stringify(incoming);
  mergeProjects(current, bytes, digest(bytes));
  const result = structuredClone(current);
  mergeProjects(current, bytes, digest(bytes));
  assert.deepEqual(current, result);
  assert.equal(current.catalogue.starters.find(row => row.id === project.id).title, project.title);
  const templates = data => data.catalogue.starters.filter(row => row.format === "template");
  assert.deepEqual(templates(current), templates(before));
  const retained = data => Object.entries(data.downloads).filter(([, row]) => row.format !== "Native BReg project");
  assert.equal(retained(current).length, templates(current).length + 3);
  assert.deepEqual(retained(current), retained(before));
  assert.deepEqual(current.collections, before.collections);
});

test("import refuses an unreviewed digest, partial project set, or a mismatched archive path", () => {
  const { current, incoming } = fixture();
  assert.throws(() => mergeProjects(current, JSON.stringify(incoming), "0".repeat(64)), /checksum mismatch/);
  const project = incoming.starters.find(row => row.format === "project");
  project.download.path = "downloads/other-starter.zip";
  const wrongPath = JSON.stringify(incoming);
  assert.throws(() => mergeProjects(current, wrongPath, digest(wrongPath)), /export path/);
  incoming.starters = incoming.starters.filter(row => row !== project);
  const incomplete = JSON.stringify(incoming);
  assert.throws(() => mergeProjects(current, incomplete, digest(incomplete)), /every reviewed project/);
});

// Historical import tests must not borrow provenance from a live listing.
// The selected starter can itself become a PublicSchema project.
function conversionSource(project) {
  const source = structuredClone(project.source);
  delete source.publicschema.selectionSha256;
  source.publicschema.revision = "e5cfbbc0161e4d2c802d1acd752ec193253f7820";
  return source;
}

function promotionFixture() {
  const { current, incoming } = fixture();
  const conversions = current.catalogue.marketplaceImport.promotedIds;
  // Leave one prior conversion in place when the catalogue still has enough.
  const ids = conversions.slice(0, conversions.length > 2 ? 2 : 1);
  assert.ok(ids.length, "Retire conversion fixtures when the last conversion leaves the catalogue");
  const pilot = incoming.starters.find(row => row.id === "professional-licensing");
  const { marketplaceImport } = current.catalogue;
  marketplaceImport.promotedIds = (marketplaceImport.promotedIds ?? []).filter(id => !ids.includes(id));
  for (const id of ids) {
    const row = incoming.starters.find(row => row.id === id);
    const local = current.catalogue.starters.find(row => row.id === id);
    local.format = "template";
    local.source = conversionSource(pilot);
    row.format = "project";
    row.valuesKeys = [];
    row.source = conversionSource(pilot);
    row.download.sha256 = digest(id);
  }
  return { current, incoming, ids };
}

function sync(current, incoming, promote) {
  const bytes = JSON.stringify(incoming);
  return mergeProjects(current, bytes, digest(bytes), promote);
}

test("explicit promotions preserve routes, retain prior conversions and reject a later downgrade", () => {
  const { current, incoming, ids } = promotionFixture();
  const [previous = "professional-licensing"] = current.catalogue.marketplaceImport.promotedIds;
  const retained = structuredClone(current.downloads[previous]);
  const projects = sync(current, incoming, ids.join(","));
  for (const id of ids) {
    assert.equal(projects.get(id).id, id);
    assert.equal(current.downloads[id].sha256, digest(id));
    assert.equal(current.downloads[id].assetPath, "content/downloads/" + id + "-starter.zip");
    assert.equal(current.downloads[id].source.publicschema.selectionSha256, undefined);
    assert.ok(current.catalogue.marketplaceImport.promotedIds.includes(id));
  }
  assert.deepEqual(current.downloads[previous].sha256, retained.sha256);
  const result = structuredClone(current);
  sync(current, incoming);
  assert.deepEqual(current, result);
  sync(current, incoming, ids.join(","));
  assert.deepEqual(current, result);
  incoming.starters.find(row => row.id === ids.at(-1)).format = "template";
  assert.throws(() => sync(current, incoming), /every reviewed project/);
});

test("only exact reviewed IDs can be promoted", () => {
  const { current, incoming, ids } = promotionFixture();
  assert.throws(() => sync(current, incoming), /unexpected project/);
  if (ids.length > 1) assert.throws(() => sync(current, incoming, ids[0]), /unexpected project/);
  for (const invalid of ["", "unknown-enrollment", "odk-central", "professional-licensing", ids[0] + "," + ids[0]]) {
    assert.throws(() => sync(current, incoming, invalid), /promotion/);
  }
  incoming.starters.push(structuredClone(incoming.starters.find(row => row.id === ids[0])));
  assert.throws(() => sync(current, incoming, ids.join(",")), /duplicate/);
});

test("a conversion keeps its template attribution without a generated selection", () => {
  for (const change of [{ selectionSha256: digest("invented") }, { revision: "0".repeat(40) }]) {
    const { current, incoming, ids } = promotionFixture();
    const row = incoming.starters.find(row => row.id === ids[0]);
    row.source.publicschema = { ...row.source.publicschema, ...change };
    assert.throws(() => sync(current, incoming, ids.join(",")), /project provenance/);
  }
});

function finalBatch() {
  const { current, incoming } = fixture();
  const old = "social-registry";
  const id = "programme-enrollment";
  const local = current.catalogue.starters.find(row => [old, id].includes(row.id));
  const metadata = current.catalogue.marketplaceImport;
  // Exercise the original published route even after every project is native.
  metadata.promotedIds = (metadata.promotedIds ?? []).filter(key => key !== id);
  local.id = old;
  local.format = "template";
  local.download = { path: "content/downloads/social-registry-starter.zip", bytes: 34435,
    sha256: "b019128256277bc2ad7ad8be4af99995933bacb22ede327e1db002cecc6fa149" };
  delete current.downloads[id];
  current.downloads[old] = { assetPath: local.download.path, sha256: local.download.sha256, bytes: 34435 };
  for (const collection of current.collections) {
    for (const key of ["starterIds", "openFirst"]) {
      if (collection[key]) collection[key] = collection[key].map(value => value === id ? old : value);
    }
  }
  const source = conversionSource(incoming.starters.find(row => row.id === "professional-licensing"));
  const ids = [];
  for (const row of incoming.starters) {
    if (row.id === old) row.id = id;
    if (row.format !== "template" && row.id !== id) continue;
    row.format = "project";
    row.valuesKeys = [];
    row.source = structuredClone(source);
    if (row.id === id) {
      // The reviewed rename now leads directly to a selected starter.
      const pilot = incoming.starters.find(item => item.id === "professional-licensing");
      row.source = structuredClone(pilot.source);
      row.source.publicschema.selectionSha256 = digest("enrollment selection");
    }
    row.download = { path: "downloads/" + row.id + "-starter.zip", sha256: digest(row.id), bytes: 2048 };
    ids.push(row.id);
  }
  return { current, incoming, ids, old, id };
}

test("explicit enrollment promotion moves exactly one membership and leaves no template fallback", () => {
  const { current, incoming, ids, old, id } = finalBatch();
  sync(current, incoming, ids.join(","));
  assert.equal(current.catalogue.starters.length, 84);
  assert.ok(current.catalogue.starters.every(row => row.format === "project" && row.id !== old));
  assert.equal(Object.keys(current.downloads).length, 87);
  assert.ok(!current.downloads[old]);
  assert.ok(!current.catalogue.marketplaceImport.promotedIds?.includes(id));
  assert.equal(current.downloads[id].source.publicschema.selectionSha256, digest("enrollment selection"));
  assert.equal(current.downloads[id].assetPath, "content/downloads/programme-enrollment-starter.zip");
  assert.ok(!Object.hasOwn(current.catalogue.marketplaceImport, "templateAssetPin"));
  assert.equal(current.collections.flatMap(c => c.starterIds).filter(key => key === id).length, 1);
  assert.ok(current.collections.some(c => c.openFirst?.includes(id)));
  assert.ok(!JSON.stringify(current.collections).includes(old));
  const expected = structuredClone(current);
  sync(current, incoming);
  assert.deepEqual(current, expected);
  incoming.starters.push({ id: old, format: "template" });
  assert.throws(() => sync(current, incoming), /social-registry/);
});

test("enrollment rename requires a selection and consumes only one explicit rename", () => {
  const { current, incoming, id } = finalBatch();
  assert.throws(() => sync(structuredClone(current), incoming, id + "," + id), /duplicate or pilot/);
  const enrollment = incoming.starters.find(row => row.id === id);
  enrollment.source = conversionSource(enrollment);
  assert.throws(() => sync(current, incoming, id), /PublicSchema selection/);
});

test("a renamed template stays put until explicit promotion and cannot coexist with its successor", () => {
  const { current, incoming, ids, old, id } = finalBatch();
  const row = incoming.starters.find(row => row.id === id);
  assert.throws(() => sync(structuredClone(current), incoming, ids.filter(k => k !== id).join(",")));
  incoming.starters.push({ ...row, id: old, format: "template" });
  assert.throws(() => sync(structuredClone(current), incoming, ids.join(",")), /social-registry/);
  incoming.starters.pop();
  current.downloads[old].sha256 = digest("drift");
  assert.throws(() => sync(current, incoming, ids.join(",")), /social-registry/);
});

test("a reviewed rebuild moves one conversion to its pinned selection and cannot go back", () => {
  const { current, incoming } = fixture();
  const id = "taxpayer-registration";
  const { marketplaceImport } = current.catalogue;
  const row = incoming.starters.find(entry => entry.id === id);
  const selected = incoming.starters.find(entry => entry.id === "professional-licensing");
  const original = conversionSource(selected);
  current.catalogue.starters.find(entry => entry.id === id).source = original;
  if (!marketplaceImport.promotedIds.includes(id)) marketplaceImport.promotedIds.push(id);
  row.source = structuredClone(selected.source);
  row.source.publicschema.selectionSha256 = digest("taxpayer selection");
  sync(current, incoming);
  assert.ok(!current.catalogue.marketplaceImport.promotedIds.includes(id));
  assert.deepEqual(current.downloads[id].source.publicschema, row.source.publicschema);
  const result = structuredClone(current);
  sync(current, incoming);
  assert.deepEqual(current, result);
  row.source = original;
  assert.throws(() => sync(current, incoming), /PublicSchema selection/);
});
