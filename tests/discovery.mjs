import assert from "node:assert/strict";

export async function checkDiscovery(page, origin) {
  const search = page.getByLabel("Search free packs");
  const status = page.locator("#mp-search-status");
  const results = page.locator("[data-free-pack]:visible a[data-pack]");
  const starter = page.locator('[data-filter="starter"]');
  const focused = locator => locator.evaluate(node => node === document.activeElement);
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 768 });
    await page.goto(origin + "/");
    await page.getByRole("link", { name: "Explore free packs" }).click();
    await search.fill("no such pack here");
    assert.match(await status.innerText(), /No packs/);
    assert.ok((await status.boundingBox()).y < 768);
    await page.getByRole("button", { name: "Clear search" }).click();
    assert.ok(await focused(search));
    await search.fill("social registry");
    assert.equal(await results.count(), 1);
    assert.ok(await page.locator(".mp-legacy-hint").isVisible());
    await starter.click();
    await search.fill("transport");
    assert.ok(await focused(search));
    assert.equal(await results.count(), 2);
    assert.match(await status.innerText(), /2 matching/);
    assert.ok(!page.url().includes("transport"));
    if (width === 320) await search.press("Enter");
    else await page.getByRole("button", { name: "Jump to results" }).click();
    const first = results.first();
    assert.ok(await focused(first));
    const position = (await first.boundingBox()).y;
    if (width === 320) await page.keyboard.press("Enter");
    else await first.click();
    await page.waitForURL("**/packs/public-transport-stops/");
    if (width === 320) await page.reload();
    await page.goBack();
    await page.waitForFunction(() => document.activeElement?.dataset.pack === "public-transport-stops");
    assert.ok(await focused(first));
    assert.ok(Math.abs((await first.boundingBox()).y - position) < 3);
    assert.equal(await search.inputValue(), "transport");
    assert.equal(await starter.getAttribute("aria-pressed"), "true");
    assert.equal(await results.count(), 2);
    assert.match(await status.innerText(), /2 matching/);
    await page.keyboard.press("Tab");
    assert.ok(await focused(page.locator("[data-free-pack]:visible [data-publicschema]").first()));
    if (width === 320) {
      for (const [id, role] of [["companion-animals", "finder"], ["land-parcels", "reader"]]) {
        await page.goto(origin + "/packs/" + id + "/");
        const summary = page.locator('[data-profile="' + role + '"] > summary');
        const title = await summary.getByRole("heading").boundingBox();
        const note = await summary.locator("span").boundingBox();
        assert.ok(title.y + title.height <= note.y, role + " must fit above the explanation");
      }
    }
  }
}
