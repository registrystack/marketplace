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
  assert.equal(retained(current).length, 73);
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
