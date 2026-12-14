import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';

// All canonical hosts below are intercepted. No production service receives a request.
const output = mkdtempSync(join(tmpdir(), 'marketplace-funnel-'));
execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', output], {
  env: { ...process.env, PUBLIC_SHARED_TRACKING_ENABLED: 'false', PUBLIC_STARTER_REQUEST_ENDPOINT: 'https://forms.example.test/form/submit?formId=1&privacy=kiosk', PUBLIC_UMAMI_WEBSITE_ID: '00000000-0000-4000-8000-000000000001', PUBLIC_UMAMI_SCRIPT_SRC: 'https://stats.example.test/script.js' },
  stdio: 'pipe',
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  const submissions = [];
  const unexpected = [];
  let failRequest = true;
  let bridgeRequests = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'https://marketplace.registrystack.org') {
      const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
      return route.fulfill({ body: readFileSync(join(output, path)), contentType: types[extname(path)] || 'text/plain' });
    }
    if (url.origin === 'https://stats.example.test') return route.fulfill({ contentType: 'text/javascript', body: 'window.__analytics=[];window.umami={track:(name,data)=>window.__analytics.push({name,data})};' });
    if (url.origin === 'https://fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
    if (url.origin === 'https://registrystack.org' && url.pathname === '/tracking-bridge/') {
      bridgeRequests++;
      return route.fulfill({ contentType: 'text/html', body: `<script>addEventListener('message',event=>{const request=event.data;if(request.protocol!=='registrystack-tracking'||request.version!==2)return;event.source.postMessage({protocol:request.protocol,version:2,id:request.id,ok:true,state:{choice:'rejected',generation:'00000000-0000-4000-8000-000000000002',expiresAt:Date.now()+86400000,revision:1}},event.origin)});</script>` });
    }
    if (url.origin === 'https://forms.example.test') {
      const data = new URLSearchParams(request.postData());
      submissions.push(data);
      const results = Object.fromEntries([...data].filter(([key]) => key.startsWith('mauticform[') && !['mauticform[formId]', 'mauticform[website]'].includes(key)).map(([key, value]) => [key.slice(11, -1), value]));
      return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': 'https://marketplace.registrystack.org' }, body: JSON.stringify(failRequest ? { success: 0 } : { success: 1, results }) });
    }
    unexpected.push(url.origin);
    return route.abort();
  });
  await page.goto('https://marketplace.registrystack.org/packs/professional-licensing/?secret=not-for-analytics');
  await page.waitForFunction(() => Boolean(window.umami));
  await page.locator('[data-request-access]').click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByLabel('Email address').fill('reader@example.test');
  assert.equal(await dialog.getByRole('textbox').count(), 1);
  await dialog.getByText('Add context (optional)', { exact: true }).press('Space');
  assert.equal(await dialog.getByRole('textbox').count(), 4);
  await dialog.getByLabel('Organization').fill('Example institution');
  await dialog.getByLabel('What are you trying to do?').fill('Synthetic test context');
  await dialog.getByRole('button', { name: 'Send request', exact: true }).click();
  await dialog.locator('[data-pack-request-error]').waitFor({ state: 'visible' });
  assert.equal(await dialog.getByLabel('Email address').inputValue(), 'reader@example.test');
  assert.equal(await dialog.getByLabel('Organization').inputValue(), 'Example institution');
  assert.equal(await dialog.getByLabel('What are you trying to do?').inputValue(), 'Synthetic test context');
  assert.equal(await page.evaluate(() => window.__analytics.filter(event => event.data.action === 'request_submitted').length), 0);
  failRequest = false;
  await dialog.getByRole('button', { name: 'Send request', exact: true }).click();
  await dialog.locator('[data-pack-request-success]').waitFor({ state: 'visible' });
  const checkReceipt = async title => {
    const receipt = dialog.locator('[data-pack-request-success]');
    await receipt.waitFor({ state: 'visible' });
    assert.ok((await receipt.innerText()).includes(title));
    assert.match(await receipt.innerText(), /reply by email/);
    assert.ok(await receipt.evaluate(node => node === document.activeElement));
    assert.equal(await dialog.getByRole('textbox').count(), 0);
    assert.equal(await dialog.getByRole('button', { name: 'Send request' }).count(), 0);
    const trigger = page.getByRole('link', { name: 'Request free access', exact: true });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate(node => node === document.activeElement));
    await trigger.press('Enter');
    assert.ok(await receipt.evaluate(node => node === document.activeElement));
    await dialog.getByRole('button', { name: 'Done' }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  const events = await page.evaluate(() => window.__analytics);
  assert.deepEqual(events.map(event => event.data.action), ['download_intent', 'request_submitted']);
  for (const event of events) {
    assert.equal(event.data.pack, 'professional-licensing');
    assert.equal(event.data.source_path, '/packs/professional-licensing/');
    assert.doesNotMatch(JSON.stringify(event), /reader@|Synthetic test|Example institution|secret/);
  }
  await checkReceipt('Professional licensing');
  assert.equal(submissions.length, 2);
  assert.ok(submissions.every(data => !data.has('mautic_device_id')));
  assert.equal(submissions[1].get('mauticform[source_page]'), 'https://marketplace.registrystack.org/packs/professional-licensing/');
  const { starters } = JSON.parse(readFileSync('data/starter-catalogue.json', 'utf8'));
  const enrollment = starters.find(s => s.id === 'programme-enrollment') ?? starters.find(s => s.id === 'social-registry');
  const canonical = 'https://marketplace.registrystack.org/packs/' + enrollment.id + '/';
  await page.goto('https://marketplace.registrystack.org/packs/social-registry/');
  await page.waitForURL(canonical);
  await page.locator('[data-request-access]').click();
  await dialog.getByLabel('Email address').fill('reader@example.test');
  await dialog.getByRole('button', { name: 'Send request', exact: true }).click();
  await dialog.locator('[data-pack-request-success]').waitFor({ state: 'visible' });
  assert.equal(submissions.length, 3);
  assert.equal(submissions[2].get('mauticform[starter_id]'), enrollment.id);
  assert.equal(submissions[2].get('mauticform[request_context]'), enrollment.title);
  assert.equal(submissions[2].get('mauticform[source_page]'), canonical);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const section of ['packs', 'studio']) {
    await page.goto('https://marketplace.registrystack.org/' + section + '/' + enrollment.id + '/');
    const before = submissions.length;
    await page.getByRole('link', { name: 'Request free access', exact: true }).press('Enter');
    const email = dialog.getByLabel('Email address');
    assert.ok(await email.evaluate(node => node === document.activeElement));
    assert.equal(await dialog.getByRole('textbox').count(), 1);
    await email.fill('reader@example.test');
    failRequest = true;
    await email.press('Enter');
    await dialog.getByRole('alert').waitFor();
    assert.equal(await email.inputValue(), 'reader@example.test');
    failRequest = false;
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await checkReceipt(enrollment.title);
    assert.equal(submissions.length, before + 2);
    assert.equal(await page.evaluate(() => window.__analytics.filter(e => e.data.action === 'request_submitted').length), 1);
  }
  assert.equal(bridgeRequests, 0, "Shared tracking stays disabled on the canonical origin until explicitly configured.");
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  console.log('PASS: mocked request popup, failed-request retention, confirmed submission, separate intent/submission analytics, no visitor data in analytics, no production network.');
} finally {
  await browser.close();
}
