const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { test } = require('node:test')
const { chromium } = require(process.env.ALTBASE_PLAYWRIGHT_PATH || 'playwright-core')

// Browser checks use public synthetic data and mocked host responses only.
// Run separately from the TypeScript runtime tests; no miner is launched.
test('Mining update notifications and retries', async t => {
  const root = path.resolve(__dirname, '..')
  const catalog = JSON.parse(await fs.readFile(path.join(root, 'catalog/default-catalog.json'), 'utf8'))
  const html = (await fs.readFile(path.join(root, 'frontend/index.html'), 'utf8'))
    .replace('<link rel="stylesheet" href="styles.css" />', `<style>${await fs.readFile(path.join(root, 'frontend/styles.css'), 'utf8')}</style>`)
    .replace('<script src="vendor/lucide.js"></script>', '')
    .replace('<script src="app.js"></script>', `<script>${await fs.readFile(path.join(root, 'frontend/app.js'), 'utf8')}</script>`)
  const browser = await chromium.launch({ headless: true, executablePath: process.env.ALTBASE_CHROME_PATH || undefined })
  const available = { currentVersion: '0.1.11', latestVersion: '0.1.12', updateAvailable: true }
  const current = { currentVersion: '0.1.11', latestVersion: '0.1.11', updateAvailable: false }
  const failure = { currentVersion: '0.1.11', latestVersion: null, updateAvailable: false, error: 'GitHub API returned HTTP 403' }
  const opened = []
  async function open(update, coin = false) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
    opened.push(page)
    const state = { update, calls: [], errors: [], hold: null, failBridge: false, installedVersion: '0.1.11' }
    page.on('pageerror', error => state.errors.push(error.message))
    await page.clock.install({ time: new Date('2026-09-11T12:00:00Z') })
    await page.exposeFunction('fixtureRequest', async ({ method, params }) => {
      state.calls.push({ method, params })
      if (method === 'checkModuleUpdates') {
        if (state.hold) await state.hold
        return state.failBridge ? { ok: false, error: 'Fixture host disconnected' } : { ok: true, result: state.update }
      }
      if (method === 'installModuleUpdate') {
        assert.equal(params.version, '0.1.12')
        state.installedVersion = params.version
        state.update = { currentVersion: params.version, latestVersion: params.version, updateAvailable: false }
        return { ok: true, result: {} }
      }
      const responses = {
        status: { installed: true, installedVersion: state.installedVersion, bundledVersion: '0.1.6', verified: true, platform: 'linux-x64', walletApiVersion: '1.0.0', runningJobs: [] },
        catalog, customPools: [], listJobs: [], installedMiners: [],
        hardware: { cpu: { logicalThreads: 8, model: 'Fixture CPU' }, gpus: [] },
        checkMinerUpdates: { miners: [] },
        getMiningIdentity: { coinId: params?.coinId, algorithm: params?.algorithm, kind: 'payout-address', value: 'public-fixture-address-only' },
        validateJob: [], compileJob: { process: { executable: 'fixture-only', args: [], env: {} }, warnings: [] },
      }
      assert(Object.hasOwn(responses, method), `Unexpected host request: ${method}`)
      return { ok: true, result: responses[method] }
    })
    await page.addInitScript(() => {
      window.addEventListener('message', async event => {
        if (event.data?.source !== 'altbase-mining' || event.data.type !== 'request') return
        const response = await window.fixtureRequest(event.data.request)
        window.postMessage({ source: 'altbase-wallet', type: 'response', requestId: event.data.requestId, response }, '*')
      })
    })
    await page.route('https://mining-fixture.invalid/**', route => route.fulfill({ body: html, contentType: 'text/html' }))
    await page.goto('https://mining-fixture.invalid/?embedded=1' + (coin ? '&coin=nonsense&entry=coin' : ''))
    page.on('domcontentloaded', () => page.evaluate(() => window.postMessage({ source: 'altbase-wallet', type: 'host-ready' }, '*')).catch(() => {}))
    await page.evaluate(() => window.postMessage({ source: 'altbase-wallet', type: 'host-ready' }, '*'))
    await page.locator('body[data-module-ready="true"]').waitFor()
    await page.waitForFunction(() => document.querySelector('#module-update-notice span').textContent !== 'Checking for Mining module updates...')
    return { page, state, checks: () => state.calls.filter(call => call.method === 'checkModuleUpdates') }
  }
  try {
    await t.test('unknown download size shows bytes and indeterminate progress, then returns to percentages', async () => {
      const { page, state } = await open(current, true)
      await page.locator('#quick-start-dialog[open]').waitFor()
      const progress = async (received, total, resumed = false) => {
        await page.evaluate(payload => window.postMessage({ source: 'altbase-wallet', type: 'event', payload }, '*'), {
          type: 'miner-download-progress', minerId: 'qli-client', version: '3.8.10', received, total, resumed,
        })
      }
      await progress(0, 0)
      await page.waitForFunction(() => document.querySelector('#quick-start-progress strong').textContent === 'Connecting...')
      assert.equal(await page.locator('#miner-progress progress').getAttribute('value'), null)
      assert.equal(await page.locator('#quick-start-progress progress').getAttribute('value'), null)
      assert.equal(await page.locator('#quick-start-run span').innerText(), 'Connecting...')
      await progress(1345, 0)
      await page.waitForFunction(() => document.querySelector('#quick-start-progress strong').textContent === '1.3 KB received')
      await progress(2.5 * 1024 * 1024, 0)
      await page.waitForFunction(() => document.querySelector('#quick-start-run span').textContent === '2.5 MB received')
      assert.equal(await page.locator('#miner-progress strong').innerText(), '2.5 MB received')
      assert.equal(await page.locator('#quick-start-progress progress').getAttribute('value'), null)
      await progress(5 * 1024 * 1024, 10 * 1024 * 1024, true)
      await page.waitForFunction(() => document.querySelector('#quick-start-progress strong').textContent === '50%')
      assert.equal(await page.locator('#quick-start-run span').innerText(), 'Downloading 50%')
      assert.equal(await page.locator('#miner-progress progress').evaluate(p => p.value), 50)
      assert.match(await page.locator('#miner-progress span').innerText(), /^Continuing /)
      await progress(10 * 1024 * 1024, 10 * 1024 * 1024)
      await page.waitForFunction(() => document.querySelector('#quick-start-progress strong').textContent === '100%')
      await progress(0, 0)
      await page.waitForFunction(() => document.querySelector('#quick-start-progress strong').textContent === 'Connecting...')
      assert.equal(await page.locator('#quick-start-progress progress').getAttribute('value'), null)
      assert.deepEqual(state.errors, [])
      assert(!state.calls.some(call => /^(installMiner|installMinerUpdate|startJob)$/.test(call.method)))
    })
    await t.test('available update is visible on dashboard and Quick Start, without automatic installation', async () => {
      const { page, state } = await open(available)
      assert(await page.locator('.module-update-summary').isVisible())
      assert.match(await page.locator('.module-update-summary').innerText(), /0\.1\.12.*installed: 0\.1\.11/)
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) {
        await fs.mkdir(process.env.ALTBASE_UI_EVIDENCE_DIR, { recursive: true })
        await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'dashboard-update.png') })
      }
      await page.locator('.module-update-summary button').click()
      assert(await page.locator('[data-view="settings"]').isVisible())
      assert(await page.locator('#install-module-update').isVisible())
      assert.match(await page.locator('#install-module-update').innerText(), /0\.1\.12/)
      assert(!state.calls.some(call => /^(install|installModuleUpdate|installMiner|startJob)$/.test(call.method)))
      assert.deepEqual(state.errors, [])
      await page.locator('#install-module-update').click()
      await page.waitForFunction(() => document.querySelector('.module-info strong')?.textContent === '0.1.12')
      assert.equal(state.calls.filter(call => call.method === 'installModuleUpdate').length, 1)
      assert(!await page.locator('#install-module-update').isVisible())
      const quick = await open(available, true)
      await quick.page.locator('#quick-start-dialog[open]').waitFor()
      const banner = quick.page.locator('#quick-start-dialog [data-module-update-summary]')
      assert(await banner.isVisible())
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) await quick.page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'quick-start-update.png') })
      await banner.locator('button').click()
      assert(!(await quick.page.locator('#quick-start-dialog').isVisible()))
      assert(await quick.page.locator('#install-module-update').isVisible())
      assert.deepEqual(quick.state.errors, [])
    })
    await t.test('HTTP failures never report up to date; manual checks bypass host cache', async () => {
      const { page, state, checks } = await open(failure)
      assert.match(await page.locator('.module-update-summary').innerText(), /HTTP 403.*unknown/)
      await page.locator('.module-update-summary button').click()
      await page.locator('#refresh-module').click()
      await page.waitForFunction(() => document.querySelector('#module-toast')?.textContent.includes('HTTP 403'))
      assert.equal(checks().at(-1).params.force, true)
      assert(!await page.locator('#install-module-update').isVisible())
      assert(!/up to date/i.test(await page.locator('#module-toast').innerText()))
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'failed-update-check.png') })
      state.failBridge = true
      await page.locator('#refresh-module').click()
      await page.waitForFunction(() => document.querySelector('#module-update-notice').textContent.includes('host disconnected'))
      assert.deepEqual(state.errors, [])
    })
    await t.test('failed checks retry after five minutes and overlapping checks are coalesced', async () => {
      const { page, state, checks } = await open(failure)
      assert.equal(checks().length, 1)
      await page.clock.runFor(4 * 60_000)
      assert.equal(checks().length, 1)
      state.update = available
      let release
      state.hold = new Promise(resolve => { release = resolve })
      await page.clock.runFor(60_000)
      await page.waitForFunction(() => true)
      assert.equal(checks().length, 2)
      assert.equal(checks()[1].params.force, true)
      await page.evaluate(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('focus')) })
      assert.equal(checks().length, 2)
      release()
      await page.waitForFunction(() => document.querySelector('.module-update-summary').textContent.includes('0.1.12'))
      assert.deepEqual(state.errors, [])
    })
    await t.test('an already open Mining view discovers a later release after fifteen minutes', async () => {
      const { page, state, checks } = await open(current)
      assert(!await page.locator('.module-update-summary').isVisible())
      state.update = available
      await page.clock.runFor(14 * 60_000)
      assert.equal(checks().length, 1)
      await page.clock.runFor(60_000)
      await page.waitForFunction(() => !document.querySelector('.module-update-summary').hidden)
      assert.equal(checks().length, 2)
      assert.equal(checks()[1].params.force, false)
      assert.deepEqual(state.errors, [])
    })
    await t.test('a hidden view waits for visibility before checking again', async () => {
      const { page, state, checks } = await open(current)
      await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }))
      state.update = available
      await page.clock.runFor(16 * 60_000)
      assert.equal(checks().length, 1)
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
      await page.waitForFunction(() => !document.querySelector('.module-update-summary').hidden)
      assert.equal(checks().length, 2)
      assert.deepEqual(state.errors, [])
    })
  } finally {
    for (const page of opened) await page.close()
    await browser.close()
  }
})
