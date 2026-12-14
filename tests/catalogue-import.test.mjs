import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const readJson = (path) => JSON.parse(read(path));
const privateRepository = /github\.com[/:]registrystack\/(?:registry-studio|breg-registry-starters)/i;

test("all 84 projects retain the reviewed source for their delivery method", () => {
  const catalogue = readJson("data/starter-catalogue.json");

  assert.equal(catalogue.schemaVersion, 3);
  const promoted = new Set(catalogue.marketplaceImport.promotedIds ?? []);
  assert.ok(!promoted.has("taxpayer-registration"));
  assert.ok(!promoted.has("statutory-organization-listings"));
  assert.equal(promoted.size, catalogue.starters.filter(row => !row.source.publicschema.selectionSha256).length);
  assert.equal(catalogue.starters.filter(row => row.format === "project").length, 84);
  assert.equal(catalogue.starters.filter(row => row.format === "template").length, 0);
  assert.equal(catalogue.starters.length, 84);
  assert.equal(new Set(catalogue.starters.map(({ id }) => id)).size, 84);
  for (const starter of catalogue.starters) {
    const project = starter.format === "project";
    assert.equal(starter.source.breg.version, project ? "0.59.0" : "0.44.0");
    assert.equal(starter.source.publicschema.license, "CC-BY-4.0");
    if (project) {
      assert.deepEqual(starter.valuesKeys, []);
      if (promoted.has(starter.id)) {
        assert.equal(starter.source.publicschema.revision, "e5cfbbc0161e4d2c802d1acd752ec193253f7820");
        assert.ok(!Object.hasOwn(starter.source.publicschema, "selectionSha256"));
      } else {
        assert.match(starter.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/);
        assert.ok(starter.summary.trim(), starter.id);
        for (const item of [...starter.recordTypes, ...starter.actions]) {
          assert.notEqual(item.label, item.id, starter.id);
          assert.ok(item.description.trim(), starter.id + ": " + item.id);
        }
      }
    }
    assert.equal(typeof starter.title, "string", `${starter.id}: title`);
    assert.equal(typeof starter.task, "string", `${starter.id}: task`);
    assert.equal(typeof starter.summary, "string", `${starter.id}: summary`);
    assert.ok(Array.isArray(starter.recordTypes), `${starter.id}: recordTypes`);
    assert.ok(Array.isArray(starter.actions), `${starter.id}: actions`);
    assert.ok(Array.isArray(starter.accessProfiles), `${starter.id}: accessProfiles`);
    assert.ok(Array.isArray(starter.valuesKeys), `${starter.id}: valuesKeys`);
    assert.match(starter.download.path, /^content\/downloads\/[a-z0-9-]+-starter\.zip$/);
    assert.match(starter.download.sha256, /^[0-9a-f]{64}$/);
    assert.ok(starter.download.bytes > 100, `${starter.id}: download size`);
  }

  assert.doesNotMatch(JSON.stringify(catalogue), privateRepository);
});

test("person registers include examples with their PublicSchema selection", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const id of [
    "driver-licensing", "diplomatic-accreditation", "hunter-register",
    "identity-documents", "learner-records", "voter-registration",
  ]) {
    const row = catalogue.starters.find(starter => starter.id === id);
    assert.ok(!catalogue.marketplaceImport.promotedIds.includes(id), id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    assert.equal(row.includes.clients, true, id);
    assert.equal(row.includes.evidenceCompanion, id === "learner-records", id);
  }
});

test("standalone decision registers keep submission separate from direct reads", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const id of [
    "aircraft-register", "ship-register", "railway-registers",
    "aviation-obstacles", "cooling-towers", "reservoirs",
    "environmental-enforcement", "land-environmental-designations", "guarantees-of-origin",
    "central-credit-register", "registered-legal-instruments", "clinical-trials",
    "energy-performance-certificates", "property-valuations",
    "administrative-metadata-catalogue", "tax-regime-catalogue",
  ]) {
    const row = catalogue.starters.find(starter => starter.id === id);
    assert.ok(row.source.publicschema.selectionSha256, id);
    assert.equal(row.actions.length, 1, id);
    assert.equal(row.recordTypes.length, 1, id);
    const recorder = row.accessProfiles.find(profile => profile.id === "recorder");
    const reader = row.accessProfiles.find(profile => profile.id === "reader");
    assert.deepEqual(recorder.actions, [row.actions[0].id], id);
    assert.deepEqual(recorder.recordTypes, [], id);
    assert.deepEqual(reader.actions, [], id);
    assert.deepEqual(reader.recordTypes, [row.recordTypes[0].id], id);
  }
});

test("curated updates preserve the separate recording and reading roles", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const [id, actions] of Object.entries({
    "bank-account-register": 2,
    "public-disclosure-filings": 2,
    "medicine-shortages": 3,
    "public-funding-state-aid": 1,
    "water-bodies-and-monitoring-sites": 4,
    "geographic-reference": 3,
  })) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.ok(row.source.publicschema.selectionSha256, id);
    assert.equal(row.recordTypes.length, 1, id);
    assert.equal(row.actions.length, actions, id);
    assert.deepEqual(row.accessProfiles.find(p => p.id === "reader").actions, [], id);
    assert.equal(row.includes.clients, id !== "bank-account-register", id);
    assert.equal(row.includes.staffUi, id === "public-funding-state-aid", id);
    assert.equal(row.includes.statistics, id === "public-funding-state-aid", id);
  }
});

test("linked registers preserve coverage without granting Actions to readers", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const [id, [records, actions]] of Object.entries({
    "collateral-interests": [2, 4],
    "insolvency-and-inhibitions": [2, 5],
    "statistical-business-register": [2, 2],
    "food-business-establishments": [3, 3],
    "farmer-registry": [3, 5],
    "land-parcels": [3, 6],
    "medical-device-actors-certificates": [3, 3],
    "emas-register": [5, 4],
  })) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    assert.equal(row.recordTypes.length, records, id);
    assert.equal(row.actions.length, actions, id);
    const reader = row.accessProfiles.find(p => p.id === (id === "emas-register" ? "registry-checker" : "reader"));
    assert.deepEqual(reader.actions, [], id);
    assert.equal(row.includes.clients, ["farmer-registry", "land-parcels"].includes(id), id);
    if (id === "land-parcels") assert.ok(!reader.recordTypes.includes("tenure-holder"));
    if (id === "medical-device-actors-certificates") assert.ok(!reader.recordTypes.includes("supporting-document-filing"));
    for (const fields of Object.values(reader.readableFields)) {
      assert.ok(!fields.includes("register-uri"), id);
    }
  }
});

test("curated directories and preferences keep their distinct reader roles", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const [id, actions] of Object.entries({
    "programme-enrollment": 2,
    "industrial-property-rights": 2,
    "public-organizations": 2,
    "public-transport-stops": 0,
    "beneficial-ownership": 2,
    "vehicle-titles": 1,
    "donation-preferences-directives": 4,
    "contact-preferences": 4,
  })) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    assert.equal(row.actions.length, actions, id);
    const readers = row.accessProfiles.filter(p => p.id.endsWith("reader"));
    assert.ok(readers.length, id);
    for (const p of readers) assert.deepEqual(p.actions, [], id);
    if (id === "public-transport-stops") {
      const map = readers.find(p => p.id === "map-reader");
      const directory = readers.find(p => p.id === "directory-reader");
      assert.ok(map.readableFields.stop.includes("location"));
      assert.ok(!directory.readableFields.stop.includes("location"));
    }
    if (id === "donation-preferences-directives" || id === "contact-preferences") {
      assert.equal(readers.length, 2, id);
      assert.deepEqual(readers.map(p => p.recordTypes.length), [1, 1], id);
      assert.notEqual(readers[0].recordTypes[0], readers[1].recordTypes[0], id);
    }
  }
});

test("register-family collections cover every starter exactly once", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const collections = readJson("data/collections.json");
  const allowedKeys = [
    "key",
    "title",
    "description",
    "intent",
    "starterIds",
    "featuredStarter",
    "openFirst",
    "mainSiteUrl",
  ].sort();

  assert.equal(collections.length, 7);
  const assigned = [];
  for (const collection of collections) {
    assert.deepEqual(Object.keys(collection).sort(), allowedKeys, `${collection.key}: fields`);
    assert.match(collection.mainSiteUrl, /^https:\/\/registrystack\.org\/solutions\/[a-z0-9-]+\/$/);
    assert.ok(collection.starterIds.length > 0, `${collection.key}: starters`);
    if (collection.featuredStarter !== null) {
      assert.ok(collection.starterIds.includes(collection.featuredStarter));
    }
    for (const id of collection.openFirst) {
      assert.ok(collection.starterIds.includes(id), `${collection.key}: ${id}`);
    }
    assigned.push(...collection.starterIds);
  }

  assert.equal(assigned.length, 84);
  assert.equal(new Set(assigned).size, 84);
  assert.deepEqual(
    [...assigned].sort(),
    catalogue.starters.map(({ id }) => id).sort(),
  );
  assert.doesNotMatch(JSON.stringify(collections), privateRepository);
});

test("all 84 starters and three integration assets have complete public integrity metadata", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  const downloads = readJson("data/downloads.json");
  const starterIds = new Set(catalogue.starters.map(({ id }) => id));

  assert.equal(Object.keys(downloads).length, 87);
  assert.deepEqual(
    Object.keys(downloads).filter((id) => !starterIds.has(id)).sort(),
    ["dhis2-tracker", "odk-central", "opencrvs-event-search"],
  );

  for (const starter of catalogue.starters) {
    const download = downloads[starter.id];
    assert.ok(download, `${starter.id}: missing download metadata`);
    assert.equal(download.kind, "starter");
    assert.equal(download.assetPath, starter.download.path);
    assert.ok(!Object.hasOwn(download, "url"), `${starter.id}: public URL`);
    assert.equal(download.sha256, starter.download.sha256);
    assert.equal(download.bytes, starter.download.bytes);
    assert.equal(download.source.breg.version, starter.source.breg.version);
  }

  for (const [id, download] of Object.entries(downloads)) {
    assert.match(download.assetPath, /^content\/downloads\/[a-z0-9-]+\.zip$/);
    assert.ok(!Object.hasOwn(download, "url"), `${id}: public URL`);
    assert.match(download.sha256, /^[0-9a-f]{64}$/, `${id}: checksum metadata`);
    assert.ok(download.bytes > 100, `${id}: byte count metadata`);
  }

  assert.equal(downloads["professional-licensing"].format, "Native BReg project");
  assert.ok(!downloads["professional-licensing"].upstreamSha256);
  assert.doesNotMatch(JSON.stringify(downloads), privateRepository);
});

test("private archives and filesystem metadata are absent from the built site", () => {
  const publicDownloads = new URL("../public/downloads", import.meta.url);
  const dist = new URL("../dist", import.meta.url);
  assert.ok(!existsSync(publicDownloads), "public/downloads must not exist");
  assert.ok(existsSync(dist), "build output must exist before the complete test run");

  const files = readdirSync(dist, { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (!file.isFile()) continue;
    assert.ok(!file.name.endsWith(".zip"), `published ZIP: ${file.name}`);
    const path = join(file.parentPath, file.name);
    const contents = readFileSync(path, "utf8");
    assert.doesNotMatch(contents, /content\/downloads|"assetPath"/);
  }
  assert.ok(!existsSync(new URL("../dist/downloads", import.meta.url)));
});

test("linked registers distinguish direct reads from related animal data", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const [id, links] of Object.entries({
    "alerts-watchlist": 0,
    "criminal-records": 0,
    "planning-register": 2,
    "forestry-register": 1,
    "qualification-specifications": 3,
    "companion-animals": 5,
    "livestock-movement": 2,
    "seed-certification": 2,
  })) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    const fields = row.recordTypes.flatMap(record => record.fields);
    assert.equal(fields.filter(field => field.type === "reference").length, links, id);
    for (const profile of row.accessProfiles) {
      assert.ok(!Object.values(profile.readableFields).flat().includes("register-uri"), id);
    }
    if (id === "companion-animals") {
      const finder = row.accessProfiles.find(profile => profile.id === "finder");
      assert.deepEqual(finder.recordTypes, ["microchip"]);
      assert.deepEqual(finder.readableFields.microchip, ["microchip-number"]);
    }
  }
});

test("registration and oversight packs restrict each reader to the correct records", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const [id, links] of Object.entries({
    "social-insurance-contributors": 3,
    "financial-services-register": 6,
    "rented-housing-registration": 7,
    "immigration-status": 3,
    "radiation-protection": 1,
  })) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    const fields = row.recordTypes.flatMap(record => record.fields);
    assert.equal(fields.filter(field => field.type === "reference").length, links, id);
    const reader = row.accessProfiles.find(profile => profile.id === "reader");
    assert.deepEqual(reader.actions, []);
    for (const profile of row.accessProfiles) {
      assert.ok(!Object.values(profile.readableFields).flat().includes("register-uri"), id);
    }
    if (id === "radiation-protection") {
      assert.ok(!reader.recordTypes.includes("personal-dose-record"));
      const dose = row.accessProfiles.find(profile => profile.id === "dose-reader");
      assert.deepEqual(dose.recordTypes, ["personal-dose-record"]);
    }
    if (id === "immigration-status") assert.ok(!reader.recordTypes.includes("person"));
  }
});

test("Evidence projects disclose the exact register lookup and separately scoped related reads", () => {
  const catalogue = readJson("data/starter-catalogue.json");
  for (const id of [
    "animal-health-status",
    "education-institutions",
    "representation-mandates",
    "supplier-prequalification",
    "business-register",
    "environmental-permits",
    "plant-protection-products"
  ]) {
    const row = catalogue.starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    assert.ok(row.includes.evidenceCompanion && row.includes.modules, id);
    const profile = row.accessProfiles.find(item => item.id === "evidence-source");
    assert.deepEqual(profile.actions, [], id);
    assert.deepEqual(profile.requiredPurposes, [id + "-evidence-verification"], id);
    assert.equal(profile.recordTypes.length, id === "supplier-prequalification" ? 3 : 1, id);
    const stored = row.recordTypes.find(type => type.id === profile.recordTypes[0]);
    const listed = new Set(stored.fields.map(field => field.id));
    assert.ok(profile.readableFields[stored.id].length > 0, id);
    assert.ok(profile.readableFields[stored.id].every(field => listed.has(field)), id);
    assert.ok(!profile.readableFields[stored.id].includes("evaluation-date"), id);
    if (id === "supplier-prequalification") {
      assert.deepEqual(profile.readableFields.assessment, ["supplier"]);
      assert.deepEqual(profile.readableFields["supplier-standing"], ["supplier"]);
    }
  }
});

test("population and facility projects distinguish permissions, records and optional services", () => {
  const { starters } = readJson("data/starter-catalogue.json");
  for (const id of ["health-facilities", "population-register"]) {
    const row = starters.find(item => item.id === id);
    assert.match(row.source.publicschema.selectionSha256, /^[0-9a-f]{64}$/, id);
    assert.ok(row.includes.evidenceCompanion && row.includes.clients);
    assert.equal(row.includes.staffUi, id === "health-facilities");
    assert.equal(row.includes.modules, id === "health-facilities");
    const profiles = Object.fromEntries(row.accessProfiles.map(p => [p.id, p]));
    if (id === "health-facilities") {
      assert.deepEqual(profiles["evidence-source"].recordTypes, ["facility-authorization"]);
      assert.ok(!profiles.reader.recordTypes.includes("supporting-document-filing"));
    } else {
      assert.equal(row.recordTypes.length, 5);
      assert.equal(row.actions.length, 19);
      assert.ok(!profiles.self && !profiles["source-intake"]);
      for (const name of ["esignet-source", "evidence-adult-source", "evidence-residence-source"]) {
        assert.deepEqual(profiles[name].recordTypes, ["person"]);
        assert.deepEqual(profiles[name].actions, []);
      }
    }
  }
});
