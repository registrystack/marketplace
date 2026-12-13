import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { verifyArchive } from "../../scripts/verify-downloads.mjs";

const readJson = (path) =>
  JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("all 84 starter and three integration archives match public integrity metadata", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const downloads = readJson("data/downloads.json");
  const starterIds = new Set(catalogue.starters.map(({ id }) => id));

  assert.equal(Object.keys(downloads).length, 87);
  assert.deepEqual(
    Object.keys(downloads).filter((id) => !starterIds.has(id)).sort(),
    ["dhis2-tracker", "odk-central", "opencrvs-event-search"],
  );

  for (const [id, download] of Object.entries(downloads)) {
    const archiveUrl = new URL(`../../${download.assetPath}`, import.meta.url);
    assert.ok(existsSync(archiveUrl), `${id}: missing ${download.assetPath}`);
    const bytes = readFileSync(archiveUrl);
    assert.equal(bytes.length, download.bytes, `${id}: byte count`);
    assert.equal(sha256(bytes), download.sha256, `${id}: checksum`);
  }
});

test("starter references and attribution must match the archive", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const downloads = readJson("data/downloads.json");
  for (const id of ["professional-licensing", "health-facilities"]) {
    const starter = catalogue.starters.find(row => row.id === id);
    const entry = downloads[id];
    const zip = readFileSync(new URL("../../" + entry.assetPath, import.meta.url));
    for (const key of ["catalogueRows", "sourceUrls"]) {
      const drift = { ...starter, [key]: [] };
      assert.throws(() => verifyArchive(id, entry, drift, zip), /archive attribution/);
    }
  }
});

test("a converted project retains its complete native suite", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const starter = catalogue.starters.find(row => row.format === "project" && !row.source.publicschema.selectionSha256);
  const entry = readJson("data/downloads.json")[starter.id];
  const zip = readFileSync(new URL("../../" + entry.assetPath, import.meta.url));
  const name = "review/full-journeys.yaml";
  assert.ok(zip.includes(name));
  for (let offset = zip.indexOf(name); offset !== -1; offset = zip.indexOf(name)) {
    zip.write("review/lost-journeys.yaml", offset);
  }
  const changed = { ...entry, sha256: sha256(zip) };
  starter.download.sha256 = changed.sha256;
  assert.throws(() => verifyArchive(starter.id, changed, starter, zip), /missing .*review\/full-journeys.yaml/);
});

test("project component claims match the exported files", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const downloads = readJson("data/downloads.json");
  for (const id of ["companion-animals", "health-facilities", "professional-licensing"]) {
    const row = catalogue.starters.find(starter => starter.id === id);
    const entry = downloads[id];
    const zip = readFileSync(new URL("../../" + entry.assetPath, import.meta.url));
    verifyArchive(id, entry, row, zip);
    for (const key of ["staffUi", "evidenceCompanion", "clients"]) {
      const drift = { ...row, includes: { ...row.includes, [key]: !row.includes[key] } };
      assert.throws(() => verifyArchive(id, entry, drift, zip), /component mismatch/);
    }
  }
});
