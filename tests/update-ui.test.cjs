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
  const browser = process.env.ALTBASE_CDP_URL
    ? await chromium.connectOverCDP(process.env.ALTBASE_CDP_URL)
    : await chromium.launch({ headless: true, executablePath: process.env.ALTBASE_CHROME_PATH || undefined })
  const available = { currentVersion: '0.1.11', latestVersion: '0.1.12', updateAvailable: true }
  const current = { currentVersion: '0.1.11', latestVersion: '0.1.11', updateAvailable: false }
  const failure = { currentVersion: '0.1.11', latestVersion: null, updateAvailable: false, error: 'GitHub API returned HTTP 403' }
  const opened = []
  async function open(update, coin = false, options = {}) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
    opened.push(page)
    const state = { update, calls: [], errors: [], hold: null, failBridge: false,
      installedVersion: options.installed === false ? null : '0.1.11',
      bundledVersion: options.bundledVersion || '0.1.6', runningJobs: options.runningJobs || [],
      installedMiners: options.installedMiners || [], minerUpdates: options.minerUpdates || [] }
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
        return { ok: true, result: { installed: true, installedVersion: state.installedVersion } }
      }
      if (method === 'install') {
        state.installedVersion = state.bundledVersion
        return { ok: true, result: { installed: true, installedVersion: state.installedVersion } }
      }
      if (method === 'installMinerUpdate') {
        const { minerId, version } = params
        state.installedMiners = [...state.installedMiners, { id: minerId, version, state: 'verified' }]
        return { ok: true, result: {} }
      }
      const responses = {
        status: { installed: Boolean(state.installedVersion), installedVersion: state.installedVersion,
          bundledVersion: state.bundledVersion, updateAvailable: Boolean(options.bundledAvailable && state.installedVersion !== state.bundledVersion),
          verified: true, platform: 'linux-x64', walletApiVersion: '1.0.0', runningJobs: state.runningJobs },
        catalog, customPools: [], listJobs: [], installedMiners: state.installedMiners,
        hardware: { cpu: { logicalThreads: 8, model: 'Fixture CPU' }, gpus: [] },
        checkMinerUpdates: { miners: state.minerUpdates },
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
    await page.waitForFunction(() => document.querySelector('#module-update-detail').textContent !== 'Checking for updates…')
    return { page, state, checks: () => state.calls.filter(call => call.method === 'checkModuleUpdates') }
  }
  try {
    await t.test('available update is visible on dashboard and Quick Start, without automatic installation', async () => {
      const { page, state } = await open(available)
      assert(await page.locator('.mining-update-arrow').first().isVisible())
      assert.match(await page.locator('[data-view=dashboard] .mining-updates-trigger').innerText(), /1 update/)
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) {
        await fs.mkdir(process.env.ALTBASE_UI_EVIDENCE_DIR, { recursive: true })
        await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'dashboard-update.png') })
      }
      await page.locator('[data-view=dashboard] .mining-updates-trigger').click()
      assert(await page.locator('[data-view="updates"]').isVisible())
      assert(await page.locator('#install-module-update').isVisible())
      assert.match(await page.locator('#install-module-update').innerText(), /0\.1\.12/)
      assert.match(await page.locator('#installed-module-version').innerText(), /0\.1\.11/)
      assert(!state.calls.some(call => /^(install|installModuleUpdate|installMiner|startJob)$/.test(call.method)))
      assert.deepEqual(state.errors, [])
      await page.locator('#install-module-update').click()
      await page.waitForFunction(() => document.querySelector('#installed-module-version')?.textContent === 'Installed 0.1.12')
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
      assert(!await page.locator('.mining-update-arrow').first().isVisible())
      await page.locator('[data-view=dashboard] .mining-updates-trigger').click()
      assert.match(await page.locator('#module-update-detail').innerText(), /Check failed.*HTTP 403/)
      await page.locator('#refresh-module').click()
      await page.waitForFunction(() => !document.querySelector('#refresh-module').disabled)
      assert.match(await page.locator('#module-update-detail').innerText(), /HTTP 403/)
      assert.equal(checks().at(-1).params.force, true)
      assert(!await page.locator('#install-module-update').isVisible())
      assert(!/up to date/i.test(await page.locator('#module-update-detail').innerText()))
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'failed-update-check.png') })
      state.failBridge = true
      await page.locator('#refresh-module').click()
      await page.waitForFunction(() => document.querySelector('#module-update-notice').textContent.includes('host disconnected'))
      assert.deepEqual(state.errors, [])
    })
    await t.test('first installation works in one click with the wallet copy while GitHub is unavailable', async () => {
      const { page, state } = await open(failure, false, { installed: false, bundledVersion: '0.1.17' })
      assert(await page.locator('[data-view=install]').isVisible())
      assert.match(await page.locator('#install-module').innerText(), /Install 0\.1\.17/)
      assert.match(await page.locator('#install-module-detail').innerText(), /wallet copy/)
      assert(!await page.locator('#install-bundled-module').isVisible())
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'install.png') })
      await page.locator('#install-module').click()
      await page.waitForFunction(() => document.body.dataset.moduleReady === 'true'
        && document.querySelector('#dashboard-module-version').textContent.includes('0.1.17'))
      assert.equal(state.calls.filter(call => call.method === 'install').length, 1)
      assert.equal(state.calls.filter(call => call.method === 'installModuleUpdate').length, 0)
      assert.match(await page.locator('#dashboard-module-version').innerText(), /0\.1\.17/)
      assert.deepEqual(state.errors, [])
    })
    await t.test('a newer wallet copy stays an offer until the user clicks Update', async () => {
      const { page, state } = await open(failure, false, { bundledAvailable: true, bundledVersion: '0.1.17' })
      await page.locator('[data-view=dashboard] .mining-updates-trigger').click()
      assert.equal(state.installedVersion, '0.1.11')
      assert.equal(state.calls.filter(call => call.method === 'install').length, 0)
      assert.match(await page.locator('#module-update-detail').innerText(), /0\.1\.17 available.*wallet copy/)
      await page.locator('#install-module-update').click()
      await page.waitForFunction(() => document.querySelector('#installed-module-version').textContent === 'Installed 0.1.17')
      assert.equal(state.calls.filter(call => call.method === 'install').length, 1)
      assert.deepEqual(state.errors, [])
    })
    await t.test('updates show installed and next versions, update miners separately and protect active module jobs', async () => {
      const rigel = catalog.miners.find(miner => miner.id === 'rigel')
      const artifact = rigel.releases[0].artifacts.find(item => item.platform === 'linux-x64')
      const { page, state } = await open(available, false, {
        runningJobs: ['active-job'],
        installedMiners: [{ id: 'rigel', version: '1.22.0', state: 'verified' }, { id: 'rigel', version: '1.21.0', state: 'verified' }],
        minerUpdates: [{ id: 'rigel', latestVersion: '1.30.0', installable: true, artifact }],
      })
      const trigger = page.locator('[data-view=dashboard] .mining-updates-trigger')
      await trigger.getByText('2 updates', { exact: true }).waitFor()
      await trigger.click()
      assert(await page.locator('#install-module-update').isDisabled())
      assert.match(await page.locator('#module-update-detail').innerText(), /Stop active mining jobs/)
      assert.match(await page.locator('#miner-update-rows').innerText(), /Installed 1\.22\.0[\s\S]*1\.30\.0 available/)
      assert.equal(await page.locator('#miner-update-rows button').count(), 1)
      if (process.env.ALTBASE_UI_EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.ALTBASE_UI_EVIDENCE_DIR, 'updates.png') })
      await page.locator('[data-miner-update=rigel]').click()
      await page.waitForFunction(() => document.querySelector('#miner-update-rows').textContent.includes('Installed 1.30.0'))
      assert.equal(await page.locator('#miner-update-rows button').count(), 0)
      assert.deepEqual(state.calls.filter(call => call.method === 'installMinerUpdate'), [
        { method: 'installMinerUpdate', params: { minerId: 'rigel', version: '1.30.0' } },
      ])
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
      await page.waitForFunction(() => document.querySelector('[data-view=dashboard] .mining-updates-trigger').classList.contains('has-updates'))
      assert.deepEqual(state.errors, [])
    })
    await t.test('an already open Mining view discovers a later release after fifteen minutes', async () => {
      const { page, state, checks } = await open(current)
      assert(!await page.locator('.mining-update-arrow').first().isVisible())
      state.update = available
      await page.clock.runFor(14 * 60_000)
      assert.equal(checks().length, 1)
      await page.clock.runFor(60_000)
      await page.waitForFunction(() => !document.querySelector('[data-view=dashboard] .mining-update-arrow').hidden)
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
      await page.waitForFunction(() => !document.querySelector('[data-view=dashboard] .mining-update-arrow').hidden)
      assert.equal(checks().length, 2)
      assert.deepEqual(state.errors, [])
    })
  } finally {
    for (const page of opened) await page.close()
    await browser.close()
  }
})
