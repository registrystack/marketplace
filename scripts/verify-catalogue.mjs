import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const defaultSiteRoot = dirname(dirname(scriptPath));
const privateRepository =
  /github\.com[/:]registrystack\/(?:registry-studio|breg-registry-starters)/i;
const sha256Pattern = /^[0-9a-f]{64}$/;
const starterIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const textExtensions = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".map",
  ".txt",
  ".xml",
]);

const templateSource = {
  catalogueVersion: 1,
  breg: {
    repository: "https://github.com/registrystack/registry-stack.git",
    revision: "bae18995d0f00eba35d7b96629a56e051ac3d0df",
    version: "0.44.0",
  },
  publicschema: {
    repository: "https://github.com/PublicSchema/publicschema.org",
    revision: "e5cfbbc0161e4d2c802d1acd752ec193253f7820",
    version: "0.3.0",
    license: "CC-BY-4.0",
  },
};

const expectedAssetPin = {
  catalogueSha256: "6e769c8c0e681a49b48fcbe6bf43436759b991d2c8e57111d31ff4e8f020a199",
  assetSetTreeSha256: "2190edb25bb846ece5748af91fe1a7c8b2cd2d06d1a052e5b69a9893878fe712",
  starterCount: 84,
};

const selectionIds = new Set([
  "address-building-register", "administrative-metadata-catalogue", "aircraft-register",
  "alerts-watchlist", "animal-breeding-organisations", "animal-health-status",
  "aquaculture-register", "aviation-obstacles", "bank-account-register",
  "beneficial-ownership", "business-register", "central-credit-register",
  "clinical-trials", "collateral-interests", "companion-animals",
  "contact-preferences", "cooling-towers", "criminal-records",
  "customs-trader-authorisations", "diplomatic-accreditation", "donation-preferences-directives",
  "driver-licensing", "education-institutions", "emas-register",
  "energy-performance-certificates", "energy-provider-registrations", "environmental-enforcement",
  "environmental-permits", "farmer-registry", "financial-services-register",
  "food-business-establishments", "food-feed-authorisations", "forestry-register",
  "geographic-reference", "guarantees-of-origin", "health-facilities",
  "hunter-register", "identity-documents", "immigration-sponsor-licences",
  "immigration-status", "industrial-property-rights", "insolvency-and-inhibitions",
  "land-environmental-designations", "land-parcels", "learner-records",
  "livestock-movement", "medical-device-actors-certificates", "medicine-shortages",
  "mining-cadastre", "pharmaceutical-operator-licensing", "planning-register",
  "plant-protection-products", "population-register", "premises-licences",
  "professional-licensing", "programme-enrollment", "property-valuations",
  "public-disclosure-filings", "public-funding-state-aid", "public-organizations",
  "public-transport-stops", "qualification-specifications", "radiation-protection",
  "railway-registers", "registered-legal-instruments", "rented-housing-registration",
  "representation-mandates", "reservoirs", "road-transport-licensing",
  "seed-certification", "ship-register", "social-insurance-contributors",
  "spectrum-assignments", "statistical-business-register", "statutory-organization-listings",
  "supplier-prequalification", "tax-regime-catalogue", "taxpayer-registration",
  "trade-authorizations", "trusted-lists", "vehicle-titles",
  "voter-registration", "water-bodies-and-monitoring-sites",
]);

export function reviewedProjectIds(catalogue, promotedIds = catalogue.marketplaceImport.promotedIds ?? []) {
  assert.ok(Array.isArray(promotedIds), "Expected a list of reviewed promotions");
  const starterIds = new Set(catalogue.starters.map(row => row.id));
  const ids = new Set(selectionIds);
  for (const id of promotedIds) {
    assert.ok(starterIds.has(id), id + ": unknown starter promotion");
    assert.ok(!ids.has(id), id + ": duplicate or pilot promotion");
    ids.add(id);
  }
  return ids;
}

const projectSource = {
  catalogueVersion: 1,
  breg: {
    repository: templateSource.breg.repository,
    revision: "c8d81624248168d0beb1758cbf89cac76bba3887",
    version: "0.59.0",
  },
  publicschema: {
    ...templateSource.publicschema,
    revision: "af10377ab57a416b07e93cc8277764895e974689",
  },
};

const expectedIntegrationSources = {
  "dhis2-tracker": {
    repository: "https://github.com/registrystack/registry-stack",
    revision: "3e3c10d27436ba303dd5ca53e8bd1d7f16bba15f",
    path: "products/evidence/source-recipes/dhis2-tracker",
  },
  "opencrvs-event-search": {
    repository: "https://github.com/registrystack/registry-stack",
    revision: "3e3c10d27436ba303dd5ca53e8bd1d7f16bba15f",
    path: "products/evidence/source-recipes/opencrvs-event-search",
  },
  "odk-central": {
    repository: "https://github.com/registrystack/registry-stack",
    revision: "3e3c10d27436ba303dd5ca53e8bd1d7f16bba15f",
    path: "products/adapter/packs/odk-central",
  },
};

const expectedIntegrationPaths = {
  "dhis2-tracker": "content/downloads/dhis2-tracker-source-recipe.zip",
  "opencrvs-event-search":
    "content/downloads/opencrvs-event-search-source-recipe.zip",
  "odk-central": "content/downloads/odk-central-adapter-pack.zip",
};

function assertMetadataEntry(id, entry, expectedPath) {
  assert.ok(!Object.hasOwn(entry, "url"), `${id}: public download URL must be absent`);
  assert.equal(entry.assetPath, expectedPath, `${id}: private asset path mismatch`);
  assert.match(entry.sha256 ?? "", sha256Pattern, `${id}: invalid checksum`);
  assert.ok(Number.isSafeInteger(entry.bytes) && entry.bytes > 100, `${id}: invalid byte count`);
  assert.equal(typeof entry.format, "string", `${id}: missing format`);
  assert.ok(entry.format.length > 0, `${id}: empty format`);
  assert.equal(typeof entry.nativeUse, "string", `${id}: missing native-use instructions`);
  assert.ok(entry.nativeUse.length > 0, `${id}: empty native-use instructions`);
}

export function verifyCatalogueMetadata({ catalogue, collections, downloads }) {
  assert.equal(catalogue.schemaVersion, 3, "starter catalogue schema version");
  assert.deepEqual(catalogue.source, { catalogueVersion: 1 });
  const { templateAssetPin, projectCatalogueSha256 } = catalogue.marketplaceImport;
  assert.match(projectCatalogueSha256, sha256Pattern, "project export checksum");

  assert.equal(catalogue.starters.length, 83, "starter catalogue must contain 83 starters");
  const starterById = new Map();
  const projectIds = reviewedProjectIds(catalogue);
  for (const starter of catalogue.starters) {
    assert.match(starter.id ?? "", starterIdPattern, "invalid starter id");
    assert.ok(!starterById.has(starter.id), `${starter.id}: duplicate starter id`);
    starterById.set(starter.id, starter);
    const project = projectIds.has(starter.id);
    assert.equal(starter.format, project ? "project" : "template", starter.id + ": starter format");
    if (project) {
      let publicschema = templateSource.publicschema;
      if (selectionIds.has(starter.id)) {
        const { selectionSha256 } = starter.source.publicschema;
        assert.match(selectionSha256 ?? "", sha256Pattern, starter.id + ": PublicSchema selection");
        publicschema = { ...projectSource.publicschema, selectionSha256 };
      }
      assert.deepEqual(starter.source, { ...projectSource, publicschema }, starter.id + ": project provenance");
      assert.deepEqual(starter.valuesKeys, [], starter.id + ": projects have no template values");
    } else {
      assert.deepEqual(starter.source, templateSource, starter.id + ": template provenance");
    }
    assert.match(starter.download.sha256 ?? "", sha256Pattern, `${starter.id}: invalid catalogue checksum`);
    assert.ok(
      Number.isSafeInteger(starter.download.bytes) && starter.download.bytes > 100,
      `${starter.id}: invalid catalogue byte count`,
    );
    assert.equal(
      starter.download.path,
      `content/downloads/${starter.id}-starter.zip`,
      `${starter.id}: catalogue private asset path mismatch`,
    );
  }
  const hasTemplates = catalogue.starters.some(row => row.format === "template");
  assert.deepEqual(templateAssetPin, hasTemplates ? expectedAssetPin : undefined, "template asset identity");
  assert.equal(starterById.size, 83, "starter catalogue must contain 83 unique ids");

  for (const id of projectIds) assert.ok(starterById.has(id), id + ": missing native project");
  assert.notEqual(starterById.has("social-registry"), starterById.has("programme-enrollment"),
    "expected exactly one programme enrollment listing");
  assert.ok(!projectIds.has("social-registry"), "the native enrollment project must use programme-enrollment");
  assert.equal(starterById.has("programme-enrollment"), projectIds.has("programme-enrollment"),
    "programme-enrollment requires an explicit project promotion");
  for (const collection of collections) {
    for (const id of collection.openFirst ?? []) {
      assert.ok(collection.starterIds.includes(id), id + ": unknown openFirst membership");
    }
  }

  assert.equal(collections.length, 7, "collections must contain seven register families");
  const memberships = collections.flatMap((collection) => collection.starterIds);
  assert.equal(
    memberships.length,
    83,
    "collection memberships must contain every starter exactly once",
  );
  assert.equal(
    new Set(memberships).size,
    83,
    "collection memberships must contain every starter exactly once",
  );
  assert.deepEqual(
    [...memberships].sort(),
    [...starterById.keys()].sort(),
    "collection memberships must contain every starter exactly once",
  );

  const downloadIds = Object.keys(downloads);
  assert.equal(downloadIds.length, 86, "downloads metadata must describe 86 free assets");
  const integrationIds = downloadIds.filter((id) => !starterById.has(id)).sort();
  assert.deepEqual(
    integrationIds,
    Object.keys(expectedIntegrationSources).sort(),
    "downloads metadata must preserve exactly the three integration assets",
  );

  const expectedStarterSource = {
    kind: "Registry Studio pinned starter catalogue export",
    catalogueSha256: expectedAssetPin.catalogueSha256,
    assetSetTreeSha256: expectedAssetPin.assetSetTreeSha256,
    breg: templateSource.breg,
    publicschema: templateSource.publicschema,
  };
  for (const [id, entry] of Object.entries(downloads)) {
    const starter = starterById.get(id);
    if (starter) {
      assertMetadataEntry(id, entry, `content/downloads/${id}-starter.zip`);
      assert.equal(entry.kind, "starter", `${id}: download kind`);
      const expectedSource = starter.format === "project" ? {
        kind: "Native BReg project export",
        catalogueSha256: projectCatalogueSha256,
        breg: starter.source.breg,
        publicschema: starter.source.publicschema,
      } : expectedStarterSource;
      assert.deepEqual(entry.source, expectedSource, `${id}: source provenance mismatch`);
      assert.equal(entry.assetPath, starter.download.path, `${id}: catalogue asset path mismatch`);
      assert.equal(entry.sha256, starter.download.sha256, `${id}: catalogue checksum mismatch`);
      assert.equal(entry.bytes, starter.download.bytes, `${id}: catalogue byte count mismatch`);
    } else {
      assertMetadataEntry(id, entry, expectedIntegrationPaths[id]);
      assert.deepEqual(
        entry.source,
        expectedIntegrationSources[id],
        `${id}: source provenance mismatch`,
      );
    }
  }

  const publicMetadata = JSON.stringify({ catalogue, collections, downloads });
  assert.doesNotMatch(
    publicMetadata,
    privateRepository,
    "catalogue metadata contains a private repository pointer",
  );
}

export function verifyPublishedArtifacts(files) {
  for (const [path, contents] of files) {
    const normalizedPath = path.replaceAll("\\", "/");
    assert.ok(!normalizedPath.toLowerCase().endsWith(".zip"), `published ZIP: ${path}`);
    assert.ok(
      !normalizedPath.startsWith("downloads/"),
      `built site must not contain a direct downloads route: ${path}`,
    );
    if (!textExtensions.has(extname(normalizedPath).toLowerCase())) continue;
    const text = Buffer.isBuffer(contents) ? contents.toString("utf8") : contents;
    assert.doesNotMatch(text, privateRepository, `${path}: private repository pointer`);
    assert.doesNotMatch(text, /content\/downloads|"assetPath"/, `${path}: private asset path`);
  }
}

function readPublishedArtifacts(directory) {
  const files = new Map();
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        visit(path);
      } else if (entry.isFile()) {
        files.set(relative(directory, path), readFileSync(path));
      }
    }
  };
  visit(directory);
  return files;
}

export function verifyCatalogue(siteRoot = defaultSiteRoot) {
  const readJson = (path) => JSON.parse(readFileSync(join(siteRoot, path), "utf8"));
  verifyCatalogueMetadata({
    catalogue: readJson("data/starter-catalogue.json"),
    collections: readJson("data/collections.json"),
    downloads: readJson("data/downloads.json"),
  });
  verifyPublishedArtifacts(readPublishedArtifacts(join(siteRoot, "dist")));
}

if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  verifyCatalogue();
  console.log(
    "Verified public catalogue metadata for 83 starters, 7 family collections, and 86 integrity-pinned downloads; built output contains no private paths, repository pointers, or ZIPs.",
  );
}
