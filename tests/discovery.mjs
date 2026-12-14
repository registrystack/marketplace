import assert from "node:assert/strict";

export async function checkDiscovery(page, origin) {
  const search = page.getByLabel("Search free packs");
  const status = page.locator("#mp-search-status");
  const results = page.locator("[data-free-pack]:visible a[data-pack]");
  const starter = page.locator('[data-filter="starter"]');
  const focused = locator => locator.evaluate(node => node === document.activeElement);
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 768 });
    await page.goto(origin + "/");
    assert.ok((await search.boundingBox()).y < 640, "search on first screen");
    const firstTop = (await results.first().boundingBox()).y;
    assert.ok(firstTop < 640, `First starter at ${firstTop}px for viewport width ${width}`);
    if (width === 320) {
      // A wider fallback font can wrap both the heading and the search controls.
      const style = await page.addStyleTag({
        content: ".mp-nav a, .mp-hero h1, .mp-hero-lead, .mp-search-feedback * { font-family: monospace !important; letter-spacing: 1px !important; }",
      });
      const top = (await results.first().boundingBox()).y;
      assert.ok(top < 640, `First starter at ${top}px with wider text`);
      await style.evaluate(element => element.remove());
    }
    const browse = page.locator(".mp-collection-browse");
    await browse.locator("summary").press("Space");
    assert.equal(await browse.getByRole("link").count(), 7);
    await search.fill("Staff UI configuration");
    assert.ok(await page.locator('[data-free-pack="health-facilities"]').isVisible());
    assert.equal(await page.locator('[data-free-pack="programme-enrollment"]').isVisible(), false);
    await search.fill("transport stops");
    assert.ok((await results.first().boundingBox()).y < 768, "first matching title in view");
    assert.equal(await page.locator("#mp-premium-section").isVisible(), false);
    assert.equal(await page.locator(".mp-collection-browse").isVisible(), false);
    await search.fill("no such pack here");
    assert.match(await status.innerText(), /No packs/);
    assert.ok((await status.boundingBox()).y < 768);
    await page.getByRole("button", { name: "Clear search" }).click();
    assert.ok(await focused(search));
    assert.equal(await browse.getByRole("link").count(), 7);
    await browse.locator("summary").press("Space");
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
    assert.ok(await focused(results.nth(1)));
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
