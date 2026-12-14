import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { reviewedProjectIds, verifyCatalogueMetadata } from "./verify-catalogue.mjs";
import { verifyArchive } from "./verify-downloads.mjs";

const siteRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const dataPath = name => join(siteRoot, "data", name + ".json");
const readData = async name => JSON.parse(await readFile(dataPath(name), "utf8"));

const formerId = "social-registry";
const enrollmentId = "programme-enrollment";
const formerSha256 = "b019128256277bc2ad7ad8be4af99995933bacb22ede327e1db002cecc6fa149";

function promoteEnrollment({ catalogue, downloads, collections }, incoming, requested) {
  const former = catalogue.starters.find(row => row.id === formerId);
  if (former && !requested.includes(enrollmentId)) return;
  assert.ok(!incoming.starters.some(row => row.id === formerId), formerId + ": ambiguous export");
  if (!former) return;
  assert.equal(former.format, "template", formerId + ": expected the published template");
  assert.equal(former.download.sha256, formerSha256, formerId + ": unexpected catalogue checksum");
  assert.equal(downloads[formerId]?.sha256, formerSha256, formerId + ": unexpected download checksum");
  assert.ok(!downloads[enrollmentId], enrollmentId + ": duplicate download");
  assert.ok(incoming.starters.some(row => row.id === enrollmentId && row.format === "project"),
    enrollmentId + ": promotion requires a native project");

  // Only the reviewed replacement is allowed to change a catalogue key.
  // The selection list already includes enrollment. Consume the rename once
  // so a repeated request still fails the duplicate promotion check.
  requested.splice(requested.indexOf(enrollmentId), 1);
  former.id = enrollmentId;
  delete downloads[formerId];
  for (const collection of collections) {
    for (const field of ["starterIds", "openFirst"]) {
      if (collection[field]) collection[field] = collection[field].map(id => id === formerId ? enrollmentId : id);
    }
  }
}

export function mergeProjects({ catalogue, downloads, collections }, bytes, projectCatalogueSha256, promote) {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), projectCatalogueSha256,
    "Export checksum mismatch. Check the reviewed catalogue.json and its SHA-256.");
  const incoming = JSON.parse(bytes);
  assert.equal(incoming.schemaVersion, 3, "Expected a version 3 starter export");
  assert.deepEqual(incoming.source, { catalogueVersion: 1 });
  const requested = promote === undefined ? [] : promote.split(",");
  assert.ok(!requested.includes(formerId), formerId + ": promote programme-enrollment instead");
  promoteEnrollment({ catalogue, downloads, collections }, incoming, requested);
  reviewedProjectIds(catalogue, requested);
  // Only a reviewed change to the selection list can retire a conversion.
  // Verification below still requires the exact pins and a selection checksum.
  const selected = reviewedProjectIds(catalogue, []);
  const previous = (catalogue.marketplaceImport.promotedIds ?? []).filter(id => !selected.has(id));
  const promotedIds = [...new Set([...previous, ...requested])].sort();
  const projectIds = reviewedProjectIds(catalogue, promotedIds);
  const projects = new Map();
  const seen = new Set();
  for (const row of incoming.starters) {
    assert.ok(!seen.has(row.id), row.id + ": duplicate export ID");
    seen.add(row.id);
    if (row.format === "template") continue;
    assert.equal(row.format, "project", row.id + ": unexpected starter format");
    assert.ok(projectIds.has(row.id), row.id + ": unexpected project");
    assert.equal(row.download.path, `downloads/${row.id}-starter.zip`, row.id + ": export path");
    projects.set(row.id, row);
  }
  assert.deepEqual(new Set(projects.keys()), projectIds, "Export must include every reviewed project");

  const templateAssetPin = catalogue.marketplaceImport.templateAssetPin ?? catalogue.marketplaceImport.assetPin;
  catalogue.starters = catalogue.starters.map(starter => {
    const { id } = starter;
    const project = projects.get(id);
    if (!project) {
      // The published templates have their own reviewed bytes and metadata.
      return catalogue.schemaVersion === 2
        ? { ...starter, format: "template", source: catalogue.source }
        : starter;
    }
    const assetPath = "content/" + project.download.path;
    const { breg, publicschema } = project.source;
    downloads[id] = {
      kind: "starter",
      assetPath,
      sha256: project.download.sha256,
      bytes: project.download.bytes,
      source: { kind: "Native BReg project export", catalogueSha256: projectCatalogueSha256, breg, publicschema },
      format: "Native BReg project",
      nativeUse: `Extract the archive and open ${id}-starter/README.md. Run its checks with Registry Stack ${breg.version} from the directory containing registry.yaml.`,
    };
    return { ...project, download: { ...project.download, path: assetPath } };
  });
  catalogue.schemaVersion = incoming.schemaVersion;
  catalogue.source = incoming.source;
  catalogue.marketplaceImport = { projectCatalogueSha256 };
  if (catalogue.starters.some(row => row.format === "template")) {
    catalogue.marketplaceImport.templateAssetPin = templateAssetPin;
  }
  if (promotedIds.length) catalogue.marketplaceImport.promotedIds = promotedIds;
  verifyCatalogueMetadata({ catalogue, collections, downloads });
  return projects;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { "export-root": { type: "string" }, "catalogue-sha256": { type: "string" }, promote: { type: "string", multiple: true } },
  });
  const exportRoot = values["export-root"];
  const projectCatalogueSha256 = values["catalogue-sha256"];
  assert.ok(exportRoot && projectCatalogueSha256,
    "Usage: node scripts/sync-starters.mjs --export-root DIR --catalogue-sha256 SHA256 [--promote ID,ID,...]");

  const bytes = await readFile(join(exportRoot, "catalogue.json"));
  const catalogue = await readData("starter-catalogue");
  const downloads = await readData("downloads");
  const collections = await readData("collections");
  const former = downloads[formerId];
  const projects = mergeProjects({ catalogue, downloads, collections }, bytes, projectCatalogueSha256, values.promote?.join(","));

  // Validate all incoming and retained archives before changing any local file.
  const updates = new Map();
  const starters = new Map(catalogue.starters.map(row => [row.id, row]));
  for (const [id, entry] of Object.entries(downloads)) {
    const project = projects.get(id);
    const destination = join(siteRoot, entry.assetPath);
    const archive = await readFile(project ? join(exportRoot, project.download.path) : destination);
    verifyArchive(id, entry, starters.get(id), archive);
    if (project) updates.set(destination, archive);
  }
  const retiring = former && !downloads[formerId];
  if (retiring) {
    assert.equal(former.assetPath, "content/downloads/social-registry-starter.zip");
    const archive = await readFile(join(siteRoot, former.assetPath));
    assert.equal(createHash("sha256").update(archive).digest("hex"), formerSha256,
      formerId + ": refusing to retire an unverified archive");
  }
  for (const [destination, archive] of updates) await writeFile(destination, archive);
  for (const [name, data] of [["starter-catalogue", catalogue], ["downloads", downloads]]) {
    await writeFile(dataPath(name), JSON.stringify(data, null, 2) + "\n");
  }
  if (retiring) {
    await writeFile(dataPath("collections"), JSON.stringify(collections, null, 2) + "\n");
    // Keep the exact old bytes outside the flat inventory in an ignored, unique directory.
    const folder = await mkdtemp(join(siteRoot, "content/downloads/retired-"));
    await rename(join(siteRoot, former.assetPath), join(folder, "social-registry-starter.zip"));
  }
  console.log(`Imported ${updates.size} native projects. Preserved all remaining archives and collection memberships.`);
}
