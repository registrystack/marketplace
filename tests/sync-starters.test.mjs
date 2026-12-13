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

function promotionFixture() {
  const { current, incoming } = fixture();
  const ids = ["business-register", "health-facilities"];
  const original = current.catalogue.starters.find(row => row.id === "social-registry");
  const pilot = incoming.starters.find(row => row.id === "professional-licensing");
  const { marketplaceImport } = current.catalogue;
  marketplaceImport.promotedIds = (marketplaceImport.promotedIds ?? []).filter(id => !ids.includes(id));
  for (const id of ids) {
    const row = incoming.starters.find(row => row.id === id);
    const local = current.catalogue.starters.find(row => row.id === id);
    local.format = "template";
    local.source = original.source;
    row.format = "project";
    row.valuesKeys = [];
    row.source = { ...original.source, breg: pilot.source.breg };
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
  const social = structuredClone(current.downloads["social-registry"]);
  incoming.starters.find(row => row.id === "social-registry").id = "programme-enrollment";
  const projects = sync(current, incoming, ids.join(","));
  for (const id of ids) {
    assert.equal(projects.get(id).id, id);
    assert.equal(current.downloads[id].sha256, digest(id));
    assert.equal(current.downloads[id].assetPath, "content/downloads/" + id + "-starter.zip");
    assert.equal(current.downloads[id].source.publicschema.selectionSha256, undefined);
    assert.ok(current.catalogue.marketplaceImport.promotedIds.includes(id));
  }
  assert.deepEqual(current.downloads["social-registry"], social);
  assert.ok(!current.downloads["programme-enrollment"]);
  const result = structuredClone(current);
  sync(current, incoming);
  assert.deepEqual(current, result);
  sync(current, incoming, ids.join(","));
  assert.deepEqual(current, result);
  incoming.starters.find(row => row.id === ids[1]).format = "template";
  assert.throws(() => sync(current, incoming), /every reviewed project/);
});

test("only exact reviewed IDs can be promoted", () => {
  const { current, incoming, ids } = promotionFixture();
  assert.throws(() => sync(current, incoming), /unexpected project/);
  assert.throws(() => sync(current, incoming, ids[0]), /unexpected project/);
  for (const invalid of ["", "programme-enrollment", "odk-central", "professional-licensing", ids[0] + "," + ids[0]]) {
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
