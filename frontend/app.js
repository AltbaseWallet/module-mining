(() => {
  const launchParams = new URLSearchParams(window.location.search)
  const embedded = launchParams.get('embedded') === '1'
  const launchCoinId = /^[a-z0-9][a-z0-9._-]{0,63}$/.test(launchParams.get('coin') || '')
    ? launchParams.get('coin')
    : null
  const launchEntryMode = launchParams.get('entry') === 'coin' && launchCoinId ? 'coin' : 'general'
  document.body.classList.toggle('embedded-module', embedded)

  const state = {
    status: null,
    catalog: null,
    customPools: [],
    jobs: [],
    installedMiners: [],
    moduleUpdate: null,
    minerUpdates: [],
    minerUpdateError: '',
    updateTask: null,
    updatesReturnTo: 'dashboard',
    poolFailures: {},
    miningIdentity: null,
    hardware: null,
    hardwareMode: 'gpu',
    jobFilter: 'all',
    userSelectedCoinId: null,
    context: { coins: [], selectedCoinId: launchCoinId, entryMode: launchEntryMode, theme: 'dark', language: 'en' },
    editingJobId: null,
    rawDirty: false,
    currentStep: 1,
    maxStepReached: 1,
    autoJobName: 'Zano GPU',
    autoConfigFile: 'zano-gpu.job.json',
    customPoolReturnToJob: false,
    customPoolReturnToQuick: false,
    quickCoinId: launchCoinId,
    quickPoolId: null,
    quickHardwareMode: 'cpu',
    quickMinerId: null,
    autoOpenedCoinId: null,
    poolDraft: { key: '', host: '', port: '', protocol: '', endpointUrl: '', customized: false },
  }
  const totalSteps = 7
  const messageTarget = '*'
  let parentRequestSequence = 0
  const parentRequests = new Map()
  const parentEventListeners = new Set()
  let resolveHostReady
  let hostReady = !embedded
  const hostReadyPromise = embedded ? new Promise((resolve) => { resolveHostReady = resolve }) : Promise.resolve()
  const markHostReady = () => {
    if (hostReady) return
    hostReady = true
    resolveHostReady?.()
  }
  const parentRequestTimeout = (type, payload) => {
    if (type !== 'request') return 120_000
    if (payload?.request?.method === 'installMiner') return 60 * 60_000
    if (payload?.request?.method === 'installMinerUpdate') return 60 * 60_000
    if (payload?.request?.method === 'installModuleUpdate') return 30 * 60_000
    if (payload?.request?.method === 'install') return 10 * 60_000
    return 120_000
  }
  const requestParent = (type, payload = {}) => new Promise((resolve) => {
    const requestId = `mining-${Date.now().toString(36)}-${(++parentRequestSequence).toString(36)}`
    const timeout = setTimeout(() => {
      parentRequests.delete(requestId)
      resolve({ ok: false, error: 'Wallet host did not answer the Mining module request' })
    }, parentRequestTimeout(type, payload))
    parentRequests.set(requestId, {
      resolve: (response) => {
        clearTimeout(timeout)
        resolve(response)
      },
    })
    window.parent.postMessage({ source: 'altbase-mining', type, schemaVersion: 1, requestId, ...payload }, messageTarget)
  })
  const parentBridge = embedded ? {
    mining: {
      request: (request) => requestParent('request', { request }),
      onEvent: (callback) => {
        parentEventListeners.add(callback)
        return () => parentEventListeners.delete(callback)
      },
    },
    openExternal: (url) => requestParent('open-external', { url }),
  } : window.altbaseWallet
  const host = embedded ? (parentBridge?.mining || window.altbaseWallet?.mining || null) : null
  const q = (selector, root = document) => root.querySelector(selector)
  const qa = (selector, root = document) => [...root.querySelectorAll(selector)]
  const value = (selector, fallback = '') => String(q(selector)?.value ?? fallback)
  const coinIconFiles = {
    bitcoincash: 'bitcoincash.svg',
    digibyte: 'digibyte.svg',
    peercoin: 'peercoin.svg',
    zcash: 'zcash.svg',
    mwc: 'mwc.svg',
    xelis: 'xelis.svg',
    nexa: 'nexa.svg',

    bitcoin: 'bitcoin.png',
    bitcoin2: 'bitcoinII.png',
    bitcoincashii: 'bch2.png',
    btgs: 'btgs.png',
    capstash: 'CapStash.png',
    ckb: 'ckb.svg',
    epic: 'epiccash.png',
    firo: 'firo.png',
    hypercoin: 'hypercoin.png',
    junkcoin: 'junkcoin.png',
    kaspa: 'kaspa.png',
    kerrigan: 'kerrigan.png',
    litecoinii: 'litecoinii.png',
    mydogecoin: 'mydogecoin.png',
    neoxa: 'neoxa.png',
    nonsense: 'nonsense.png',
    pearl: 'prl.png',
    pepecoin: 'pepecoin.png',
    quai: 'quai.png',
    qubic: 'qubic.png',
    raptoreum: 'raptoreum.png',
    scash: 'scash.png',
    terracoin: 'terracoin.png',
    zano: 'zano.png',
  }
  const minerIconFiles = {
    'qli-client': 'qli-client.png',
    rigel: 'rigel.png',
    srbminer: 'srbminer.png',
    xmrig: 'xmrig.png',
  }
  const numberValue = (selector, fallback) => {
    const parsed = Number(value(selector, fallback))
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback
  }
  const checked = (selector) => q(selector)?.checked === true
  const escapeHtml = (input) => String(input ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
  const poolFeeLabel = (pool) => Number.isFinite(pool?.feePercent) ? `${pool.feePercent}%` : 'Not published'
  const formatHashrate = (hashrate, baseUnit = 'h/s') => {
    const value = Number(hashrate)
    if (!Number.isFinite(value) || value < 0) return '--'
    const normalizedUnit = String(baseUnit || 'h/s').toLowerCase()
    const unitLabels = {
      'h/s': 'H/s',
      'sol/s': 'Sol/s',
      'it/s': 'it/s',
      'graph/s': 'Graph/s',
      'cycle/s': 'C/s',
      'proof/s': 'Proof/s',
      'nonce/s': 'Nonce/s',
      'key/s': 'Key/s',
      'share/s': 'Share/s',
    }
    const baseLabel = unitLabels[normalizedUnit]
    if (!baseLabel) return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${baseUnit}`
    const prefixes = ['', 'k', 'M', 'G', 'T', 'P', 'E']
    let scaled = value
    let prefixIndex = 0
    for (; prefixIndex < prefixes.length - 1 && scaled >= 1_000; prefixIndex += 1) {
      scaled /= 1_000
    }
    const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2
    const separator = prefixIndex > 0 && ['it/s', 'graph/s', 'proof/s', 'nonce/s', 'key/s', 'share/s'].includes(normalizedUnit) ? ' ' : ''
    return `${scaled.toFixed(digits)} ${prefixes[prefixIndex]}${separator}${baseLabel}`
  }
  const formatUptime = (startedAt) => {
    const elapsed = Math.max(0, Date.now() - Number(startedAt || Date.now()))
    const seconds = Math.floor(elapsed / 1_000)
    const hours = Math.floor(seconds / 3_600)
    const minutes = Math.floor((seconds % 3_600) / 60)
    const remainder = seconds % 60
    return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${remainder}s` : `${remainder}s`
  }
  const refreshIcons = () => window.lucide?.createIcons()
  const screens = qa('.screen')
  const moduleTabs = qa('.module-tabs [data-screen]')

  const notifyParent = (type, payload = {}) => {
    if (embedded && window.parent !== window) {
      window.parent.postMessage({ source: 'altbase-mining', type, schemaVersion: 1, ...payload }, messageTarget)
    }
  }

  let lastActivityAt = 0
  const reportActivity = () => {
    const now = Date.now()
    if (now - lastActivityAt < 1_000) return
    lastActivityAt = now
    notifyParent('activity')
  }
  for (const eventName of ['pointerdown', 'keydown', 'input', 'scroll', 'touchstart']) {
    window.addEventListener(eventName, reportActivity, { passive: true, capture: true })
  }

  const ensureToast = () => {
    let toast = q('#module-toast')
    if (!toast) {
      toast = document.createElement('div')
      toast.id = 'module-toast'
      toast.className = 'module-toast'
      toast.hidden = true
      document.body.append(toast)
    }
    return toast
  }

  let toastTimer
  let compilePreviewTimer
  let compilePreviewSequence = 0
  let miningIdentitySequence = 0
  let miningIdentityRetryTimer
  const jobResourceSaves = new Map()
  const showToast = (message, kind = 'info') => {
    const toast = ensureToast()
    toast.textContent = String(message)
    toast.dataset.kind = kind
    toast.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.hidden = true }, kind === 'error' ? 7_000 : 3_500)
  }

  const showError = (error) => showToast(error instanceof Error ? error.message : String(error), 'error')

  const themedSelects = new Map()
  const themedSelectMenu = document.createElement('div')
  themedSelectMenu.id = 'themed-select-menu'
  themedSelectMenu.className = 'themed-select-menu'
  themedSelectMenu.setAttribute('popover', 'manual')
  themedSelectMenu.setAttribute('role', 'listbox')
  document.body.append(themedSelectMenu)
  let activeThemedSelect = null

  const closeThemedSelect = ({ restoreFocus = false } = {}) => {
    if (!activeThemedSelect) return
    const record = themedSelects.get(activeThemedSelect)
    activeThemedSelect = null
    record?.button.setAttribute('aria-expanded', 'false')
    record?.wrapper.classList.remove('open')
    themedSelectMenu.classList.remove('fallback-open')
    if (themedSelectMenu.matches(':popover-open')) themedSelectMenu.hidePopover()
    themedSelectMenu.replaceChildren()
    if (restoreFocus) record?.button.focus()
  }

  const positionThemedSelectMenu = (button) => {
    const rect = button.getBoundingClientRect()
    const viewportMargin = 8
    const gap = 4
    const width = Math.min(Math.max(rect.width, 180), window.innerWidth - (viewportMargin * 2))
    const left = Math.min(Math.max(viewportMargin, rect.left), window.innerWidth - width - viewportMargin)
    const roomBelow = window.innerHeight - rect.bottom - viewportMargin - gap
    const roomAbove = rect.top - viewportMargin - gap
    const openAbove = roomBelow < 180 && roomAbove > roomBelow
    const maxHeight = Math.max(112, Math.min(320, openAbove ? roomAbove : roomBelow))
    themedSelectMenu.style.left = `${Math.round(left)}px`
    themedSelectMenu.style.width = `${Math.round(width)}px`
    themedSelectMenu.style.maxHeight = `${Math.round(maxHeight)}px`
    themedSelectMenu.style.top = `${Math.round(openAbove ? Math.max(viewportMargin, rect.top - maxHeight - gap) : rect.bottom + gap)}px`
    return { openAbove, rect, gap, viewportMargin }
  }

  const renderThemedSelectMenu = (select) => {
    const options = [...select.options]
    themedSelectMenu.replaceChildren(...options.map((option, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'themed-select-option'
      button.dataset.optionIndex = String(index)
      button.disabled = option.disabled
      button.setAttribute('role', 'option')
      button.setAttribute('aria-selected', String(option.selected))
      const label = document.createElement('span')
      label.textContent = option.textContent || option.value
      const check = document.createElement('i')
      check.setAttribute('data-lucide', 'check')
      button.append(label, check)
      button.addEventListener('click', () => {
        if (option.disabled) return
        select.value = option.value
        select.dispatchEvent(new Event('input', { bubbles: true }))
        select.dispatchEvent(new Event('change', { bubbles: true }))
        closeThemedSelect({ restoreFocus: true })
      })
      button.addEventListener('keydown', (event) => {
        const enabled = qa('.themed-select-option:not(:disabled)', themedSelectMenu)
        const current = enabled.indexOf(button)
        let next = current
        if (event.key === 'ArrowDown') next = Math.min(enabled.length - 1, current + 1)
        else if (event.key === 'ArrowUp') next = Math.max(0, current - 1)
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = enabled.length - 1
        else if (event.key === 'Escape') {
          event.preventDefault()
          closeThemedSelect({ restoreFocus: true })
          return
        } else if (event.key === 'Tab') {
          closeThemedSelect()
          return
        } else return
        event.preventDefault()
        enabled[next]?.focus()
      })
      return button
    }))
    refreshIcons()
  }

  const syncThemedSelect = (select) => {
    const record = themedSelects.get(select)
    if (!record) return
    const selected = select.selectedOptions[0] || select.options[0]
    record.label.textContent = selected?.textContent || 'Select option'
    record.button.disabled = select.disabled || select.options.length === 0
    record.wrapper.classList.toggle('disabled', record.button.disabled)
    record.wrapper.classList.toggle('open', activeThemedSelect === select)
    if (activeThemedSelect === select) renderThemedSelectMenu(select)
  }

  const openThemedSelect = (select) => {
    const record = themedSelects.get(select)
    if (!record || record.button.disabled) return
    if (activeThemedSelect === select) {
      closeThemedSelect({ restoreFocus: true })
      return
    }
    closeThemedSelect()
    activeThemedSelect = select
    const modalHost = select.closest('dialog[open]')
    const menuHost = modalHost || document.body
    if (themedSelectMenu.parentElement !== menuHost) menuHost.append(themedSelectMenu)
    record.button.setAttribute('aria-expanded', 'true')
    record.wrapper.classList.add('open')
    renderThemedSelectMenu(select)
    const position = positionThemedSelectMenu(record.button)
    try {
      themedSelectMenu.showPopover()
    } catch {
      themedSelectMenu.classList.add('fallback-open')
    }
    if (position.openAbove) {
      const height = themedSelectMenu.getBoundingClientRect().height
      themedSelectMenu.style.top = `${Math.round(Math.max(position.viewportMargin, position.rect.top - height - position.gap))}px`
    }
    const selectedButton = q('[aria-selected="true"]:not(:disabled)', themedSelectMenu)
    ;(selectedButton || q('.themed-select-option:not(:disabled)', themedSelectMenu))?.focus({ preventScroll: true })
  }

  const enhanceThemedSelect = (select) => {
    if (!select || select.hidden || themedSelects.has(select)) return
    select.classList.add('themed-select-source')
    select.tabIndex = -1
    select.setAttribute('aria-hidden', 'true')
    const wrapper = document.createElement('div')
    wrapper.className = 'themed-select'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'themed-select-button'
    button.setAttribute('aria-haspopup', 'listbox')
    button.setAttribute('aria-expanded', 'false')
    button.setAttribute('aria-controls', themedSelectMenu.id)
    const label = document.createElement('span')
    const chevron = document.createElement('i')
    chevron.setAttribute('data-lucide', 'chevron-down')
    button.append(label, chevron)
    wrapper.append(button)
    select.after(wrapper)
    themedSelects.set(select, { wrapper, button, label })
    button.addEventListener('click', () => openThemedSelect(select))
    button.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return
      event.preventDefault()
      openThemedSelect(select)
    })
    select.addEventListener('change', () => syncThemedSelect(select))
    new MutationObserver(() => syncThemedSelect(select)).observe(select, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    })
    syncThemedSelect(select)
  }

  const enhanceThemedSelects = () => qa('select:not([hidden])').forEach(enhanceThemedSelect)
  const syncThemedSelects = () => themedSelects.forEach((_record, select) => syncThemedSelect(select))

  document.addEventListener('pointerdown', (event) => {
    if (!activeThemedSelect) return
    const record = themedSelects.get(activeThemedSelect)
    if (themedSelectMenu.contains(event.target) || record?.wrapper.contains(event.target)) return
    closeThemedSelect()
  }, true)
  window.addEventListener('resize', () => closeThemedSelect())
  window.addEventListener('scroll', (event) => {
    if (event.target === themedSelectMenu || themedSelectMenu.contains(event.target)) return
    closeThemedSelect()
  }, true)

  const moduleTooltip = document.createElement('div')
  moduleTooltip.id = 'module-tooltip'
  moduleTooltip.className = 'module-tooltip'
  moduleTooltip.setAttribute('role', 'tooltip')
  moduleTooltip.hidden = true
  document.body.append(moduleTooltip)
  let activeTooltipTarget = null
  const hideModuleTooltip = () => {
    activeTooltipTarget = null
    moduleTooltip.hidden = true
  }
  const showModuleTooltip = (target) => {
    const message = String(target?.dataset.tooltip || '').trim()
    if (!message || target.disabled) return
    activeTooltipTarget = target
    moduleTooltip.textContent = message
    moduleTooltip.hidden = false
    const rect = target.getBoundingClientRect()
    const tooltipRect = moduleTooltip.getBoundingClientRect()
    const margin = 8
    const left = Math.min(
      Math.max(margin, rect.left + ((rect.width - tooltipRect.width) / 2)),
      window.innerWidth - tooltipRect.width - margin,
    )
    const above = rect.top - tooltipRect.height - 7
    moduleTooltip.style.left = `${Math.round(left)}px`
    moduleTooltip.style.top = `${Math.round(above >= margin ? above : rect.bottom + 7)}px`
  }
  document.addEventListener('pointerover', (event) => {
    const target = event.target.closest('[data-tooltip]')
    if (target && target !== activeTooltipTarget) showModuleTooltip(target)
  })
  document.addEventListener('pointerout', (event) => {
    if (!activeTooltipTarget || activeTooltipTarget.contains(event.relatedTarget)) return
    hideModuleTooltip()
  })
  document.addEventListener('focusin', (event) => {
    const target = event.target.closest('[data-tooltip]')
    if (target) showModuleTooltip(target)
  })
  document.addEventListener('focusout', (event) => {
    if (activeTooltipTarget?.contains(event.relatedTarget)) return
    hideModuleTooltip()
  })
  document.addEventListener('click', hideModuleTooltip, true)
  window.addEventListener('resize', hideModuleTooltip)
  window.addEventListener('scroll', hideModuleTooltip, true)

  let pendingConfirmation = null
  const settleConfirmation = (accepted) => {
    const resolve = pendingConfirmation
    pendingConfirmation = null
    const dialog = q('#module-confirm-dialog')
    if (dialog?.open) dialog.close()
    resolve?.(accepted)
  }
  const confirmAction = ({ title, message, confirmLabel = 'Continue', danger = false }) => new Promise((resolve) => {
    settleConfirmation(false)
    const dialog = q('#module-confirm-dialog')
    if (!dialog) {
      resolve(false)
      return
    }
    pendingConfirmation = resolve
    q('#module-confirm-title').textContent = title
    q('#module-confirm-message').textContent = message
    const confirmButton = q('#module-confirm-accept')
    q('span', confirmButton).textContent = confirmLabel
    confirmButton.classList.toggle('danger', danger)
    confirmButton.classList.toggle('primary', !danger)
    dialog.showModal()
    confirmButton.focus()
  })

  const request = async (method, params = {}) => {
    if (!host) throw new Error('Mining host is available only inside Altbase Wallet')
    const response = await host.request({ method, params })
    if (!response?.ok) throw new Error(response?.error || `Mining request failed: ${method}`)
    return response.result
  }

  const setScreen = (name) => {
    closeThemedSelect()
    const target = state.status && !state.status.installed && name !== 'install' ? 'install' : name
    screens.forEach((screen) => screen.classList.toggle('active', screen.dataset.view === target))
    moduleTabs.forEach((button) => button.classList.toggle('active', button.dataset.screen === target))
    q('#mining-advanced-menu')?.removeAttribute('open')
    q('.wallet-main')?.scrollTo({ top: 0, behavior: 'smooth' })
    window.location.hash = target
    notifyParent('screen', { screen: target })
    if (target === 'logs') void refreshLogs()
    if (target === 'dashboard') void refreshMiniConsole()
    if (target === 'altbase' || target === 'dashboard') void refreshAltbaseMining()
    renderModuleUpdate()
    void refreshModuleUpdateIfDue()
  }

  const altbaseMiningLabels = {
    en: {
      altbasePoolPaused: 'The Altbase pool is paused.',
      altbasePoolUnavailable: 'The Altbase SHA-256 pool is unavailable.',
      altbasePoolReady: 'The Altbase SHA-256 pool is ready.',
      altbaseCpuRunning: 'Mining on CPU.',
      cpuThreads: 'CPU threads',
      altbaseCpuWaiting: 'Waiting for work from the Altbase pool…',
      altbasePayoutAddress: 'Reward address',
      altbaseAcceptedShares: 'Accepted shares: {count}',
      startCpuMining: 'Start CPU mining',
      stopCpuMining: 'Stop CPU mining',
      startGpuMining: "Start GPU mining",
      gpuUnavailable: "No compatible ALTB SHA-256d GPU miner is available in this module.",
    },
    de: {
      altbasePoolPaused: 'Der Altbase-Pool ist pausiert.',
      altbasePoolUnavailable: 'Der Altbase-SHA-256-Pool ist nicht verfügbar.',
      altbasePoolReady: 'Der Altbase-SHA-256-Pool ist bereit.',
      altbaseCpuRunning: 'Mining auf der CPU.',
      cpuThreads: 'CPU-Threads',
      altbaseCpuWaiting: 'Warte auf Arbeit vom Altbase-Pool…',
      altbasePayoutAddress: 'Auszahlungsadresse',
      altbaseAcceptedShares: 'Akzeptierte Shares: {count}',
      startCpuMining: 'CPU-Mining starten',
      stopCpuMining: 'CPU-Mining stoppen',
      startGpuMining: "GPU-Mining starten",
      gpuUnavailable: "Dieses Modul enthält keinen kompatiblen ALTB-SHA-256d-GPU-Miner.",
    },
    fr: {
      altbasePoolPaused: 'Le pool Altbase est en pause.',
      altbasePoolUnavailable: 'Le pool SHA-256 Altbase est indisponible.',
      altbasePoolReady: 'Le pool SHA-256 Altbase est prêt.',
      altbaseCpuRunning: 'Minage sur le processeur.',
      cpuThreads: 'Threads du processeur',
      altbaseCpuWaiting: 'En attente de travail du pool Altbase…',
      altbasePayoutAddress: 'Adresse de récompense',
      altbaseAcceptedShares: 'Parts acceptées : {count}',
      startCpuMining: 'Démarrer le minage CPU',
      stopCpuMining: 'Arrêter le minage CPU',
      startGpuMining: "Démarrer le minage GPU",
      gpuUnavailable: "Ce module ne contient aucun mineur GPU ALTB SHA-256d compatible.",
    },
    zh: {
      altbasePoolPaused: 'Altbase 矿池已暂停。',
      altbasePoolUnavailable: 'Altbase SHA-256 矿池暂不可用。',
      altbasePoolReady: 'Altbase SHA-256 矿池已就绪。',
      altbaseCpuRunning: '正在使用 CPU 挖矿。',
      cpuThreads: 'CPU 线程',
      altbaseCpuWaiting: '正在等待 Altbase 矿池分配任务…',
      altbasePayoutAddress: '奖励地址',
      altbaseAcceptedShares: '已接受份额：{count}',
      startCpuMining: '开始 CPU 挖矿',
      stopCpuMining: '停止 CPU 挖矿',
      startGpuMining: "开始 GPU 挖矿",
      gpuUnavailable: "此模块没有兼容 ALTB SHA-256d 的 GPU 矿工。",
    },
    ja: {
      altbasePoolPaused: 'Altbase プールは一時停止中です。',
      altbasePoolUnavailable: 'Altbase SHA-256 プールを利用できません。',
      altbasePoolReady: 'Altbase SHA-256 プールは接続可能です。',
      altbaseCpuRunning: 'CPU でマイニング中です。',
      cpuThreads: 'CPU スレッド',
      altbaseCpuWaiting: 'Altbase プールのジョブを待っています…',
      altbasePayoutAddress: '報酬アドレス',
      altbaseAcceptedShares: '承認済みシェア：{count}',
      startCpuMining: 'CPU マイニングを開始',
      stopCpuMining: 'CPU マイニングを停止',
      startGpuMining: "GPU マイニングを開始",
      gpuUnavailable: "このモジュールには ALTB SHA-256d 対応の GPU マイナーがありません。",
    },
    ru: {
      altbasePoolPaused: 'Пул Altbase на паузе.',
      altbasePoolUnavailable: 'Пул Altbase SHA-256 недоступен.',
      altbasePoolReady: 'Пул Altbase SHA-256 готов.',
      altbaseCpuRunning: 'Майнинг на CPU.',
      cpuThreads: 'Потоки CPU',
      altbaseCpuWaiting: 'Ждём задание от пула Altbase…',
      altbasePayoutAddress: 'Адрес для наград',
      altbaseAcceptedShares: 'Принято шар: {count}',
      startCpuMining: 'Запустить CPU-майнинг',
      stopCpuMining: 'Остановить CPU-майнинг',
      startGpuMining: "Запустить GPU-майнинг",
      gpuUnavailable: "В модуле пока нет совместимого GPU-майнера ALTB SHA-256d.",
    },
    uk: {
      altbasePoolPaused: 'Пул Altbase призупинено.',
      altbasePoolUnavailable: 'Пул Altbase SHA-256 недоступний.',
      altbasePoolReady: 'Пул Altbase SHA-256 готовий.',
      altbaseCpuRunning: 'Майнінг на CPU.',
      cpuThreads: 'Потоки CPU',
      altbaseCpuWaiting: 'Очікуємо завдання від пулу Altbase…',
      altbasePayoutAddress: 'Адреса для винагород',
      altbaseAcceptedShares: 'Прийнято часток: {count}',
      startCpuMining: 'Запустити CPU-майнінг',
      stopCpuMining: 'Зупинити CPU-майнінг',
      startGpuMining: "Запустити GPU-майнінг",
      gpuUnavailable: "У модулі поки немає сумісного GPU-майнера ALTB SHA-256d.",
    },
  }

  const altbaseAlgorithms = {
    sha256d: { label: 'SHA-256d', port: 3335 },
    scrypt: { label: 'Scrypt', port: 3334 },
    kawpow: { label: 'KawPoW', port: 3333 },
  }
  const altbaseJobId = 'altbase-native-kawpow'
  const altbaseMining = {
    algorithm: 'sha256d', connection: 'official', device: 'cpu', endpoints: {},
    cpuThreads: 1, address: '', state: null, reading: false, busy: false, revision: 0, error: '', statusError: '',
  }
  const altbaseActive = () => ['connecting', 'waiting', 'mining'].includes(altbaseMining.state?.phase)
  const altbaseGpuActive = () => state.jobs.some(job => job.id === altbaseJobId && ['running', 'paused', 'connecting', 'restarting'].includes(job.runtimeState))
  const altbaseLabels = () => Object.hasOwn(altbaseMiningLabels, state.context.language)
    ? altbaseMiningLabels[state.context.language] : altbaseMiningLabels.en
  const altbasePhaseLabel = miner => miner?.phase === 'mining' ? altbaseLabels().altbaseCpuRunning : 'Waiting for Stratum work…'
  const altbaseShareLabel = miner => altbaseLabels().altbaseAcceptedShares.replace('{count}', String(miner?.accepted ?? 0))
  const altbaseEndpointKey = () => altbaseMining.connection + ':' + altbaseMining.algorithm

  function altbaseEndpointText() {
    const { algorithm, connection, state: miner } = altbaseMining
    if (connection === 'official') return miner?.poolStatus === 'ready' ? miner.officialPools?.[algorithm] || '' : ''
    return altbaseMining.endpoints[altbaseEndpointKey()] ??
      (connection === 'solo' ? 'stratum+tcp://127.0.0.1:' + altbaseAlgorithms[algorithm].port : '')
  }

  function altbaseEndpoint() {
    const text = altbaseEndpointText().trim()
    if (!text || text.length > 512 || /[\s\\]/u.test(text)) return ''
    try {
      const url = new URL(text)
      if (!['stratum+tcp:', 'stratum+ssl:'].includes(url.protocol) || !url.hostname || !url.port
        || url.username || url.password || url.search || url.hash || (url.pathname !== '' && url.pathname !== '/')) return ''
      return url.protocol + '//' + url.host
    } catch { return '' }
  }

  function altbaseGpuChoices() {
    const platform = state.status?.platform
    return (state.catalog?.miners || [])
      .filter(miner => ['rigel', 'srbminer'].includes(miner.id))
      .flatMap(miner => miner.releases.filter(release =>
        release.algorithms.includes('kawpow') && release.artifacts.some(artifact => artifact.platform === platform),
      ).map(release => ({ miner, release, value: miner.id + ':' + release.version })))
  }

  function syncAltbaseSelect(select, options) {
    const currentValue = select.value
    if (JSON.stringify([...select.options].map(option => [option.value, option.textContent])) !== JSON.stringify(options)) {
      select.replaceChildren(...options.map(([id, name]) => new Option(name, id)))
      if (options.some(([id]) => id === currentValue)) select.value = currentValue
    }
  }

  function renderAltbaseMining() {
    const labels = altbaseLabels()
    const { state: miner, address, algorithm, connection, device, busy, error } = altbaseMining
    const gpu = device === 'gpu'
    const external = device === 'external'
    const cpuRunning = altbaseActive()
    const gpuRunning = altbaseGpuActive()
    const locked = cpuRunning || gpuRunning || busy
    const endpoint = altbaseEndpoint()
    const selection = q('#altbase-device')
    for (const option of selection.options) {
      option.disabled = option.value === 'gpu' && algorithm !== 'kawpow'
    }
    selection.value = device
    q('#altbase-algorithm').value = algorithm
    q('#altbase-connection').value = connection
    q('#altbase-algorithm-caption').textContent = 'ALTB · ' + altbaseAlgorithms[algorithm].label
    q('#altbase-endpoint-field').hidden = connection === 'official'
    q('#altbase-password-field').hidden = connection === 'official'
    q('#altbase-endpoint').value = altbaseEndpointText()
    for (const id of ['algorithm', 'connection', 'device', 'endpoint', 'worker', 'password', 'gpu-miner', 'gpu-device']) {
      q('#altbase-' + id).disabled = locked
    }
    const choices = altbaseGpuChoices()
    syncAltbaseSelect(q('#altbase-gpu-miner'), choices.map(({ miner, release, value }) =>
      [value, miner.displayName + ' ' + release.version]))
    const selectedMiner = choices.find(choice => choice.value === q('#altbase-gpu-miner').value)?.miner
    const devices = (state.hardware?.gpus || []).filter(device =>
      device.usable && /^\d+$/.test(device.id) &&
      (selectedMiner?.id !== 'rigel' || device.vendorId === 0x10de || /nvidia/i.test(device.driverVendor || device.renderer || '')))
    syncAltbaseSelect(q('#altbase-gpu-device'), devices.map(device => [device.id, device.renderer || ('GPU ' + device.id)]))
    q('#altbase-gpu-miner-field').hidden = !gpu
    q('#altbase-gpu-device-field').hidden = !gpu
    const status = cpuRunning ? altbasePhaseLabel(miner) : gpuRunning ? 'KawPoW mining job is active.'
      : (gpu && (!selectedMiner || !devices.length)) ? 'KawPoW GPU mining requires a compatible detected GPU and miner. External Stratum mining is available.'
      : connection === 'official' && miner?.poolStatus === 'paused' ? labels.altbasePoolPaused
      : endpoint || (connection === 'solo' ? 'Enter the Stratum endpoint of your node.' :
        connection === 'custom' ? 'Enter the pool Stratum URL.' : miner ? 'The Altbase pool has no endpoint for this algorithm.' : '…')
    q('#altbase-mining-status').textContent = status
    q('#altbase-address-label').textContent = labels.altbasePayoutAddress
    q('#altbase-address').textContent = address || '—'
    const threadInput = q('#altbase-cpu-threads')
    const threadLimit = miner?.maxCpuThreads || 1
    altbaseMining.cpuThreads = Math.min(threadLimit, altbaseMining.cpuThreads)
    const threads = cpuRunning ? miner.cpuThreads || 1 : altbaseMining.cpuThreads
    threadInput.max = String(Math.max(threadLimit, threads))
    threadInput.value = String(threads)
    threadInput.disabled = locked || !miner?.maxCpuThreads
    q('#altbase-cpu-threads-field').hidden = device !== 'cpu'
    q('#altbase-cpu-threads-label').textContent = labels.cpuThreads
    q('#altbase-cpu-threads-output').textContent = threads + ' / ' + threadInput.max
    const metrics = q('#altbase-mining-metrics')
    metrics.hidden = device !== 'cpu'
    metrics.textContent = formatHashrate(miner?.hashrate ?? 0) + ' · ' + altbaseShareLabel(miner)
    const failure = q('#altbase-mining-error')
    failure.textContent = error || altbaseMining.statusError || (device === 'cpu' ? miner?.error : '') || ''
    failure.hidden = !failure.textContent
    const start = q('#altbase-cpu-start')
    start.textContent = labels.startCpuMining
    start.hidden = device !== 'cpu' || cpuRunning || gpuRunning
    start.disabled = locked || !address || !endpoint
    const stop = q('#altbase-cpu-stop')
    stop.textContent = cpuRunning ? labels.stopCpuMining : 'Stop GPU mining'
    stop.hidden = !cpuRunning && !gpuRunning
    stop.disabled = busy
    const startGpu = q('#altbase-gpu-start')
    const installed = choices.some(choice => choice.value === q('#altbase-gpu-miner').value &&
      state.installedMiners.some(miner => miner.state === 'verified' && miner.id === choice.miner.id && miner.version === choice.release.version))
    startGpu.textContent = installed ? labels.startGpuMining : 'Download GPU miner and start'
    startGpu.hidden = !gpu || gpuRunning || cpuRunning
    startGpu.disabled = locked || !address || !endpoint || !selectedMiner || !devices.length
    const settings = q('#altbase-external-settings')
    settings.hidden = !external || !endpoint || !address
    if (!settings.hidden) {
      const worker = value('#altbase-worker').trim()
      settings.textContent = ['Algorithm: ' + altbaseAlgorithms[algorithm].label, 'URL: ' + endpoint,
        'Worker: ' + address + (worker ? '.' + worker : ''),
        'Password: ' + (connection !== 'official' && value('#altbase-password') ? 'Use the password entered above' : 'x')].join('\n')
    } else settings.textContent = ''
  }

  function renderAltbaseActivity() {
    const row = q('#altbase-active-job')
    const wasVisible = !row.hidden
    const miner = altbaseMining.state
    const active = altbaseActive()
    row.hidden = !active || state.jobFilter === 'stopped'
    if (!row.hidden) {
      const labels = altbaseLabels()
      q('#altbase-job-algorithm').textContent = 'ALTB · ' + altbaseAlgorithms[miner.algorithm || 'sha256d'].label
      q('#altbase-job-threads').textContent = labels.cpuThreads + ' · ' + (miner.cpuThreads || 1)
      q('#altbase-job-shares').textContent = altbaseShareLabel(miner)
      q('#altbase-job-hashrate').textContent = formatHashrate(miner.hashrate)
      q('#altbase-job-status').textContent = altbasePhaseLabel(miner)
      q('#altbase-job-stop').setAttribute('aria-label', labels.stopCpuMining)
      q('#altbase-job-stop').disabled = altbaseMining.busy
    }
    const empty = q('.active-jobs .empty-state')
    if (empty && !row.hidden) empty.hidden = true
    if (empty && row.hidden && wasVisible) renderJobs()
    renderJobMetrics()
    if (active || wasVisible) scheduleMiniConsoleRefresh()
  }

  async function refreshAltbaseMining() {
    if (!hostReady || !state.status?.installed || altbaseMining.reading || altbaseMining.busy) return
    const revision = altbaseMining.revision
    altbaseMining.reading = true
    try {
      const [miner, identity] = await Promise.all([
        request('altbaseCpu', { action: 'status' }),
        !altbaseMining.address && q('[data-view="altbase"]').classList.contains('active')
          ? request('getMiningIdentity', { coinId: 'altbase', algorithm: 'sha256d' }).catch(() => null) : null,
      ])
      if (revision === altbaseMining.revision) {
        altbaseMining.state = miner
        altbaseMining.address = identity?.value || altbaseMining.address
        altbaseMining.statusError = ''
      }
    } catch (error) {
      if (revision === altbaseMining.revision) altbaseMining.statusError = error.message
    } finally {
      altbaseMining.reading = false
      renderAltbaseMining()
      renderAltbaseActivity()
    }
  }

  function altbaseJobSettings() {
    const { address, connection, algorithm, cpuThreads } = altbaseMining
    const endpoint = altbaseEndpoint()
    const worker = value('#altbase-worker').trim()
    if (!/^(?:0x00[0-7][a-f0-9]{37})$/i.test(address)) throw new Error('Unlock the wallet to use an ALTB reward address')
    if (!endpoint) throw new Error('Enter a valid Stratum URL')
    if (worker && !/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(worker)) throw new Error('Invalid Stratum worker name')
    const password = connection === 'official' ? 'x' : value('#altbase-password') || 'x'
    return { address, connection, algorithm, cpuThreads, endpoint, worker, password }
  }

  async function startAltbaseGpu() {
    const settings = altbaseJobSettings()
    const { miner, release } = altbaseGpuChoices().find(choice => choice.value === q('#altbase-gpu-miner').value) || {}
    const device = q('#altbase-gpu-device').value
    if (!miner || !release || !device) throw new Error('Select compatible KawPoW software and a GPU')
    const existing = (await request('listJobs')).find(job => job.id === altbaseJobId)
    if (existing && (existing.coinId !== 'altbase' || existing.algorithm !== 'kawpow')) throw new Error('The Altbase KawPoW job name is already in use')
    if (existing && ['running', 'paused'].includes(existing.runtimeState)) return
    const job = {
      schemaVersion: 1, id: altbaseJobId, name: 'Altbase Coin · KawPoW', coinId: 'altbase',
      network: 'mainnet', algorithm: 'kawpow', payoutAddress: settings.address, workerName: settings.worker || 'altbase',
      miner: { id: miner.id, version: release.version, adapterVersion: release.adapterVersion },
      profile: 'balanced', moduleConfigFile: altbaseJobId + '.job.json',
      pools: [{
        id: 'altbase-' + settings.connection, name: settings.connection === 'solo' ? 'Solo node' : settings.connection === 'custom' ? 'Custom pool' : 'Altbase pool',
        url: settings.endpoint, usernameTemplate: settings.worker ? '{wallet}.{worker}' : '{wallet}',
        ...(settings.password !== 'x' ? { passwordRef: 'pool-password' } : {}), priority: 0,
      }],
      devices: { mode: 'gpu', ids: [device], intensity: 'auto', temperatureLimitCelsius: 78 },
      api: { enabled: false, host: '127.0.0.1', port: 5000 },
      options: miner.id === 'rigel' ? { '--no-tui': true, '--no-colour': true } : {},
      runtime: { reconnectAttempts: 5, connectionTimeoutSeconds: 15, statisticsIntervalSeconds: 10, restartAfterCrash: false,
        restartDelaySeconds: 15, startWithWallet: false, keepRunningAfterWalletClose: false, pauseOnBattery: true,
        pauseForFullscreen: false, idleOnly: false, idleDelayMinutes: 10 },
    }
    await request('validateJob', { job })
    await request('saveJob', { job })
    if (settings.password !== 'x') await request('setSecret', { jobId: job.id, secretRef: 'pool-password', value: settings.password })
    const installed = state.installedMiners.some(entry => entry.id === miner.id && entry.version === release.version && entry.state === 'verified')
    if (!installed) await request('installMiner', { minerId: miner.id, version: release.version })
    await request('startJob', { jobId: job.id })
    await refreshData()
  }

  async function controlAltbaseCpu(action) {
    if (altbaseMining.busy) return
    altbaseMining.revision++
    altbaseMining.busy = true
    altbaseMining.error = ''
    renderAltbaseMining()
    renderAltbaseActivity()
    try {
      if (action === 'gpu') await startAltbaseGpu()
      else if (action === 'stop' && altbaseGpuActive()) {
        await request('stopJob', { jobId: altbaseJobId })
        await refreshData()
      } else {
        const params = action === 'start' ? { action, address: altbaseJobSettings() } : { action }
        const updated = await request('altbaseCpu', params)
        altbaseMining.state = { ...updated, officialPools: altbaseMining.state?.officialPools || updated.officialPools }
      }
    } catch (error) {
      altbaseMining.error = error.message
      if (q('[data-view="dashboard"]').classList.contains('active')) showError(error)
    } finally {
      altbaseMining.busy = false
      renderAltbaseMining()
      renderAltbaseActivity()
    }
  }

  q('#altbase-algorithm').addEventListener('change', event => {
    altbaseMining.algorithm = event.currentTarget.value
    if (altbaseMining.device === 'gpu' && altbaseMining.algorithm !== 'kawpow') altbaseMining.device = 'cpu'
    renderAltbaseMining()
  })
  q('#altbase-connection').addEventListener('change', event => {
    altbaseMining.connection = event.currentTarget.value
    q('#altbase-password').value = ''
    renderAltbaseMining()
  })
  q('#altbase-device').addEventListener('change', event => {
    altbaseMining.device = event.currentTarget.value
    renderAltbaseMining()
  })
  q('#altbase-endpoint').addEventListener('input', event => {
    altbaseMining.endpoints[altbaseEndpointKey()] = event.currentTarget.value
    renderAltbaseMining()
  })
  for (const key of ['worker', 'password']) q('#altbase-' + key).addEventListener('input', renderAltbaseMining)
  for (const key of ['gpu-miner', 'gpu-device']) q('#altbase-' + key).addEventListener('change', renderAltbaseMining)
  q('#altbase-cpu-threads').addEventListener('input', event => {
    altbaseMining.cpuThreads = Number(event.currentTarget.value)
    renderAltbaseMining()
  })
  q('#altbase-cpu-start').addEventListener('click', () => void controlAltbaseCpu('start'))
  q('#altbase-gpu-start').addEventListener('click', () => void controlAltbaseCpu('gpu'))
  q('#altbase-cpu-stop').addEventListener('click', () => void controlAltbaseCpu('stop'))
  q('#altbase-job-stop').addEventListener('click', () => void controlAltbaseCpu('stop'))
  window.setInterval(() => {
    if (q('.screen.active')?.matches('[data-view="altbase"], [data-view="dashboard"]')) void refreshAltbaseMining()
  }, 2500)

  qa('[data-screen]').forEach((button) => button.addEventListener('click', () => setScreen(button.dataset.screen)))

  const stepButtons = qa('.wizard-steps [data-step]')
  const stepPages = qa('[data-step-page]')
  const setStep = (step) => {
    closeThemedSelect()
    state.currentStep = Math.max(1, Math.min(totalSteps, Number(step)))
    state.maxStepReached = Math.max(state.maxStepReached, state.currentStep)
    stepButtons.forEach((button) => {
      const buttonStep = Number(button.dataset.step)
      button.classList.toggle('active', buttonStep === state.currentStep)
      button.classList.toggle('complete', buttonStep < state.currentStep)
      button.disabled = buttonStep > state.maxStepReached
    })
    stepPages.forEach((page) => page.classList.toggle('active', Number(page.dataset.stepPage) === state.currentStep))
    if (q('#wizard-position')) q('#wizard-position').textContent = `${state.currentStep} / ${totalSteps}`
    if (q('#wizard-prev')) q('#wizard-prev').disabled = state.currentStep === 1
    if (q('#wizard-next')) {
      q('#wizard-next').disabled = state.currentStep === totalSteps
      const label = q('#wizard-next span')
      if (label) label.textContent = state.currentStep === totalSteps - 1 ? 'Review' : 'Continue'
    }
    if (state.currentStep >= 5) syncRawConfig()
    q('.wallet-main')?.scrollTo({ top: 0, behavior: 'smooth' })
  }
  stepButtons.forEach((button) => button.addEventListener('click', () => {
    const target = Number(button.dataset.step)
    if (target <= state.maxStepReached) setStep(target)
  }))
  q('#wizard-prev')?.addEventListener('click', () => setStep(state.currentStep - 1))
  q('#wizard-next')?.addEventListener('click', () => {
    try {
      validateWizardStep(state.currentStep)
      setStep(state.currentStep + 1)
    } catch (error) { showError(error) }
  })

  const bindRange = (inputSelector, outputSelector, formatter) => {
    const input = q(inputSelector)
    const output = q(outputSelector)
    if (!input || !output) return
    const update = () => { output.textContent = formatter(Number(input.value)) }
    input.addEventListener('input', update)
    update()
  }
  bindRange('#intensity', '#intensity-output', (input) => input === 0 ? 'Auto' : `${input}%`)
  bindRange('#temp-limit', '#temp-output', (input) => `${input} C`)
  bindRange('#cpu-threads', '#cpu-threads-output', (input) => `${input} / ${q('#cpu-threads')?.max || input}`)

  qa('[data-hardware-tab]').forEach((button) => button.addEventListener('click', () => {
    const mode = button.dataset.hardwareTab
    qa('.hardware-tabs [data-hardware-tab]').forEach((tab) => tab.classList.toggle('active', tab.dataset.hardwareTab === mode))
    qa('[data-hardware-pane]').forEach((pane) => pane.classList.toggle('active', pane.dataset.hardwarePane === mode))
  }))
  qa('[data-config-mode]').forEach((button) => button.addEventListener('click', () => {
    const mode = button.dataset.configMode
    qa('[data-config-mode]').forEach((tab) => tab.classList.toggle('active', tab.dataset.configMode === mode))
    qa('[data-config-pane]').forEach((pane) => pane.classList.toggle('active', pane.dataset.configPane === mode))
    if (mode === 'raw') syncRawConfig()
  }))
  qa('.segmented button').forEach((button) => button.addEventListener('click', () => {
    const group = button.closest('.segmented')
    group?.querySelectorAll('button').forEach((item) => item.classList.remove('active'))
    button.classList.add('active')
  }))
  qa('[data-job-filter]').forEach((button) => button.addEventListener('click', () => {
    state.jobFilter = button.dataset.jobFilter || 'all'
    renderJobs()
  }))

  const selectedCoin = () => state.catalog?.coins.find((coin) => coin.id === value('#job-coin'))
  const updateForMiner = (minerId) => state.minerUpdates.find((entry) => entry.id === minerId)
  const effectiveReleases = (miner) => {
    const releases = [...(miner?.releases || [])]
    const update = updateForMiner(miner?.id)
    if (update?.installable === true && update.latestVersion && update.artifact && !releases.some((release) => release.version === update.latestVersion)) {
      const baseline = releases[0]
      if (baseline) releases.unshift({
        ...baseline,
        version: update.latestVersion,
        publishedAt: update.publishedAt || baseline.publishedAt,
        sourceUrl: update.sourceUrl || baseline.sourceUrl,
        artifacts: [update.artifact],
        upstream: true,
      })
    }
    return releases
  }
  const modesForAlgorithm = (coin, algorithm) => coin?.algorithmHardware?.[algorithm] || coin?.hardware || []
  const minerSupportsMode = (miner, mode) => mode === 'gpu'
    ? miner.hardware.some((item) => ['gpu', 'amd', 'nvidia', 'intel'].includes(item))
    : miner.hardware.includes(mode)
  const minerSupportsAlgorithm = (miner, algorithm, mode) => minerSupportsMode(miner, mode)
    && effectiveReleases(miner).some((release) => release.algorithms.includes(algorithm)
      && release.artifacts.some((artifact) => artifact.platform === state.status?.platform))
  const coinSupportsLocalMining = (coin) => (coin.localMinerIds || []).some((minerId) => {
    const miner = state.catalog?.miners.find((entry) => entry.id === minerId)
    return miner && coin.algorithms.some((algorithm) => modesForAlgorithm(coin, algorithm)
      .some((mode) => mode !== 'asic' && minerSupportsAlgorithm(miner, algorithm, mode)))
  })
  const modeDisplay = (mode) => mode === 'cpu' ? 'CPU' : mode === 'gpu' ? 'GPU' : 'ASIC'
  const coinIconMarkup = (coin, className = '') => {
    const filename = coinIconFiles[coin?.id]
    return filename
      ? `<span class="coin-icon ${escapeHtml(className)}" data-coin="${escapeHtml(coin.id)}" aria-hidden="true"><img src="assets/${escapeHtml(filename)}" alt="" draggable="false" /></span>`
      : `<span class="coin-icon coin-icon-fallback ${escapeHtml(className)}" data-coin="${escapeHtml(coin?.id || '')}" aria-hidden="true">${escapeHtml(coin?.ticker?.slice(0, 2) || '?')}</span>`
  }
  const minerIconMarkup = (miner) => {
    const id = String(miner?.id || '')
    const filename = minerIconFiles[id]
    return filename
      ? `<span class="miner-logo" data-miner="${escapeHtml(id)}" aria-hidden="true"><img src="assets/${escapeHtml(filename)}" alt="" draggable="false" /></span>`
      : `<span class="miner-logo miner-logo-fallback" data-miner="${escapeHtml(id)}" aria-hidden="true">${escapeHtml(String(miner?.displayName || id || '?')[0].toUpperCase())}</span>`
  }
  const horizontalWheelScrollers = new WeakSet()
  const bindHorizontalWheelScroller = (element) => {
    if (!element || horizontalWheelScrollers.has(element)) return
    horizontalWheelScrollers.add(element)
    element.addEventListener('wheel', (event) => {
      const maximum = Math.max(0, element.scrollWidth - element.clientWidth)
      if (maximum === 0) return
      let distance = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      if (!Number.isFinite(distance) || distance === 0) return
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) distance *= 24
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) distance *= element.clientWidth
      const next = Math.max(0, Math.min(maximum, element.scrollLeft + distance))
      if (Math.abs(next - element.scrollLeft) < 0.5) return
      event.preventDefault()
      element.scrollLeft = next
    }, { passive: false })
  }
  const localModesForCoin = (coin) => [...new Set((coin?.algorithms || []).flatMap((algorithm) => (
    modesForAlgorithm(coin, algorithm).filter((mode) => (
      mode !== 'asic'
      && (coin.localMinerIds || []).some((minerId) => {
        const miner = state.catalog?.miners.find((entry) => entry.id === minerId)
        return miner && minerSupportsAlgorithm(miner, algorithm, mode)
      })
    ))
  )))]
  const minerIsInstalled = (minerId, version) => state.installedMiners.some((entry) => (
    entry.id === minerId && entry.version === version && entry.state === 'verified'
  ))
  const formatDownloadSize = (bytes) => Number.isFinite(bytes) && bytes > 0
    ? `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
    : 'one download'
  const allPools = () => [...(state.customPools || []), ...(state.catalog?.pools || [])]
    .sort((left, right) => Number(right.recommended === true) - Number(left.recommended === true))
  const researchPoolCount = (coinId) => (state.catalog?.poolDirectory?.entries || [])
    .filter((entry) => entry.coinId === coinId).length
  const coinMiningAvailability = (coin) => {
    const local = coinSupportsLocalMining(coin)
    const readyPools = allPools().filter((pool) => (
      pool.coinId === coin.id
      && pool.endpoints?.length > 0
      && localModesForPool(pool).length > 0
    )).length
    const researchPools = researchPoolCount(coin.id)
    if (local && readyPools > 0) return { kind: 'ready', label: 'Ready', detail: `${readyPools} configured`, selectable: true }
    if (local) return { kind: 'setup', label: 'Pool setup', detail: `${researchPools || 'Known'} pools found`, selectable: true }
    if ((coin.hardware || []).every((mode) => mode === 'asic')) {
      return { kind: 'asic', label: 'ASIC', detail: `${researchPools || 'Known'} pools found`, selectable: false }
    }
    return { kind: 'adapter', label: 'Miner setup', detail: `${researchPools || 'Known'} pools found`, selectable: false }
  }
  const selectedMiner = () => {
    const id = q('input[name="miner"]:checked')?.value
    const miner = state.catalog?.miners.find((entry) => entry.id === id)
    const releases = effectiveReleases(miner)
    const release = releases.find((entry) => entry.version === value('#job-miner-version')) || releases[0]
    return miner && release ? { miner, release } : null
  }
  const selectedPool = () => {
    const id = q('input[name="pool"]:checked')?.value
    return allPools().find((entry) => entry.id === id) || null
  }
  const refreshMiningIdentity = async () => {
    clearTimeout(miningIdentityRetryTimer)
    const sequence = ++miningIdentitySequence
    const coinId = value('#job-coin')
    const algorithm = value('#job-algorithm')
    const output = q('#job-address')
    const copyButton = q('#copy-job-address')
    const label = q('#job-identity-label')
    const help = q('#job-identity-help')
    const status = q('#job-identity-status')
    if (!coinId || !algorithm) {
      state.miningIdentity = null
      if (output) output.textContent = 'Select a coin first'
      if (copyButton) copyButton.disabled = true
      if (status) status.textContent = 'Select a coin and algorithm to load its wallet identity.'
      return
    }
    if (state.miningIdentity?.coinId === coinId
      && state.miningIdentity?.algorithm === algorithm
      && state.miningIdentity?.value) {
      if (output) output.textContent = state.miningIdentity.value
      if (copyButton) copyButton.disabled = false
      return
    }
    state.miningIdentity = null
    if (output) output.textContent = 'Loading from wallet...'
    if (copyButton) copyButton.disabled = true
    if (status) status.textContent = 'Loading the public mining identity from Altbase Wallet...'
    try {
      const identity = await request('getMiningIdentity', { coinId, algorithm })
      if (sequence !== miningIdentitySequence || value('#job-coin') !== coinId || value('#job-algorithm') !== algorithm) return
      if (!identity || identity.coinId !== coinId || identity.algorithm !== algorithm || !['payout-address', 'public-identity'].includes(identity.kind)) {
        throw new Error('Wallet returned an invalid mining identity')
      }
      const publicValue = String(identity.value || '').trim()
      if (publicValue.length < 8 || /\s/.test(publicValue)) throw new Error('Wallet returned an invalid public mining identity')
      state.miningIdentity = identity
      if (output) output.textContent = publicValue
      if (copyButton) copyButton.disabled = false
      if (label) label.textContent = identity.kind === 'public-identity' ? 'Wallet public identity' : 'Wallet payout address'
      if (help) help.textContent = identity.kind === 'public-identity'
        ? 'Selected automatically for this mining protocol. There is no manual identity entry.'
        : 'Selected automatically from the active wallet. There is no manual address entry.'
      if (status) status.textContent = identity.kind === 'public-identity'
        ? 'Public mining identity loaded from the active wallet.'
        : 'Payout address loaded from the active wallet.'
      state.rawDirty = false
      syncRawConfig()
      if (q('#quick-start-dialog')?.open) renderQuickStart()
    } catch (error) {
      if (sequence !== miningIdentitySequence) return
      if (label) label.textContent = coinId === 'qubic' ? 'Wallet public identity' : 'Wallet payout address'
      if (status) status.textContent = error instanceof Error ? error.message : String(error)
      if (output) output.textContent = 'Waiting for wallet...'
      if (copyButton) copyButton.disabled = true
      if (q('#quick-start-dialog')?.open) renderQuickStart()
      miningIdentityRetryTimer = setTimeout(() => {
        if (value('#job-coin') === coinId && value('#job-algorithm') === algorithm) void refreshMiningIdentity()
      }, 2_500)
    }
  }

  const setSelectOptions = (select, options, preferred) => {
    if (!select) return
    select.innerHTML = options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('')
    if (options.some((option) => option.value === preferred)) select.value = preferred
    syncThemedSelect(select)
  }

  const renderCoinOptions = () => {
    const preferred = state.userSelectedCoinId || state.context.selectedCoinId || value('#job-coin') || 'zano'
    const locallySupported = (state.catalog?.coins || []).filter(coinSupportsLocalMining)
    const selectedId = locallySupported.some((coin) => coin.id === preferred) ? preferred : locallySupported[0]?.id || ''
    setSelectOptions(q('#job-coin'), locallySupported.map((coin) => ({
      value: coin.id,
      label: `${coin.name} (${coin.ticker})`,
    })), selectedId)
    const choices = q('#job-coin-choices')
    if (choices) {
      const coinOptions = state.catalog?.coins || []
      const orderedCoinOptions = [
        ...coinOptions.filter((coin) => coin.id === selectedId),
        ...coinOptions.filter((coin) => coin.id !== selectedId),
      ]
      choices.innerHTML = orderedCoinOptions.map((coin) => {
        const modes = localModesForCoin(coin).map(modeDisplay)
        const selected = coin.id === selectedId
        const availability = coinMiningAvailability(coin)
        return `<button type="button" class="coin-choice ${selected ? 'selected' : ''} ${availability.selectable ? '' : 'needs-setup'}" data-job-coin="${escapeHtml(coin.id)}" data-coin-selectable="${availability.selectable}" role="radio" aria-checked="${selected}">${coinIconMarkup(coin)}<span><strong>${escapeHtml(coin.name)}</strong><small>${escapeHtml(modes.length ? modes.join(' / ') : coin.hardware.map(modeDisplay).join(' / '))} - ${escapeHtml(availability.detail)}</small></span><em class="coin-availability ${escapeHtml(availability.kind)}">${escapeHtml(availability.label)}</em><i data-lucide="check"></i></button>`
      }).join('')
      qa('[data-job-coin]', choices).forEach((button) => button.addEventListener('click', () => {
        const coin = state.catalog?.coins.find((entry) => entry.id === button.dataset.jobCoin)
        const availability = coin ? coinMiningAvailability(coin) : null
        if (!availability?.selectable) {
          showToast(`${coin?.name || 'This coin'} is mineable and ${availability?.detail || 'pools are known'}, but its ${availability?.kind === 'asic' ? 'ASIC device' : 'local miner adapter'} is not managed by the wallet yet.`)
          return
        }
        const select = q('#job-coin')
        if (!select || select.value === button.dataset.jobCoin) return
        select.value = button.dataset.jobCoin
        select.dispatchEvent(new Event('change', { bubbles: true }))
      }))
    }
    const note = q('#coin-support-note')
    if (note) note.textContent = `All ${state.catalog?.coins?.length || 0} wallet coins are mineable. Status shows whether Altbase can launch them locally now.`
    const coin = selectedCoin()
    const supported = coin?.hardware || []
    if (!supported.includes(state.hardwareMode)) state.hardwareMode = supported.includes('gpu') ? 'gpu' : supported.includes('cpu') ? 'cpu' : supported[0] || 'gpu'
    renderHardwareModes()
    renderAlgorithmOptions()
    refreshIcons()
  }

  const renderHardwareModes = () => {
    const coin = selectedCoin()
    const supported = new Set(coin?.hardware || [])
    qa('[data-hardware-mode]').forEach((button) => {
      const mode = button.dataset.hardwareMode
      const coinSupports = supported.has(mode)
      const locallyManaged = mode !== 'asic'
      button.disabled = !coinSupports || !locallyManaged
      button.classList.toggle('active', mode === state.hardwareMode && coinSupports && locallyManaged)
      button.setAttribute('aria-checked', String(mode === state.hardwareMode && coinSupports && locallyManaged))
      const status = q('em', button)
      if (status) status.textContent = !coinSupports ? 'Not supported' : locallyManaged ? 'Available' : 'External setup'
    })
    const note = q('#hardware-compatibility span')
    if (!note || !coin) return
    if (coin.id === 'zano') note.textContent = 'Zano ProgPoWZ is GPU-only. CPU and ASIC modes are disabled because they cannot produce valid Zano work.'
    else if (supported.has('cpu') && supported.has('gpu')) note.textContent = `${coin.name} supports CPU and GPU algorithms. Changing hardware also changes the compatible algorithms and miner list.`
    else if (supported.has('gpu')) note.textContent = `${coin.name} is configured for GPU mining. CPU miners are excluded from this job.`
    else if (supported.has('cpu')) note.textContent = `${coin.name} is configured for CPU mining. GPU miners are excluded from this job.`
    else note.textContent = `${coin.name} requires external ASIC hardware, which is not launched as a local process.`
  }

  const selectHardwareMode = (mode) => {
    const coin = selectedCoin()
    if (!coin?.hardware?.includes(mode)) throw new Error(`${coin?.name || 'This coin'} does not support ${modeDisplay(mode)} mining`)
    if (mode === 'asic') throw new Error('ASIC hardware is configured on the external device and is not launched by the local miner module')
    state.hardwareMode = mode
    state.rawDirty = false
    renderHardwareModes()
    renderAlgorithmOptions()
    renderHardware()
  }

  qa('[data-hardware-mode]').forEach((button) => button.addEventListener('click', () => {
    try { selectHardwareMode(button.dataset.hardwareMode) } catch (error) { showError(error) }
  }))

  const renderAlgorithmOptions = () => {
    const coin = selectedCoin()
    const previous = value('#job-algorithm')
    const algorithms = (coin?.algorithms || []).filter((algorithm) => {
      if (!modesForAlgorithm(coin, algorithm).includes(state.hardwareMode)) return false
      return (coin?.localMinerIds || []).some((minerId) => {
        const miner = state.catalog?.miners.find((entry) => entry.id === minerId)
        return miner && minerSupportsAlgorithm(miner, algorithm, state.hardwareMode)
      })
    })
    setSelectOptions(q('#job-algorithm'), algorithms.map((algorithm) => ({ value: algorithm, label: `${algorithm} - ${modeDisplay(state.hardwareMode)}` })), previous)
    renderMinerChoices()
    renderPoolChoices()
    void refreshMiningIdentity()
    const nextJobName = `${coin?.name || 'Mining'} ${modeDisplay(state.hardwareMode)}`
    const nextConfigFile = `${coin?.id || 'mining'}-${state.hardwareMode}.job.json`
    if (q('#job-name') && (!q('#job-name').value || q('#job-name').value === state.autoJobName)) {
      const hardware = modeDisplay(state.hardwareMode)
      q('#job-name').value = `${coin?.name || 'Mining'} ${hardware}`
      state.autoJobName = nextJobName
    }
    if (q('#job-config-file') && (!q('#job-config-file').value || q('#job-config-file').value === state.autoConfigFile)) {
      q('#job-config-file').value = nextConfigFile
      state.autoConfigFile = nextConfigFile
    }
    syncRawConfig()
  }

  const developerFeeFor = (release, algorithm) => release.developerFeeByAlgorithm?.[algorithm] ?? release.developerFeePercent

  const renderMinerChoices = () => {
    const coin = selectedCoin()
    const algorithm = value('#job-algorithm')
    const available = (state.catalog?.miners || []).filter((miner) => (
      coin?.localMinerIds?.includes(miner.id)
      && minerSupportsMode(miner, state.hardwareMode)
      && effectiveReleases(miner).some((release) => release.algorithms.includes(algorithm) && release.artifacts.some((artifact) => artifact.platform === state.status?.platform))
    ))
    const container = q('#job-miner-choices')
    if (!container) return
    if (available.length === 0) {
      container.innerHTML = `<div class="empty-state"><strong>No compatible miner</strong><small>No ${escapeHtml(modeDisplay(state.hardwareMode))} artifact for ${escapeHtml(coin?.name || 'this coin')} and ${escapeHtml(algorithm || 'the selected algorithm')} is available on ${escapeHtml(state.status?.platform || 'this platform')}.</small></div>`
      setSelectOptions(q('#job-miner-version'), [], '')
      renderArtifactDetails()
      return
    }
    const current = q('input[name="miner"]:checked')?.value
    container.innerHTML = available.map((miner, index) => {
      const release = effectiveReleases(miner)[0]
      const active = miner.id === current || (!current && index === 0)
      const installed = minerIsInstalled(miner.id, release.version)
      return `<div class="miner-choice ${active ? 'selected' : ''}" data-select-job-miner="${escapeHtml(miner.id)}" role="radio" aria-checked="${active}" tabindex="0"><input type="radio" name="miner" value="${escapeHtml(miner.id)}" ${active ? 'checked' : ''}/>${minerIconMarkup(miner)}<span><strong>${escapeHtml(miner.displayName)}</strong><small>${escapeHtml(miner.publisher)} - ${escapeHtml(miner.hardware.join('/'))}</small><span class="tag-row"><em>${escapeHtml(algorithm)}</em><em>${escapeHtml(developerFeeFor(release, algorithm))}% dev fee</em></span></span><span class="miner-version">${escapeHtml(release.version)}</span><em class="status-pill ${installed ? 'ready' : 'muted'}"><i data-lucide="${installed ? 'circle-check' : 'download'}"></i>${installed ? ' Installed' : ' Downloads on start'}</em></div>`
    }).join('')
    qa('input[name="miner"]', container).forEach((input) => input.addEventListener('change', () => {
      qa('.miner-choice', container).forEach((row) => {
        const selected = row.contains(input)
        row.classList.toggle('selected', selected)
        row.setAttribute('aria-checked', String(selected))
      })
      renderMinerVersions()
      renderArtifactDetails()
      syncRawConfig()
    }))
    const selectMiner = (row) => {
      const radio = q(`input[name="miner"][value="${CSS.escape(row.dataset.selectJobMiner)}"]`, container)
      if (!radio) return
      radio.checked = true
      radio.dispatchEvent(new Event('change', { bubbles: true }))
    }
    qa('[data-select-job-miner]', container).forEach((row) => {
      row.addEventListener('click', () => selectMiner(row))
      row.addEventListener('keydown', (event) => {
        if (!['Enter', ' '].includes(event.key)) return
        event.preventDefault()
        selectMiner(row)
      })
    })
    renderMinerVersions()
    renderArtifactDetails()
    refreshIcons()
  }

  const renderMinerVersions = () => {
    const id = q('input[name="miner"]:checked')?.value
    const miner = state.catalog?.miners.find((entry) => entry.id === id)
    const releases = effectiveReleases(miner)
    setSelectOptions(q('#job-miner-version'), releases.map((release) => ({ value: release.version, label: `${release.version} - ${release.upstream ? 'GitHub latest' : release.channel}` })), releases[0]?.version)
    renderArtifactDetails()
  }

  const renderArtifactDetails = () => {
    const selected = selectedMiner()
    const artifact = selected?.release.artifacts.find((entry) => entry.platform === state.status?.platform)
    const source = q('#artifact-source')
    if (source) {
      source.textContent = selected?.miner.sourceUrl ? new URL(selected.miner.sourceUrl).host + new URL(selected.miner.sourceUrl).pathname : 'Select a compatible miner'
      source.href = selected?.miner.sourceUrl || '#'
    }
    if (q('#artifact-name')) q('#artifact-name').textContent = artifact
      ? `${decodeURIComponent(new URL(artifact.url).pathname.split('/').pop())}${Number.isFinite(artifact.size) ? ` - ${(artifact.size / 1024 / 1024).toFixed(1)} MB` : ''}`
      : 'Not available for this platform'
    if (q('#artifact-sha')) q('#artifact-sha').textContent = artifact?.sha256
      ? `Publisher reference: ${artifact.sha256.slice(0, 16)}...${artifact.sha256.slice(-16)}`
      : 'Publisher checksum not required'
    if (q('#artifact-license')) q('#artifact-license').textContent = selected ? `${selected.release.license} - ${developerFeeFor(selected.release, value('#job-algorithm'))}% developer fee` : '--'
    if (q('#adapter-schema')) q('#adapter-schema').innerHTML = `<i data-lucide="badge-check"></i> ${escapeHtml(selected ? `${selected.miner.displayName} adapter ${selected.release.adapterVersion}` : 'Adapter schema')}`
    updateApiControls()
    refreshIcons()
  }

  const updateApiControls = () => {
    const selected = selectedMiner()
    const cpuInput = q('#cpu-threads')
    if (cpuInput) {
      cpuInput.max = String(Math.max(1, Number(state.hardware?.cpu?.logicalThreads || 1)))
    }
    const supported = selected?.miner.secureLocalApi === true
    const enabled = q('#job-api-enabled')
    const port = q('#job-api-port')
    const note = q('#job-api-note')
    if (!enabled || !port) return
    if (!supported) {
      if (!enabled.disabled) enabled.dataset.previousChecked = String(enabled.checked)
      enabled.checked = false
      enabled.disabled = true
      port.disabled = true
      if (note) note.textContent = selected ? selected.miner.id === 'nonsenseminer' ? 'Nonsense reports its speed through the miner log; no HTTP statistics API is needed.' : `${selected.miner.displayName} cannot restrict its API to localhost, so the API is disabled.` : 'Select a miner to configure its local API.'
      return
    }
    enabled.disabled = false
    port.disabled = false
    if (enabled.dataset.previousChecked !== undefined) {
      enabled.checked = enabled.dataset.previousChecked === 'true'
      delete enabled.dataset.previousChecked
    }
    if (note) note.textContent = 'Bound to localhost; never exposed to the network.'
  }

  const fillPoolFields = (pool) => {
    const endpoint = pool?.endpoints.find((item) => item.tls) || pool?.endpoints[0]
    if (!endpoint) return
    const parsed = new URL(endpoint.url)
    const protocol = parsed.protocol.replace(':', '')
    const port = parsed.port || (protocol === 'wss' || protocol === 'https' ? '443' : protocol === 'http' ? '80' : '')
    q('#job-pool-host').value = parsed.hostname
    q('#job-pool-port').value = port
    q('#job-pool-protocol').value = protocol
    syncThemedSelect(q('#job-pool-protocol'))
    q('#job-pool-username-template').value = pool.usernameTemplate || '{wallet}.{worker}'
    state.poolDraft.key = `${value('#job-coin')}:${value('#job-algorithm')}`
    state.poolDraft.host = parsed.hostname
    state.poolDraft.port = port
    state.poolDraft.protocol = protocol
    state.poolDraft.endpointUrl = endpoint.url
    state.poolDraft.customized = false
  }

  const renderPoolChoices = () => {
    const coinId = value('#job-coin')
    const algorithm = value('#job-algorithm')
    const pools = allPools().filter((pool) => pool.coinId === coinId && pool.algorithm === algorithm && pool.endpoints.length > 0)
    const selectionKey = `${coinId}:${algorithm}`
    const container = q('#job-pool-choices')
    if (!container) return
    if (pools.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>No verified preset endpoint</strong><small>Enter a custom pool host, port and protocol below.</small></div>'
      if (state.poolDraft.key !== selectionKey) state.poolDraft = { key: selectionKey, host: '', port: '', protocol: 'stratum+tcp', endpointUrl: '', customized: true }
      q('#job-pool-host').value = state.poolDraft.host
      q('#job-pool-port').value = state.poolDraft.port
      q('#job-pool-protocol').value = state.poolDraft.protocol || 'stratum+tcp'
      syncThemedSelect(q('#job-pool-protocol'))
      q('#job-pool-username-template').value = '{wallet}.{worker}'
      return
    }
    const current = q('input[name="pool"]:checked')?.value
    container.innerHTML = pools.map((pool, index) => {
      const active = pool.id === current || (!current && index === 0)
      const endpoint = pool.endpoints.find((item) => item.tls) || pool.endpoints[0]
      const failed = Boolean(state.poolFailures[pool.id])
      return `<div class="pool-choice ${active ? 'selected' : ''} ${failed ? 'connection-failed' : ''}"><input type="radio" name="pool" value="${escapeHtml(pool.id)}" ${active ? 'checked' : ''}/><span><strong>${escapeHtml(pool.displayName)}</strong><small>${escapeHtml(pool.region.toUpperCase())} - ${escapeHtml(pool.mode.toUpperCase())} - ${endpoint.url.startsWith('grpc:') ? 'Node RPC' : endpoint.tls ? 'TLS' : 'TCP'}</small></span><span><b>${escapeHtml(poolFeeLabel(pool))}</b><small>published fee</small></span><span><b>${pool.custom ? 'Custom' : 'Preset'}</b><small>${pool.custom ? 'saved locally' : 'configured endpoint'}</small></span><span class="status-pill ${failed ? 'warning' : 'ready'}">${failed ? 'Connection failed' : 'Available'}</span><button type="button" class="button secondary small choice-use-button" data-use-job-pool="${escapeHtml(pool.id)}">${failed ? 'Retry' : 'Use'}</button></div>`
    }).join('')
    qa('input[name="pool"]', container).forEach((input) => input.addEventListener('change', () => {
      qa('.pool-choice', container).forEach((row) => row.classList.toggle('selected', row.contains(input)))
      fillPoolFields(selectedPool())
      syncRawConfig()
    }))
    qa('[data-use-job-pool]', container).forEach((button) => button.addEventListener('click', () => {
      const radio = q(`input[name="pool"][value="${CSS.escape(button.dataset.useJobPool)}"]`, container)
      if (!radio) return
      radio.checked = true
      radio.dispatchEvent(new Event('change', { bubbles: true }))
      showToast(`${selectedPool()?.displayName || 'Pool'} selected`)
    }))
    fillPoolFields(selectedPool() || pools[0])
  }

  const slug = (input) => String(input || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 56) || `mining-${Date.now().toString(36)}`

  const poolEndpointValues = () => {
    let generatedPool = null
    if (state.currentStep >= 5) {
      try { generatedPool = JSON.parse(value('#job-raw-config')).pools?.[0] || null } catch {}
    }
    const pool = selectedPool()
    if (pool && !state.poolDraft.customized) {
      const endpoint = pool.endpoints.find((item) => item.tls) || pool.endpoints[0]
      if (endpoint) {
        const parsed = new URL(endpoint.url)
        return {
          hostValue: parsed.hostname,
          port: Number(parsed.port || (parsed.protocol === 'wss:' || parsed.protocol === 'https:' ? 443 : parsed.protocol === 'http:' ? 80 : 0)),
          url: endpoint.url,
          customized: false,
        }
      }
    }
    if (generatedPool?.url) {
      const parsed = new URL(generatedPool.url)
      return {
        hostValue: parsed.hostname,
        port: Number(parsed.port || (parsed.protocol === 'wss:' || parsed.protocol === 'https:' ? 443 : parsed.protocol === 'http:' ? 80 : 0)),
        url: generatedPool.url,
        customized: true,
      }
    }
    const hostValue = (value('#job-pool-host') || state.poolDraft.host || '').trim()
    const rawPort = value('#job-pool-port') || state.poolDraft.port
    const parsedPort = Number(rawPort)
    const protocol = value('#job-pool-protocol', state.poolDraft.protocol || 'stratum+tcp')
    return {
      hostValue,
      port: Number.isFinite(parsedPort) ? Math.round(parsedPort) : 0,
      url: `${protocol}://${hostValue}:${Number.isFinite(parsedPort) ? Math.round(parsedPort) : 0}`,
      customized: true,
    }
  }

  const buildJob = () => {
    const coin = selectedCoin()
    const selected = selectedMiner()
    if (!coin) throw new Error('Select a mining coin')
    if (!selected) throw new Error(`No wallet-managed miner is configured for ${coin.name}`)
    const { hostValue, port, url: poolUrl, customized: poolCustomized } = poolEndpointValues()
    if (!hostValue || port < 1 || port > 65535) throw new Error('Enter a valid pool host and port')
    const payoutAddress = String(state.miningIdentity?.value || '').trim()
    if (!state.miningIdentity
      || state.miningIdentity.coinId !== coin.id
      || state.miningIdentity.algorithm !== value('#job-algorithm')
      || state.miningIdentity.value !== payoutAddress
      || payoutAddress.length < 8
      || /\s/.test(payoutAddress)) {
      throw new Error('Wait until Altbase Wallet provides the public mining identity')
    }
    const workerName = value('#job-worker', 'Altbase-PC').trim()
    const pool = selectedPool()
    const poolPassword = value('#job-pool-password', 'x')
    const usernameTemplate = value('#job-pool-username-template', pool?.usernameTemplate || '{wallet}.{worker}').trim()
    if (!usernameTemplate.includes('{wallet}') || /[{}]/.test(usernameTemplate.replaceAll('{wallet}', '').replaceAll('{worker}', ''))) {
      throw new Error('Pool username template must contain {wallet} and may also contain {worker}')
    }
    const id = state.editingJobId || slug(value('#job-name'))
    const configFile = value('#job-config-file', `${id}.job.json`).trim()
    const isCpu = state.hardwareMode === 'cpu'
    if (!modesForAlgorithm(coin, value('#job-algorithm')).includes(state.hardwareMode)) throw new Error(`${value('#job-algorithm')} is not compatible with ${modeDisplay(state.hardwareMode)}`)
    if (!minerSupportsMode(selected.miner, state.hardwareMode)) throw new Error(`${selected.miner.displayName} does not support ${modeDisplay(state.hardwareMode)} mode`)
    const selectedDevices = isCpu ? ['cpu:0'] : qa('#hardware-device-list input[data-device-id]:checked').map((input) => input.dataset.deviceId)
    if (selectedDevices.length === 0) throw new Error(`Select at least one detected ${modeDisplay(state.hardwareMode)} device`)
    const options = ['nonsenseminer', 'qli-client'].includes(selected.miner.id)
      ? {}
      : selected.miner.id === 'xmrig'
      ? { '--no-color': true, '--print-time': numberValue('#job-stats-interval', 10), '--log-file': `logs/${id}.log` }
      : selected.miner.id === 'rigel'
        ? { '--no-colour': true, '--no-tui': true, '--hashrate-avg': numberValue('#job-stats-interval', 10), '--log-file': `logs/${id}.log` }
        : { '--log-file': `logs/${id}.log`, '--log-file-mode': 1 }
    return {
      schemaVersion: 1,
      id,
      name: value('#job-name').trim(),
      coinId: coin.id,
      network: value('#job-network', 'mainnet'),
      algorithm: value('#job-algorithm'),
      payoutAddress,
      workerName,
      miner: { id: selected.miner.id, version: selected.release.version, adapterVersion: selected.release.adapterVersion },
      profile: value('#job-profile', 'balanced'),
      moduleConfigFile: configFile,
      pools: [{
        id: pool && !poolCustomized ? pool.id : `${coin.id}-custom`,
        name: pool && !poolCustomized ? pool.displayName : 'Custom pool',
        url: poolUrl,
        usernameTemplate,
        ...(poolPassword && poolPassword !== 'x' ? { passwordRef: 'pool-password' } : {}),
        priority: 0,
      }],
      devices: {
        mode: state.hardwareMode,
        ids: selectedDevices,
        intensity: numberValue('#intensity', 0) === 0 ? 'auto' : numberValue('#intensity', 100),
        ...(isCpu ? { cpuThreads: numberValue('#cpu-threads', 1) } : {
          temperatureLimitCelsius: numberValue('#temp-limit', 78),
        }),
      },
      api: { enabled: selected.miner.secureLocalApi === true && checked('#job-api-enabled'), host: '127.0.0.1', port: numberValue('#job-api-port', 5000) },
      options,
      runtime: {
        reconnectAttempts: numberValue('#job-reconnects', 5),
        connectionTimeoutSeconds: numberValue('#job-timeout', 15),
        statisticsIntervalSeconds: numberValue('#job-stats-interval', 10),
        restartAfterCrash: checked('#job-restart'),
        restartDelaySeconds: numberValue('#job-restart-delay', 15),
        startWithWallet: checked('#job-start-wallet'),
        keepRunningAfterWalletClose: false,
        pauseOnBattery: checked('#job-pause-battery'),
        pauseForFullscreen: false,
        idleOnly: checked('#job-idle-only'),
        idleDelayMinutes: numberValue('#job-idle-delay', 10),
      },
    }
  }

  const validateWizardStep = (step) => {
    const coin = selectedCoin()
    if (!coin) throw new Error('Select a supported mining coin')
    const algorithm = value('#job-algorithm')
    if (!algorithm || !modesForAlgorithm(coin, algorithm).includes(state.hardwareMode)) {
      throw new Error(`Select a ${modeDisplay(state.hardwareMode)} algorithm supported by ${coin.name}`)
    }
    if (step === 1) {
      const payoutAddress = String(state.miningIdentity?.value || '').trim()
      if (!state.miningIdentity
        || state.miningIdentity.coinId !== coin.id
        || state.miningIdentity.algorithm !== algorithm
        || state.miningIdentity.value !== payoutAddress) {
        throw new Error('Wait until Altbase Wallet provides the public mining identity')
      }
      return
    }
    if (step === 2) {
      const devices = state.hardwareMode === 'cpu'
        ? ['cpu:0']
        : qa('#hardware-device-list input[data-device-id]:checked').map((input) => input.dataset.deviceId)
      if (devices.length === 0) throw new Error(`Select at least one detected ${modeDisplay(state.hardwareMode)} device`)
      return
    }
    if (step === 3) {
      const selected = selectedMiner()
      if (!selected || !minerSupportsAlgorithm(selected.miner, algorithm, state.hardwareMode)) {
        throw new Error(`Select a compatible ${modeDisplay(state.hardwareMode)} miner`)
      }
      return
    }
    if (step === 4) {
      const { hostValue, port } = poolEndpointValues()
      if (!hostValue || port < 1 || port > 65535) throw new Error('Enter a valid pool host and port')
      buildJob()
      return
    }
    if (step >= 5) currentJob()
  }

  const currentJob = () => {
    if (state.rawDirty) {
      const raw = JSON.parse(value('#job-raw-config'))
      const coinId = value('#job-coin')
      const algorithm = value('#job-algorithm')
      if (!state.miningIdentity || state.miningIdentity.coinId !== coinId || state.miningIdentity.algorithm !== algorithm) {
        throw new Error('Wallet mining identity is not ready')
      }
      if (raw.coinId !== coinId || raw.algorithm !== algorithm) {
        throw new Error('Change the coin or algorithm with the wizard controls so the wallet can refresh its public mining identity')
      }
      return { ...raw, payoutAddress: state.miningIdentity.value }
    }
    return buildJob()
  }

  const syncRawConfig = () => {
    if (state.rawDirty) return
    try {
      const job = buildJob()
      if (q('#job-raw-config')) q('#job-raw-config').value = JSON.stringify(job, null, 2)
      const selected = selectedMiner()
      const resolved = qa('.resolved-config code')
      const resolvedDetails = qa('[data-resolved-detail]')
      if (resolved[0]) resolved[0].textContent = job.pools[0].url
      if (resolved[1]) resolved[1].textContent = job.pools[0].usernameTemplate
      if (resolved[2]) resolved[2].textContent = '{default: x}'
      if (resolved[3]) resolved[3].textContent = job.devices.ids.join(', ')
      const username = job.pools[0].usernameTemplate.replaceAll('{wallet}', job.payoutAddress).replaceAll('{worker}', job.workerName)
      if (resolvedDetails[0]) resolvedDetails[0].textContent = selectedPool() && !poolEndpointValues().customized
        ? (selectedPool().custom ? 'Saved custom pool' : 'Verified catalog preset')
        : 'Custom endpoint'
      if (resolvedDetails[1]) resolvedDetails[1].textContent = username.length > 32 ? `${username.slice(0, 15)}...${username.slice(-12)}` : username
      if (resolvedDetails[2]) resolvedDetails[2].textContent = job.pools[0].passwordRef ? 'Encrypted operating-system secret' : 'Miner default password'
      if (resolvedDetails[3]) resolvedDetails[3].textContent = job.devices.mode === 'cpu' ? `${job.devices.cpuThreads} CPU threads` : `${job.devices.ids.length} selected GPU${job.devices.ids.length === 1 ? '' : 's'}`
      if (q('#generated-job-file')) q('#generated-job-file').textContent = `jobs/${job.id}/${job.moduleConfigFile}`
      if (state.currentStep >= 5) scheduleCompiledPreview(job)
      renderReview(job, selected)
    } catch {
      // The validation action displays incomplete fields.
    }
  }

  const applyCompiledPreview = (result) => {
    if (q('#compiled-executable')) q('#compiled-executable').textContent = result?.preview?.executableRelativePath || 'Adapter did not return an executable preview'
    if (q('#compiled-arguments')) q('#compiled-arguments').textContent = result?.preview?.args ? JSON.stringify(result.preview.args) : 'Adapter did not return an argument preview'
    if (q('#generated-job-status')) q('#generated-job-status').textContent = 'Validated'
    const validation = q('#config-validation')
    if (validation) {
      q('strong', validation).textContent = 'Schema valid'
      q('small', validation).textContent = `${result.generatedFiles.length} generated file(s); direct process launch, shell disabled.`
      validation.classList.remove('invalid')
    }
  }

  const scheduleCompiledPreview = (job) => {
    clearTimeout(compilePreviewTimer)
    const sequence = ++compilePreviewSequence
    if (q('#generated-job-status')) q('#generated-job-status').textContent = 'Validating...'
    compilePreviewTimer = setTimeout(async () => {
      try {
        const result = await request('validateJob', { job })
        if (sequence === compilePreviewSequence) applyCompiledPreview(result)
      } catch (error) {
        if (sequence !== compilePreviewSequence) return
        if (q('#generated-job-status')) q('#generated-job-status').textContent = 'Invalid'
        const validation = q('#config-validation')
        if (validation) {
          q('strong', validation).textContent = 'Validation failed'
          q('small', validation).textContent = error instanceof Error ? error.message : String(error)
          validation.classList.add('invalid')
        }
      }
    }, 120)
  }

  const renderReview = (job, selected = selectedMiner()) => {
    const coin = selectedCoin()
    const pool = selectedPool()
    const artifact = selected?.release.artifacts.find((entry) => entry.platform === state.status?.platform)
    const devices = job.devices.mode === 'cpu'
      ? `${state.hardware?.cpu?.model || 'CPU'} - ${job.devices.cpuThreads} threads`
      : job.devices.ids.map((id) => state.hardware?.gpus?.find((gpu) => gpu.id === id)?.renderer || `GPU ${id}`).join(', ')
    const set = (selector, text) => { const node = q(selector); if (node) node.textContent = text }
    set('[data-review="coin"]', coin ? `${coin.name} (${coin.ticker})` : '--')
    set('[data-review-detail="coin"]', `${job.network} - ${job.algorithm} - ${modeDisplay(job.devices.mode)}`)
    set('[data-review="device"]', devices)
    set('[data-review-detail="device"]', job.devices.mode === 'cpu' ? `${job.devices.cpuThreads} threads` : `${job.devices.ids.length} selected GPU${job.devices.ids.length === 1 ? '' : 's'} - ${job.devices.temperatureLimitCelsius} C limit`)
    set('[data-review="miner"]', selected ? `${selected.miner.displayName} ${selected.release.version}` : '--')
    set('[data-review-detail="miner"]', selected ? `${selected.release.license} - ${developerFeeFor(selected.release, value('#job-algorithm'))}% developer fee` : '--')
    set('[data-review="pool"]', pool?.displayName || job.pools[0]?.name || 'Custom pool')
    set('[data-review-detail="pool"]', job.pools[0]?.url || '--')
    set('[data-review="payout"]', job.payoutAddress.length > 18 ? `${job.payoutAddress.slice(0, 9)}...${job.payoutAddress.slice(-7)}` : job.payoutAddress)
    set('[data-review="config"]', `${job.profile} - ${job.api.enabled ? 'localhost API' : 'API disabled'}`)
    const installed = state.installedMiners.some((entry) => entry.id === job.miner.id && entry.version === job.miner.version && entry.state !== 'invalid')
    set('#review-download-title', installed ? 'Miner already installed' : 'Miner download required')
    set('#review-download-detail', selected ? `${selected.miner.displayName} ${selected.release.version} from ${selected.miner.publisher}` : 'Select compatible miner software.')
    set('#review-download-size', installed
      ? 'Ready'
      : artifact && Number.isFinite(artifact.size)
        ? `${(artifact.size / 1024 / 1024).toFixed(1)} MB`
        : 'Direct')
  }

  const setProgress = (selector, text, received, total) => {
    const container = q(selector)
    if (!container) return
    container.hidden = false
    const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((received / total) * 100))) : 0
    if (q('span', container)) q('span', container).textContent = text
    const bytes = received > 0 ? `${(received / 1024 ** 2).toFixed(1)} MB` : ''
    if (q('strong', container)) q('strong', container).textContent = total > 0 ? `${percent}%` : bytes
    const bar = q('progress', container)
    if (bar && total > 0) bar.value = percent
    else bar?.removeAttribute('value')
  }

  const clearProgress = (selector) => {
    const container = q(selector)
    if (!container) return
    container.hidden = true
    if (q('progress', container)) q('progress', container).value = 0
  }

  const validateJob = async () => {
    const validation = q('#config-validation')
    try {
      const result = await request('validateJob', { job: currentJob() })
      applyCompiledPreview(result)
      showToast('Mining configuration is valid')
      return result.job
    } catch (error) {
      q('strong', validation).textContent = 'Validation failed'
      q('small', validation).textContent = error instanceof Error ? error.message : String(error)
      validation.classList.add('invalid')
      throw error
    }
  }

  const saveCurrentJob = async ({ silent = false } = {}) => {
    const job = await validateJob()
    const saved = await request('saveJob', { job })
    const poolPassword = value('#job-pool-password', 'x')
    if (saved.pools?.some((pool) => pool.passwordRef === 'pool-password') && poolPassword && poolPassword !== 'x') {
      await request('setSecret', { jobId: saved.id, secretRef: 'pool-password', value: poolPassword })
    }
    state.editingJobId = saved.id
    state.rawDirty = false
    await refreshData()
    if (!silent) showToast('Mining job saved')
    return saved
  }

  const installAndStartCurrentJob = async (progressSelector = '#miner-progress') => {
    const job = await saveCurrentJob({ silent: true })
    const installed = state.installedMiners.some((entry) => entry.id === job.miner.id && entry.version === job.miner.version && entry.state === 'verified')
    if (!installed) {
      setProgress(progressSelector, `Downloading ${job.miner.id} ${job.miner.version}...`, 0, 1)
      const update = updateForMiner(job.miner.id)
      const method = update?.updateAvailable === true && update.latestVersion === job.miner.version
        ? 'installMinerUpdate'
        : 'installMiner'
      await request(method, { minerId: job.miner.id, version: job.miner.version })
    }
    setProgress(progressSelector, `Connecting ${job.name} to ${job.pools[0]?.name || 'the selected pool'}...`, 1, 1)
    try {
      await request('startJob', { jobId: job.id })
      delete state.poolFailures[job.pools[0]?.id]
    } catch (error) {
      if (/Pool connection failed/i.test(error instanceof Error ? error.message : String(error))) {
        state.poolFailures[job.pools[0]?.id] = error instanceof Error ? error.message : String(error)
        renderPools()
        renderPoolChoices()
        renderQuickStart()
      }
      throw error
    }
    await refreshData()
    setScreen('dashboard')
    showToast(`${job.name} started`)
    return job
  }

  const downloadAndStart = async () => {
    if (!checked('#review-confirm-config') || !checked('#review-confirm-risk')) throw new Error('Review and accept both confirmations before starting a miner')
    const button = q('#download-start')
    button.disabled = true
    try {
      await installAndStartCurrentJob()
    } finally {
      updateReviewConsent()
    }
  }

  const updateReviewConsent = () => {
    const button = q('#download-start')
    if (button) button.disabled = !checked('#review-confirm-config') || !checked('#review-confirm-risk')
  }

  function renderJobMetrics() {
    const activeJobs = state.jobs.filter(job => job.runtimeState === 'running')
    const altbaseRunning = altbaseActive()
    const activeCount = activeJobs.length + Number(altbaseRunning)
    const navCount = q('.nav-running')
    if (navCount) { navCount.textContent = String(activeCount); navCount.hidden = activeCount === 0 }
    const metric = q('#active-job-metric')
    if (metric) {
      q('strong', metric).textContent = String(activeCount)
      q('small', metric).textContent = activeCount ? `${activeCount} managed process${activeCount === 1 ? '' : 'es'}` : 'No managed processes'
    }
    const metrics = qa('.metrics-grid .metric')
    const activeMetrics = activeJobs.map(job => job.runtimeMetrics).filter(Boolean)
    if (altbaseRunning && altbaseMining.state.hashrate > 0) activeMetrics.push({ hashrateHps: altbaseMining.state.hashrate, hashrateUnit: 'h/s' })
    const rateGroups = new Map()
    for (const entry of activeMetrics) {
      const rate = Number(entry.hashrateHps) || 0
      if (rate <= 0) continue
      const unit = entry.hashrateUnit || 'h/s'
      rateGroups.set(unit, (rateGroups.get(unit) || 0) + rate)
    }
    const totalPower = activeMetrics.reduce((total, entry) => total + (Number(entry.powerWatts) || 0), 0)
    const hottest = activeMetrics.reduce((maximum, entry) => Math.max(maximum, Number(entry.temperatureCelsius) || 0), 0)
    if (metrics[1]) {
      const rates = [...rateGroups.entries()]
      q('strong', metrics[1]).textContent = rates.length === 1 ? formatHashrate(rates[0][1], rates[0][0]) : rates.length > 1 ? 'Mixed rates' : '--'
      q('small', metrics[1]).textContent = rates.length === 1
        ? `${activeMetrics.length} reporting job${activeMetrics.length === 1 ? '' : 's'}`
        : rates.length > 1
          ? rates.map(([unit, amount]) => formatHashrate(amount, unit)).join(' + ')
          : activeCount ? 'Waiting for miner output' : 'No active job'
    }
    if (metrics[2]) {
      q('strong', metrics[2]).textContent = totalPower > 0 ? `${Math.round(totalPower)} W` : '--'
      q('small', metrics[2]).textContent = totalPower > 0 ? 'Parsed from managed miner output' : 'Not reported by miner'
    }
    if (metrics[3]) {
      q('strong', metrics[3]).textContent = hottest > 0 ? `${Math.round(hottest)} C` : '--'
      q('small', metrics[3]).textContent = hottest > 0 ? 'Parsed from managed miner output' : 'Not reported by miner'
    }
    if (metrics[4]) { q('strong', metrics[4]).textContent = '--'; q('small', metrics[4]).textContent = 'Pool estimate unavailable' }
  }

  const renderJobs = () => {
    const section = q('.active-jobs')
    if (!section) return
    qa('.job-row:not(#altbase-active-job), .empty-state', section).forEach(entry => entry.remove())
    renderAltbaseActivity()
    qa('.share-chart span').forEach((bar) => { bar.style.height = '0%' })
    const visibleJobs = state.jobs.filter((job) => {
      const managed = ['running', 'connecting', 'paused', 'restarting'].includes(job.runtimeState)
      return state.jobFilter === 'all' || (state.jobFilter === 'running' ? managed : !managed)
    })
    if (visibleJobs.length === 0) {
      const label = state.jobFilter === 'all' ? 'No mining jobs yet' : `No ${state.jobFilter} jobs`
      const help = state.jobFilter === 'all'
        ? 'Create a job to choose a coin, managed miner and pool.'
        : 'Change the filter to view other mining jobs.'
      section.insertAdjacentHTML('beforeend', `<div class="empty-state" ${q('#altbase-active-job').hidden ? '' : 'hidden'}><strong>${escapeHtml(label)}</strong><small>${escapeHtml(help)}</small></div>`)
      return
    }
    for (const job of visibleJobs) {
      const running = job.runtimeState === 'running'
      const managed = running || job.runtimeState === 'connecting' || job.runtimeState === 'paused' || job.runtimeState === 'restarting'
      const poolName = job.pools?.[0]?.name || 'Pool not configured'
      const runtimeSummary = running && job.runtimeMetrics?.hashrateHps
        ? `${job.runtimeState} - ${formatHashrate(job.runtimeMetrics.hashrateHps, job.runtimeMetrics.hashrateUnit)}`
        : job.runtimeState
      const coin = state.catalog?.coins.find((entry) => entry.id === job.coinId)
      const logicalThreads = Math.max(1, Number(state.hardware?.cpu?.logicalThreads || 1))
      const cpuThreads = Math.max(1, Math.min(logicalThreads, Number(job.devices?.cpuThreads || 1)))
      const gpuIntensity = job.devices?.intensity === 'auto'
        ? 0
        : Math.max(1, Math.min(100, Number(job.devices?.intensity || 100)))
      const resourceValue = job.devices?.mode === 'cpu'
        ? `${cpuThreads} / ${logicalThreads}`
        : gpuIntensity === 0 ? 'Auto' : `${gpuIntensity}%`
      const resourceControl = `<div class="job-resource"><span><i data-lucide="${job.devices?.mode === 'cpu' ? 'cpu' : 'gauge'}"></i>${job.devices?.mode === 'cpu' ? 'CPU threads' : 'GPU load'}<strong data-job-resource-value>${escapeHtml(resourceValue)}</strong></span><input type="range" min="${job.devices?.mode === 'cpu' ? 1 : 0}" max="${job.devices?.mode === 'cpu' ? logicalThreads : 100}" step="1" value="${job.devices?.mode === 'cpu' ? cpuThreads : gpuIntensity}" data-job-resource="${job.devices?.mode === 'cpu' ? 'cpu' : 'gpu'}" aria-label="${job.devices?.mode === 'cpu' ? 'CPU threads' : 'GPU load'} for ${escapeHtml(job.name || job.id)}" ${managed ? 'disabled' : ''}></div>`
      section.insertAdjacentHTML('beforeend', `<article class="job-row ${managed ? 'running' : 'stopped'}" data-job-id="${escapeHtml(job.id)}"><div class="job-coin">${coin ? coinIconMarkup(coin) : `<span class="miner-logo">${escapeHtml((job.coinId || '?')[0].toUpperCase())}</span>`}<span><strong>${escapeHtml(job.name || job.id)}</strong><small>${escapeHtml((job.coinId || '').toUpperCase())} - ${escapeHtml(job.algorithm || '')}</small></span></div><div class="job-summary"><span>${escapeHtml(job.miner ? `${job.miner.id} ${job.miner.version}` : 'Miner unavailable')}</span><strong>${escapeHtml(poolName)}</strong></div>${resourceControl}<div class="job-runtime"><span>Status</span><strong>${escapeHtml(runtimeSummary)}</strong></div><div class="job-actions"><button class="icon-button ${managed ? 'danger-soft' : 'positive-soft'}" data-tooltip="${managed ? 'Stop' : 'Start'} job" aria-label="${managed ? 'Stop' : 'Start'} job" data-runtime-action="${managed ? 'stop' : 'start'}"><i data-lucide="${managed ? 'square' : 'play'}"></i></button><button class="icon-button" data-tooltip="Remove job" aria-label="Remove job" data-runtime-action="remove"><i data-lucide="trash-2"></i></button></div></article>`)
    }
    refreshIcons()
  }

  q('.active-jobs')?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-runtime-action]')
    const row = button?.closest('[data-job-id]')
    if (!button || !row) return
    button.disabled = true
    try {
      const action = button.dataset.runtimeAction
      const method = action === 'start' ? 'startJob' : action === 'stop' ? 'stopJob' : 'removeJob'
      if (action === 'start') await jobResourceSaves.get(row.dataset.jobId)
      await request(method, { jobId: row.dataset.jobId })
      await refreshData()
    } catch (error) { showError(error) } finally { button.disabled = false }
  })

  q('.active-jobs')?.addEventListener('input', (event) => {
    const input = event.target.closest('[data-job-resource]')
    const row = input?.closest('[data-job-id]')
    const output = row?.querySelector('[data-job-resource-value]')
    if (!input || !output) return
    const amount = Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value)))
    output.textContent = input.dataset.jobResource === 'cpu'
      ? `${amount} / ${input.max}`
      : amount === 0 ? 'Auto' : `${amount}%`
  })

  q('.active-jobs')?.addEventListener('change', (event) => {
    const input = event.target.closest('[data-job-resource]')
    const row = input?.closest('[data-job-id]')
    const job = state.jobs.find((entry) => entry.id === row?.dataset.jobId)
    if (!input || !row || !job || ['running', 'connecting', 'paused', 'restarting'].includes(job.runtimeState)) return
    const amount = Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value)))
    const { runtimeState, runtimeMetrics, ...storedJob } = job
    void runtimeMetrics
    storedJob.devices = {
      ...storedJob.devices,
      ...(input.dataset.jobResource === 'cpu'
        ? { cpuThreads: amount }
        : { intensity: amount === 0 ? 'auto' : amount }),
    }
    input.disabled = true
    const save = request('saveJob', { job: storedJob })
    jobResourceSaves.set(job.id, save)
    save.then((saved) => {
      const index = state.jobs.findIndex((entry) => entry.id === job.id)
      if (index >= 0) state.jobs[index] = { ...saved, runtimeState }
      showToast(`${job.name} power saved`)
    }).catch(showError).finally(() => {
      if (jobResourceSaves.get(job.id) === save) jobResourceSaves.delete(job.id)
      if (input.isConnected) input.disabled = false
    })
  })

  const renderMiners = () => {
    const table = q('#installed-miners')
    qa('.data-row, .empty-state', table).forEach((entry) => entry.remove())
    for (const miner of state.installedMiners) {
      const verified = miner.state === 'verified'
      table?.insertAdjacentHTML('beforeend', `<div class="data-row" data-miner-id="${escapeHtml(miner.id)}" data-version="${escapeHtml(miner.version)}"><span class="name-cell">${minerIconMarkup(miner)}<span><strong>${escapeHtml(miner.displayName || miner.id)}</strong><small>${escapeHtml(verified ? (miner.sourceUrl || 'Configured source') : 'Local package was modified; reinstall required')}</small></span></span><span><strong>${escapeHtml(miner.version)}</strong><small>${verified ? 'Installed' : 'Invalid'}</small></span><span>${escapeHtml(miner.platform || state.status?.platform || '')}</span><span><em class="chip">Managed</em></span><span class="${verified ? 'positive' : 'negative'}"><i data-lucide="${verified ? 'file-check-2' : 'triangle-alert'}"></i> ${verified ? 'Local files intact' : 'Package invalid'}</span><span><em class="status-pill ${miner.running ? 'ready' : verified ? 'muted' : 'warning'}">${miner.running ? 'In use' : verified ? 'Idle' : 'Reinstall'}</em></span><span class="row-buttons"><button class="button secondary small" data-use-miner="${escapeHtml(miner.id)}" ${verified ? '' : 'disabled'}>Use</button><button class="icon-button danger-soft" data-tooltip="Remove miner" aria-label="Remove miner" data-remove-miner><i data-lucide="trash-2"></i></button></span></div>`)
    }
    if (state.installedMiners.length === 0) table?.insertAdjacentHTML('beforeend', '<div class="empty-state"><strong>No miners installed</strong><small>Miner packages are downloaded only after an explicit install or start action.</small></div>')
    const verifiedCount = state.installedMiners.filter((entry) => entry.state === 'verified').length
    const invalidCount = state.installedMiners.length - verifiedCount
    if (q('#installed-miner-count')) q('#installed-miner-count').textContent = state.installedMiners.length === 0
      ? 'No packages installed'
      : `${verifiedCount} installed${invalidCount ? `, ${invalidCount} requires reinstall` : ''}`
    const catalog = q('#catalog-miners')
    if (catalog) catalog.innerHTML = (state.catalog?.miners || []).map((miner) => {
      const release = effectiveReleases(miner).find((entry) => entry.artifacts.some((artifact) => artifact.platform === state.status?.platform))
      if (!release) return ''
      const installed = state.installedMiners.some((entry) => entry.id === miner.id && entry.version === release.version && entry.state === 'verified')
      const update = updateForMiner(miner.id)
      const upstream = release.upstream === true
      const updateFailed = Boolean(update?.error)
      const search = `${miner.displayName} ${miner.id} ${miner.hardware.join(' ')} ${release.algorithms.join(' ')}`.toLowerCase()
      const sourceLabel = upstream
        ? update?.trust === 'github-release-digest'
          ? 'GitHub latest - direct release download'
          : 'Publisher latest - direct HTTPS download'
        : updateFailed
          ? `Update check failed: ${update.error}`
          : 'Bundled release entry'
      const action = upstream ? 'data-update-miner' : 'data-install-miner'
      const buttonLabel = installed ? 'Installed' : upstream ? `Update to ${release.version}` : 'Install'
      return `<div data-catalog-miner data-search="${escapeHtml(search)}" data-hardware="${escapeHtml(miner.hardware.join(' ').toLowerCase())}">${minerIconMarkup(miner)}<span><strong>${escapeHtml(miner.displayName)}</strong><small>${escapeHtml(miner.hardware.join('/'))} - ${escapeHtml(release.algorithms.join(', '))} - v${escapeHtml(release.version)}<br>${escapeHtml(sourceLabel)}</small></span><em>${escapeHtml(release.license)}</em><span class="row-buttons"><button class="button primary small" data-use-miner="${escapeHtml(miner.id)}"><i data-lucide="play"></i><span>Use</span></button><button class="button secondary small" ${action}="${escapeHtml(miner.id)}" data-version="${escapeHtml(release.version)}" ${installed ? 'disabled' : ''}><i data-lucide="${installed ? 'circle-check' : upstream ? 'refresh-cw' : 'download'}"></i><span>${escapeHtml(buttonLabel)}</span></button></span></div>`
    }).join('')
    applyMinerFilters()
    refreshIcons()
  }

  const applyMinerFilters = () => {
    const query = value('#miner-search').trim().toLowerCase()
    const hardware = value('#miner-hardware-filter', 'all')
    qa('[data-catalog-miner]').forEach((row) => {
      const modes = String(row.dataset.hardware || '').split(' ')
      const modeMatch = hardware === 'all' || (hardware === 'gpu'
        ? modes.some((mode) => ['gpu', 'amd', 'nvidia', 'intel'].includes(mode))
        : modes.includes(hardware))
      row.hidden = !modeMatch || (Boolean(query) && !String(row.dataset.search || '').includes(query))
    })
  }

  q('#catalog-miners')?.addEventListener('click', async (event) => {
    const useButton = event.target.closest('[data-use-miner]')
    if (useButton) {
      void openQuickStartForMiner(useButton.dataset.useMiner).catch(showError)
      return
    }
    const button = event.target.closest('[data-install-miner], [data-update-miner]')
    if (!button) return
    button.disabled = true
    try {
      const upstream = Boolean(button.dataset.updateMiner)
      await request(upstream ? 'installMinerUpdate' : 'installMiner', {
        minerId: button.dataset.updateMiner || button.dataset.installMiner,
        version: button.dataset.version,
      })
      await refreshData()
      await refreshMinerUpdates(false)
      showToast(upstream ? 'Miner update downloaded and installed' : 'Miner downloaded and installed')
    } catch (error) { showError(error) } finally { button.disabled = false }
  })
  q('#installed-miners')?.addEventListener('click', async (event) => {
    const useButton = event.target.closest('[data-use-miner]')
    if (useButton) {
      void openQuickStartForMiner(useButton.dataset.useMiner).catch(showError)
      return
    }
    const button = event.target.closest('[data-remove-miner]')
    const row = button?.closest('[data-miner-id]')
    if (!button || !row) return
    try {
      await request('removeMiner', { minerId: row.dataset.minerId, version: row.dataset.version })
      await refreshData()
    } catch (error) { showError(error) }
  })

  const updateCustomPoolAlgorithmOptions = (preferred = '') => {
    const coin = state.catalog?.coins.find((entry) => entry.id === value('#custom-pool-coin'))
    setSelectOptions(
      q('#custom-pool-algorithm'),
      (coin?.algorithms || []).map((algorithm) => ({ value: algorithm, label: algorithm })),
      preferred,
    )
  }

  const openCustomPoolDialog = (pool = null, { fromJob = false, fromQuick = false } = {}) => {
    const dialog = q('#custom-pool-dialog')
    if (!dialog || !state.catalog) return
    state.customPoolReturnToJob = fromJob
    state.customPoolReturnToQuick = fromQuick
    const jobCoinId = value('#job-coin')
    const coinId = pool?.coinId || (fromJob ? jobCoinId : state.catalog.coins.find(coinSupportsLocalMining)?.id) || state.catalog.coins[0]?.id || ''
    setSelectOptions(
      q('#custom-pool-coin'),
      state.catalog.coins.map((coin) => ({ value: coin.id, label: `${coin.name} (${coin.ticker})` })),
      coinId,
    )
    updateCustomPoolAlgorithmOptions(pool?.algorithm || (fromJob ? value('#job-algorithm') : ''))
    q('#custom-pool-id').value = pool?.id || ''
    q('#custom-pool-name').value = pool?.displayName || ''
    q('#custom-pool-region').value = pool?.region || 'custom'
    q('#custom-pool-mode').value = pool?.mode || 'pplns'
    syncThemedSelects()
    q('#custom-pool-minimum').value = pool?.minimumPayout || ''
    q('#custom-pool-username').value = pool?.usernameTemplate || (fromJob ? value('#job-pool-username-template', '{wallet}.{worker}') : '{wallet}.{worker}')
    if (pool?.endpoints?.[0]?.url) {
      q('#custom-pool-endpoint').value = pool.endpoints.find((entry) => entry.tls)?.url || pool.endpoints[0].url
    } else if (pool?.host) {
      q('#custom-pool-endpoint').value = `stratum+tcp://${pool.host}:`
    } else if (fromJob) {
      const { url } = poolEndpointValues()
      q('#custom-pool-endpoint').value = /:0$/.test(url) ? '' : url
    } else {
      q('#custom-pool-endpoint').value = ''
    }
    if (q('#custom-pool-title')) q('#custom-pool-title').textContent = pool ? 'Edit custom pool' : 'Add custom pool'
    dialog.showModal()
    refreshIcons()
    setTimeout(() => q('#custom-pool-name')?.focus(), 0)
  }

  const customPoolFormValue = () => ({
    ...(value('#custom-pool-id') ? { id: value('#custom-pool-id') } : {}),
    coinId: value('#custom-pool-coin'),
    algorithm: value('#custom-pool-algorithm'),
    displayName: value('#custom-pool-name'),
    endpointUrl: value('#custom-pool-endpoint'),
    usernameTemplate: value('#custom-pool-username'),
    mode: value('#custom-pool-mode', 'other'),
    region: value('#custom-pool-region', 'custom'),
    minimumPayout: value('#custom-pool-minimum') || undefined,
  })

  q('#custom-pool-coin')?.addEventListener('change', () => updateCustomPoolAlgorithmOptions())
  q('#custom-pool-form')?.addEventListener('submit', (event) => event.preventDefault())
  q('#quick-start-form')?.addEventListener('submit', (event) => event.preventDefault())
  q('#add-custom-pool')?.addEventListener('click', () => openCustomPoolDialog())
  q('#add-job-custom-pool')?.addEventListener('click', () => openCustomPoolDialog(null, { fromJob: true }))
  q('#close-custom-pool')?.addEventListener('click', () => q('#custom-pool-dialog')?.close())
  q('#cancel-custom-pool')?.addEventListener('click', () => q('#custom-pool-dialog')?.close())
  q('#save-custom-pool')?.addEventListener('click', async () => {
    const button = q('#save-custom-pool')
    button.disabled = true
    try {
      const saved = await request('saveCustomPool', { pool: customPoolFormValue() })
      state.customPools = await request('customPools')
      renderPools()
      renderPoolChoices()
      q('#custom-pool-dialog')?.close()
      if (state.customPoolReturnToJob) {
        const radio = q(`input[name="pool"][value="${CSS.escape(saved.id)}"]`)
        if (radio) {
          radio.checked = true
          fillPoolFields(saved)
          qa('.pool-choice', q('#job-pool-choices')).forEach((row) => row.classList.toggle('selected', row.contains(radio)))
          syncRawConfig()
        }
      }
      if (state.customPoolReturnToQuick) {
        const quickDialog = q('#quick-start-dialog')
        quickDialog?.showModal()
        await chooseQuickPool(saved, {
          preferredMode: state.quickHardwareMode,
          preferredMinerId: state.quickMinerId,
        })
      }
      showToast(`Saved custom pool ${saved.displayName}`)
    } catch (error) {
      showError(error)
    } finally {
      button.disabled = false
    }
  })

  const localModesForPool = (pool) => {
    const coin = state.catalog?.coins.find((entry) => entry.id === pool?.coinId)
    if (!coin || !pool) return []
    return modesForAlgorithm(coin, pool.algorithm).filter((mode) => (
      mode !== 'asic'
      && (coin.localMinerIds || []).some((minerId) => {
        const miner = state.catalog?.miners.find((entry) => entry.id === minerId)
        return miner && minerSupportsAlgorithm(miner, pool.algorithm, mode)
      })
    ))
  }

  const selectPoolInWizard = (pool, preferredMode = null) => {
    const coin = state.catalog?.coins.find((entry) => entry.id === pool?.coinId)
    if (!coin) throw new Error('The selected pool coin is not in the Mining catalog')
    q('#job-coin').value = pool.coinId
    state.userSelectedCoinId = pool.coinId
    const modes = localModesForPool(pool)
    const nextMode = preferredMode && modes.includes(preferredMode)
      ? preferredMode
      : modes.includes('cpu')
        ? 'cpu'
        : modes.includes('gpu')
          ? 'gpu'
          : null
    state.hardwareMode = nextMode || modesForAlgorithm(coin, pool.algorithm)[0] || coin.hardware?.[0] || 'cpu'
    renderHardwareModes()
    renderAlgorithmOptions()
    if ([...q('#job-algorithm').options].some((option) => option.value === pool.algorithm)) {
      q('#job-algorithm').value = pool.algorithm
      syncThemedSelect(q('#job-algorithm'))
    }
    renderMinerChoices()
    renderPoolChoices()
    const radio = q(`input[name="pool"][value="${CSS.escape(pool.id)}"]`)
    if (radio) {
      radio.checked = true
      qa('.pool-choice', q('#job-pool-choices')).forEach((row) => row.classList.toggle('selected', row.contains(radio)))
    }
    fillPoolFields(pool)
    renderHardware()
    state.rawDirty = false
    syncRawConfig()
    return modes
  }

  const quickSelectedCoin = () => state.catalog?.coins.find((entry) => entry.id === state.quickCoinId) || null
  const quickPoolsForCoin = (coinId = state.quickCoinId) => allPools().filter((pool) => (
    pool.coinId === coinId
    && pool.endpoints?.length > 0
    && localModesForPool(pool).length > 0
  ))
  const quickSelectedPool = () => {
    const pool = allPools().find((entry) => entry.id === state.quickPoolId) || null
    return pool?.coinId === state.quickCoinId ? pool : null
  }

  const quickAvailableMiners = (pool = quickSelectedPool(), mode = state.quickHardwareMode) => {
    const coin = state.catalog?.coins.find((entry) => entry.id === pool?.coinId)
    if (!coin || !pool || !mode) return []
    return (state.catalog?.miners || []).flatMap((miner) => {
      if (!(coin.localMinerIds || []).includes(miner.id) || !minerSupportsAlgorithm(miner, pool.algorithm, mode)) return []
      const release = effectiveReleases(miner).find((entry) => (
        entry.algorithms.includes(pool.algorithm)
        && entry.artifacts.some((artifact) => artifact.platform === state.status?.platform)
      ))
      return release ? [{ miner, release }] : []
    })
  }

  const syncQuickMinerToWizard = () => {
    const quickMiner = value('#quick-miner') || state.quickMinerId || q('input[name="quick-miner"]:checked')?.value
    if (!quickMiner) return null
    state.quickMinerId = quickMiner
    const radio = q(`input[name="miner"][value="${CSS.escape(quickMiner)}"]`)
    if (!radio) return null
    radio.checked = true
    qa('.miner-choice', q('#job-miner-choices')).forEach((row) => row.classList.toggle('selected', row.contains(radio)))
    renderMinerVersions()
    renderArtifactDetails()
    syncRawConfig()
    return selectedMiner()
  }

  const renderQuickStart = () => {
    const coinOptions = state.catalog?.coins || []
    const readyCoinOptions = coinOptions.filter((coin) => quickPoolsForCoin(coin.id).length > 0)
    if (!readyCoinOptions.some((coin) => coin.id === state.quickCoinId)) state.quickCoinId = readyCoinOptions[0]?.id || null
    let pool = quickSelectedPool()
    if (!pool) {
      pool = quickPoolsForCoin()[0] || null
      state.quickPoolId = pool?.id || null
    }
    const coin = quickSelectedCoin()
    const endpoint = pool?.endpoints?.find((entry) => entry.tls) || pool?.endpoints?.[0]
    if (!pool || !coin || !endpoint) return
    setSelectOptions(q('#quick-coin'), coinOptions.map((entry) => ({
      value: entry.id,
      label: `${entry.name} (${entry.ticker})`,
    })), coin.id)
    const coinChoices = q('#quick-coin-choices')
    if (coinChoices) {
      const revealSelectedCoin = coinChoices.dataset.selectedCoin !== coin.id
      const orderedCoinOptions = [
        ...coinOptions.filter((entry) => entry.id === coin.id),
        ...coinOptions.filter((entry) => entry.id !== coin.id),
      ]
      coinChoices.innerHTML = orderedCoinOptions.map((entry) => {
        const availability = coinMiningAvailability(entry)
        const modes = localModesForCoin(entry).map(modeDisplay)
        const selected = entry.id === coin.id
        const detail = availability.kind === 'asic'
          ? `${availability.detail} - external ASIC`
          : `${availability.label} - ${modes.length ? modes.join(' / ') : entry.hardware.map(modeDisplay).join(' / ')}`
        return `<button type="button" class="quick-coin-option ${selected ? 'selected' : ''} ${availability.selectable ? '' : 'needs-setup'}" data-quick-coin="${escapeHtml(entry.id)}" data-coin-selectable="${availability.selectable}" role="radio" aria-checked="${selected}">${coinIconMarkup(entry)}<span><strong>${escapeHtml(entry.name)}</strong><small>${escapeHtml(detail)}</small></span></button>`
      }).join('')
      coinChoices.dataset.selectedCoin = coin.id
      bindHorizontalWheelScroller(coinChoices)
      if (revealSelectedCoin) coinChoices.scrollLeft = 0
      qa('[data-quick-coin]', coinChoices).forEach((button) => button.addEventListener('click', () => {
        const entry = coinOptions.find((coin) => coin.id === button.dataset.quickCoin)
        const availability = entry ? coinMiningAvailability(entry) : null
        if (!availability?.selectable) {
          showToast(`${entry?.name || 'This coin'} has ${availability?.detail || 'known pools'}, but Altbase still needs its ${availability?.kind === 'asic' ? 'ASIC integration' : 'miner adapter'}.`)
          return
        }
        if (button.dataset.quickCoin === state.quickCoinId) return
        const nextPool = quickPoolsForCoin(button.dataset.quickCoin)[0]
        if (!nextPool) {
          q('#quick-start-dialog')?.close()
          state.userSelectedCoinId = button.dataset.quickCoin
          renderCoinOptions()
          setStep(1)
          setScreen('job')
          showToast(`${entry.name} pools are known. Add or choose a complete stratum endpoint in Expert setup.`)
          return
        }
        state.quickCoinId = button.dataset.quickCoin
        void chooseQuickPool(nextPool, { preferredMode: state.quickHardwareMode }).catch(showError)
      }))
    }
    const modes = localModesForPool(pool)
    if (!modes.includes(state.quickHardwareMode)) {
      state.quickHardwareMode = modes.includes('cpu') ? 'cpu' : modes.includes('gpu') ? 'gpu' : ''
    }
    if (q('#quick-start-title')) q('#quick-start-title').textContent = `Mine ${coin.name}`
    if (q('#quick-pool-name')) q('#quick-pool-name').textContent = pool.displayName
    if (q('#quick-pool-endpoint')) q('#quick-pool-endpoint').textContent = new URL(endpoint.url).host
    if (q('#quick-pool-coin')) q('#quick-pool-coin').textContent = `${coin.name} (${coin.ticker})`
    if (q('#quick-pool-algorithm')) q('#quick-pool-algorithm').textContent = pool.algorithm
    const identityReady = state.miningIdentity?.coinId === coin.id
      && state.miningIdentity?.algorithm === pool.algorithm
      && state.miningIdentity?.value
    if (q('#quick-payout-state')) q('#quick-payout-state').textContent = identityReady ? 'Loaded from wallet' : 'Loading wallet identity'
    if (q('#quick-payout-address')) {
      const identity = String(state.miningIdentity?.value || '')
      q('#quick-payout-address').textContent = identityReady
        ? identity.length > 24 ? `${identity.slice(0, 12)}...${identity.slice(-9)}` : identity
        : '--'
    }
    qa('[data-quick-hardware]').forEach((button) => {
      const mode = button.dataset.quickHardware
      const available = modes.includes(mode)
      button.disabled = !available
      button.classList.toggle('active', available && mode === state.quickHardwareMode)
      button.setAttribute('aria-checked', String(available && mode === state.quickHardwareMode))
    })

    const logicalThreads = Math.max(1, Number(state.hardware?.cpu?.logicalThreads || 1))
    const quickThreads = q('#quick-cpu-threads')
    if (quickThreads) {
      quickThreads.max = String(logicalThreads)
      const current = Math.max(1, Math.min(logicalThreads, Number(quickThreads.value || 1)))
      quickThreads.value = String(current)
      if (q('#quick-cpu-threads-output')) q('#quick-cpu-threads-output').textContent = `${current} / ${logicalThreads}`
      if (q('#quick-cpu-description')) q('#quick-cpu-description').textContent = coin.id === 'nonsense' ? 'Choose how many CPU threads to use. One official miner worker runs per selected thread.' : `${state.hardware?.cpu?.model || 'Detected CPU'}; one thread is selected by default.`
      q('#cpu-threads').value = String(current)
    }
    if (q('#quick-cpu-threads-field')) q('#quick-cpu-threads-field').hidden = state.quickHardwareMode !== 'cpu'
    const usableGpus = (state.hardware?.gpus || []).filter((entry) => entry.usable !== false)
    const gpu = usableGpus.find((entry) => entry.active) || usableGpus[0]
    if (q('#quick-gpu-controls')) q('#quick-gpu-controls').hidden = state.quickHardwareMode !== 'gpu'
    const gpuText = q('#quick-gpu-summary small')
    if (gpuText) gpuText.textContent = gpu
      ? gpu.renderer || `GPU ${Number(gpu.vendorId || 0).toString(16)}:${Number(gpu.deviceId || 0).toString(16)}`
      : 'No usable GPU was detected'
    const quickIntensity = q('#quick-gpu-intensity')
    if (quickIntensity) {
      quickIntensity.value = String(Math.max(0, Math.min(100, Number(q('#intensity')?.value || 0))))
      if (q('#quick-gpu-intensity-output')) q('#quick-gpu-intensity-output').textContent = Number(quickIntensity.value) === 0 ? 'Auto' : `${quickIntensity.value}%`
    }

    const availableMiners = quickAvailableMiners(pool, state.quickHardwareMode)
    if (!availableMiners.some((entry) => entry.miner.id === state.quickMinerId)) state.quickMinerId = availableMiners[0]?.miner.id || null
    const minerSelect = q('#quick-miner')
    setSelectOptions(minerSelect, availableMiners.map(({ miner, release }) => ({
      value: miner.id,
      label: `${miner.displayName} ${release.version}`,
    })), state.quickMinerId)
    if (minerSelect) minerSelect.disabled = availableMiners.length === 0
    const selectedMinerEntry = availableMiners.find((entry) => entry.miner.id === state.quickMinerId)
    const minerChoices = q('#quick-miner-choices')
    if (minerChoices) {
      minerChoices.innerHTML = availableMiners.map(({ miner, release }) => {
        const installed = minerIsInstalled(miner.id, release.version)
        const artifact = release.artifacts.find((entry) => entry.platform === state.status?.platform)
        const selected = miner.id === state.quickMinerId
        return `<button type="button" class="quick-miner-option ${selected ? 'selected' : ''}" data-quick-miner="${escapeHtml(miner.id)}" role="radio" aria-checked="${selected}">${minerIconMarkup(miner)}<span><strong>${escapeHtml(miner.displayName)} ${escapeHtml(release.version)}</strong><small>${installed ? 'Installed and ready' : `Downloads once - ${formatDownloadSize(artifact?.size)}`} - ${escapeHtml(developerFeeFor(release, pool?.algorithm))}% dev fee</small></span><em class="status-pill ${installed ? 'ready' : 'muted'}"><i data-lucide="${installed ? 'circle-check' : 'download'}"></i>${installed ? ' Ready' : ' Download'}</em></button>`
      }).join('')
      qa('[data-quick-miner]', minerChoices).forEach((button) => button.addEventListener('click', () => {
        state.quickMinerId = button.dataset.quickMiner
        if (minerSelect) minerSelect.value = state.quickMinerId
        syncQuickMinerToWizard()
        renderQuickStart()
      }))
    }
    if (q('#quick-miner-detail')) {
      const installed = selectedMinerEntry && minerIsInstalled(selectedMinerEntry.miner.id, selectedMinerEntry.release.version)
      const artifact = selectedMinerEntry?.release.artifacts.find((entry) => entry.platform === state.status?.platform)
      q('#quick-miner-detail').textContent = selectedMinerEntry
        ? installed
          ? 'Installed and ready to start.'
          : `Not installed. ${formatDownloadSize(artifact?.size)} will download automatically once.`
        : `No compatible ${modeDisplay(state.quickHardwareMode || 'cpu')} miner`
    }
    const pools = quickPoolsForCoin(coin.id)
    const poolSelect = q('#quick-pool')
    setSelectOptions(poolSelect, pools.map((entry) => {
      const failed = Boolean(state.poolFailures[entry.id])
      return {
        value: entry.id,
        label: `${entry.custom ? 'Your pool - ' : ''}${entry.displayName}${failed ? ' - connection failed' : ''}`,
      }
    }), pool.id)
    if (poolSelect) poolSelect.disabled = pools.length === 0
    if (q('#quick-pool-detail')) {
      const feeLabel = poolFeeLabel(pool)
      q('#quick-pool-detail').textContent = state.poolFailures[pool.id]
        ? 'Last connection failed - choose another pool or retry'
        : `${new URL(endpoint.url).host} - ${feeLabel === 'Not published' ? 'fee not published' : `${feeLabel} published fee`}`
    }
    syncQuickMinerToWizard()
    const startButton = q('#quick-start-run')
    const gpuReady = state.quickHardwareMode !== 'gpu' || Boolean(gpu)
    if (startButton) {
      const installed = selectedMinerEntry && minerIsInstalled(selectedMinerEntry.miner.id, selectedMinerEntry.release.version)
      startButton.disabled = !identityReady || !state.quickHardwareMode || !state.quickMinerId || !gpuReady
      const icon = q('i', startButton)
      const label = q('span', startButton)
      if (icon) icon.setAttribute('data-lucide', installed ? 'play' : 'download')
      if (label) label.textContent = installed ? 'Start mining' : 'Download & start'
    }
    const note = q('#quick-start-note')
    if (note) {
      const message = state.poolFailures[pool.id]
        ? `${pool.displayName} failed the last live connection attempt. Choose another pool or press Retry.`
        : modes.length === 0
        ? `${coin.name} has no wallet-managed CPU or GPU miner for ${pool.algorithm} on ${state.status?.platform || 'this platform'}.`
        : !identityReady
          ? `Waiting for the public ${coin.id === 'qubic' ? 'mining identity' : 'payout address'} from Altbase Wallet.`
          : state.quickHardwareMode === 'gpu' && !gpu
            ? 'No usable GPU was detected on this computer.'
            : ''
      note.textContent = message
      note.parentElement.hidden = !message
    }
    refreshIcons()
  }

  const chooseQuickPool = async (pool, { preferredMode = null, preferredMinerId = null, refreshIdentity = true } = {}) => {
    state.quickCoinId = pool.coinId
    state.quickPoolId = pool.id
    const modes = selectPoolInWizard(pool, preferredMode)
    state.quickHardwareMode = preferredMode && modes.includes(preferredMode)
      ? preferredMode
      : modes.includes('cpu')
        ? 'cpu'
        : modes.includes('gpu')
          ? 'gpu'
          : ''
    const availableMiners = quickAvailableMiners(pool, state.quickHardwareMode)
    state.quickMinerId = availableMiners.some((entry) => entry.miner.id === preferredMinerId)
      ? preferredMinerId
      : availableMiners.some((entry) => entry.miner.id === state.quickMinerId)
        ? state.quickMinerId
        : availableMiners[0]?.miner.id || null
    syncQuickMinerToWizard()
    renderQuickStart()
    if (refreshIdentity) {
      await refreshMiningIdentity()
      renderQuickStart()
    }
  }

  const openExternalPool = async (pool) => {
    const dialog = q('#external-pool-dialog')
    const coin = state.catalog?.coins.find((entry) => entry.id === pool.coinId)
    dialog.dataset.poolId = pool.id
    q('#external-pool-title').textContent = `${coin?.name || pool.coinId} — ${pool.displayName}`
    q('#external-pool-note').textContent = `Configure your external ${coin?.hardware?.includes('asic') ? 'ASIC' : 'miner'} with these settings. Algorithm: ${pool.algorithm}. Pool fee: ${poolFeeLabel(pool)}.`
    q('#external-pool-tls').value = pool.endpoints.find((entry) => entry.tls)?.url || 'Not available'
    q('#external-pool-tcp').value = pool.endpoints.find((entry) => !entry.tls)?.url || 'Not available'
    q('#external-pool-user').value = ''
    q('#external-pool-status').textContent = 'Loading payout address from wallet...'
    dialog.showModal()
    try {
      const identity = await request('getMiningIdentity', { coinId: pool.coinId, algorithm: pool.algorithm })
      if (dialog.dataset.poolId !== pool.id || !dialog.open) return
      if (identity?.coinId !== pool.coinId || identity.algorithm !== pool.algorithm || identity.kind !== 'payout-address'
        || String(identity.value || '').length < 8 || /\s/.test(identity.value)) throw new Error('Wallet payout address is unavailable')
      q('#external-pool-user').value = pool.usernameTemplate.replaceAll('{wallet}', identity.value).replaceAll('{worker}', 'worker1')
      q('#external-pool-status').textContent = 'Use this public payout address on your device. You can change the worker1 suffix.'
    } catch (error) {
      if (dialog.dataset.poolId === pool.id) q('#external-pool-status').textContent = error.message || String(error)
    }
  }
  q('#close-external-pool')?.addEventListener('click', () => q('#external-pool-dialog')?.close())

  const openQuickStart = async (pool, options = {}) => {
    if (localModesForPool(pool).length === 0) return openExternalPool(pool)
    state.quickCoinId = pool.coinId
    state.quickPoolId = pool.id
    state.quickMinerId = options.preferredMinerId || null
    clearProgress('#quick-start-progress')
    const threads = q('#quick-cpu-threads')
    if (threads) threads.value = '1'
    const dialog = q('#quick-start-dialog')
    dialog?.showModal()
    await chooseQuickPool(pool, {
      preferredMode: options.preferredMode,
      preferredMinerId: options.preferredMinerId,
      refreshIdentity: false,
    })
    try {
      await refreshMiningIdentity()
      renderQuickStart()
    } catch (error) {
      showError(error)
      renderQuickStart()
    }
  }

  const openQuickStartForCoin = async (coinId) => {
    if (coinId === 'altbase') {
      setScreen('altbase')
      return
    }
    const pool = quickPoolsForCoin(coinId)[0] || allPools().find((entry) => entry.coinId === coinId && entry.endpoints?.length)
    if (!pool) { setScreen('pools'); renderPools(); return }
    if (localModesForPool(pool).length === 0) { setScreen('pools'); renderPools() }
    await openQuickStart(pool)
  }

  const openQuickStartForMiner = async (minerId) => {
    const miner = state.catalog?.miners.find((entry) => entry.id === minerId)
    if (!miner) throw new Error('The selected miner is not in the Mining catalog')
    const preferredCoinIds = [state.context.selectedCoinId, state.quickCoinId, value('#job-coin')].filter(Boolean)
    const pools = allPools().filter((pool) => pool.endpoints?.length > 0)
    const candidates = pools.flatMap((pool) => {
      const coin = state.catalog?.coins.find((entry) => entry.id === pool.coinId)
      if (!coin?.localMinerIds?.includes(miner.id)) return []
      const modes = localModesForPool(pool).filter((mode) => minerSupportsAlgorithm(miner, pool.algorithm, mode))
      return modes.map((mode) => ({ pool, mode }))
    }).sort((left, right) => {
      const leftIndex = preferredCoinIds.indexOf(left.pool.coinId)
      const rightIndex = preferredCoinIds.indexOf(right.pool.coinId)
      return (leftIndex < 0 ? 999 : leftIndex) - (rightIndex < 0 ? 999 : rightIndex)
    })
    const selected = candidates[0]
    if (!selected) throw new Error(`${miner.displayName} has no ready pool and compatible coin on this platform`)
    await openQuickStart(selected.pool, { preferredMode: selected.mode, preferredMinerId: miner.id })
  }

  q('#quick-coin')?.addEventListener('change', () => {
    const coinId = value('#quick-coin')
    const pool = quickPoolsForCoin(coinId)[0]
    if (!pool) return showError(new Error('This coin has no ready pool and compatible local miner'))
    state.quickCoinId = coinId
    void chooseQuickPool(pool, { preferredMode: state.quickHardwareMode }).catch(showError)
  })
  q('#quick-miner')?.addEventListener('change', () => {
    state.quickMinerId = value('#quick-miner')
    syncQuickMinerToWizard()
    renderQuickStart()
  })
  q('#quick-pool')?.addEventListener('change', () => {
    const pool = allPools().find((entry) => entry.id === value('#quick-pool'))
    if (pool) void chooseQuickPool(pool, {
      preferredMode: state.quickHardwareMode,
      preferredMinerId: state.quickMinerId,
    }).catch(showError)
  })
  qa('[data-quick-hardware]').forEach((button) => button.addEventListener('click', async () => {
    const pool = quickSelectedPool()
    if (!pool || button.disabled) return
    await chooseQuickPool(pool, {
      preferredMode: button.dataset.quickHardware,
      preferredMinerId: state.quickMinerId,
    })
  }))
  q('#quick-cpu-threads')?.addEventListener('input', (event) => {
    const threads = Math.max(1, Number(event.currentTarget.value || 1))
    q('#cpu-threads').value = String(threads)
    if (q('#quick-cpu-threads-output')) q('#quick-cpu-threads-output').textContent = `${threads} / ${event.currentTarget.max}`
    state.rawDirty = false
    syncRawConfig()
  })
  q('#quick-gpu-intensity')?.addEventListener('input', (event) => {
    const intensity = Math.max(0, Math.min(100, Number(event.currentTarget.value || 0)))
    q('#intensity').value = String(intensity)
    if (q('#quick-gpu-intensity-output')) q('#quick-gpu-intensity-output').textContent = intensity === 0 ? 'Auto' : `${intensity}%`
    state.rawDirty = false
    syncRawConfig()
  })
  q('#quick-add-custom-pool')?.addEventListener('click', () => {
    q('#quick-start-dialog')?.close()
    openCustomPoolDialog(null, { fromJob: true, fromQuick: true })
  })
  q('#quick-start-advanced')?.addEventListener('click', () => {
    q('#quick-start-dialog')?.close()
    setStep(1)
    setScreen('job')
  })
  q('#close-quick-start')?.addEventListener('click', () => q('#quick-start-dialog')?.close())
  q('#quick-start-run')?.addEventListener('click', async () => {
    const button = q('#quick-start-run')
    button.disabled = true
    clearProgress('#quick-start-progress')
    try {
      const selected = syncQuickMinerToWizard()
      if (!selected) throw new Error('Select a compatible miner')
      const label = q('span', button)
      const icon = q('i', button)
      if (label) label.textContent = minerIsInstalled(selected.miner.id, selected.release.version) ? 'Starting...' : 'Preparing download...'
      if (icon) icon.setAttribute('data-lucide', 'loader-circle')
      refreshIcons()
      await installAndStartCurrentJob('#quick-start-progress')
      q('#quick-start-dialog')?.close()
    } catch (error) {
      showError(error)
    } finally {
      clearProgress('#quick-start-progress')
      renderQuickStart()
      const note = q('#quick-start-note')
      if (note?.textContent && !note.parentElement.hidden) {
        requestAnimationFrame(() => note.parentElement.scrollIntoView({ block: 'nearest' }))
      }
    }
  })

  const renderPools = () => {
    const table = q('#pool-table')
    qa('.data-row, .pool-group-row, .empty-state', table).forEach((entry) => entry.remove())
    const scopeCoinId = state.context.entryMode === 'coin' ? state.context.selectedCoinId : null
    const scoped = (entries) => scopeCoinId ? entries.filter((entry) => entry.coinId === scopeCoinId) : entries
    const customPools = scoped(state.customPools || [])
    const verifiedPools = scoped(state.catalog?.pools || []).slice()
      .sort((left, right) => Number(right.recommended === true) - Number(left.recommended === true))
    const configuredPools = [...customPools, ...verifiedPools]
    const appendGroup = (title, detail, kind) => {
      table?.insertAdjacentHTML('beforeend', `<div class="pool-group-row ${escapeHtml(kind)}"><span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></span></div>`)
    }
    const appendReadyPool = (pool) => {
      const endpoint = pool.endpoints.find((entry) => entry.tls) || pool.endpoints[0]
      if (!endpoint) return
      const failed = Boolean(state.poolFailures[pool.id])
      const hostName = new URL(endpoint.url).host
      const search = `${pool.displayName} ${pool.coinId} ${pool.algorithm} ${pool.region} ${hostName}`.toLowerCase()
      const actions = pool.custom
        ? `<button class="icon-button" data-tooltip="Edit custom pool" aria-label="Edit custom pool" data-edit-pool="${escapeHtml(pool.id)}"><i data-lucide="pencil"></i></button><button class="icon-button danger-soft" data-tooltip="Delete custom pool" aria-label="Delete custom pool" data-remove-pool="${escapeHtml(pool.id)}"><i data-lucide="trash-2"></i></button><button class="button secondary small" data-use-pool="${escapeHtml(pool.id)}">${failed ? 'Retry' : 'Use'}</button>`
        : `<button class="button secondary small" data-use-pool="${escapeHtml(pool.id)}">${failed ? 'Retry' : 'Use'}</button>`
      table?.insertAdjacentHTML('beforeend', `<div class="data-row ready-pool-row ${pool.custom ? 'custom-ready-pool' : 'verified-ready-pool'} ${failed ? 'connection-failed' : ''}" data-pool-name="${escapeHtml(search)}"><span class="name-cell"><span><strong>${escapeHtml(pool.displayName)}</strong><small>${escapeHtml(hostName)}</small></span></span><span>${escapeHtml(pool.mode.toUpperCase())}</span><span>${escapeHtml(pool.region.toUpperCase())}</span><span>${escapeHtml(poolFeeLabel(pool))}</span><span>${escapeHtml(pool.minimumPayout || 'Pool policy')}</span><span>${endpoint.url.startsWith('grpc:') ? 'Node RPC' : endpoint.tls ? 'TLS' : 'TCP'}</span><span>${pool.custom ? 'Your pool' : 'Configured preset'}</span><span><em class="status-pill ${failed ? 'warning' : 'ready'}">${failed ? 'Connection failed' : pool.custom ? 'Saved' : 'Ready'}</em></span><span class="row-buttons">${actions}</span></div>`)
    }
    if (customPools.length > 0) {
      appendGroup('Your pools', 'Saved on this computer and always shown first', 'custom-pool-group')
      customPools.forEach(appendReadyPool)
    }
    if (verifiedPools.length > 0) {
      appendGroup('Configured pools', 'Complete one-click endpoints from the module catalog; live status updates after Start', 'verified-pool-group')
      verifiedPools.forEach(appendReadyPool)
    }
    const configuredHosts = new Set(configuredPools.flatMap((pool) => pool.endpoints.map((endpoint) => {
      const url = new URL(endpoint.url)
      return `${pool.coinId}:${pool.algorithm}:${url.hostname}`
    })))
    const directoryEntries = scoped(state.catalog?.poolDirectory?.entries || []).filter((entry) => (
      !configuredHosts.has(`${entry.coinId}:${entry.algorithm}:${entry.host}`)
    ))
    if (directoryEntries.length > 0) {
      appendGroup('Research directory', 'Discovery records only; save a complete endpoint before use', 'directory-pool-group')
      for (const entry of directoryEntries) {
        const search = `${entry.displayName} ${entry.coinId} ${entry.algorithm} ${entry.host} research directory`.toLowerCase()
        table?.insertAdjacentHTML('beforeend', `<div class="data-row directory-row" data-pool-name="${escapeHtml(search)}"><span class="name-cell"><span><strong>${escapeHtml(entry.displayName)}</strong><small>${escapeHtml(entry.coinId.toUpperCase())} - ${escapeHtml(entry.algorithm)}</small></span></span><span>--</span><span>--</span><span>--</span><span>Check pool</span><span>--</span><span>Research only</span><span><em class="status-pill warning">Not ready</em></span><span><button class="button secondary small" data-add-directory-pool="${escapeHtml(entry.id)}">Save endpoint</button></span></div>`)
      }
    }
    const coin = scopeCoinId ? state.catalog?.coins.find((entry) => entry.id === scopeCoinId) : null
    if (q('#pool-page-title')) q('#pool-page-title').textContent = coin ? `Mining ${coin.name}` : 'Configured pools'
    if (q('#pool-page-subtitle')) q('#pool-page-subtitle').textContent = coin
      ? `Pools and miners for ${coin.ticker}; this coin will never be replaced by a fallback`
      : 'Complete one-click endpoints with live connection status'
    const verifiedCount = verifiedPools.filter((pool) => pool.endpoints?.length > 0).length
    const customCount = customPools.filter((pool) => pool.endpoints?.length > 0).length
    const failedCount = configuredPools.filter((pool) => state.poolFailures[pool.id]).length
    const count = verifiedCount + customCount
    if (q('#pool-record-count')) q('#pool-record-count').textContent = `${customCount} your pool${customCount === 1 ? '' : 's'}, ${verifiedCount} configured pool${verifiedCount === 1 ? '' : 's'}, ${failedCount} failed last connection, ${directoryEntries.length} research record${directoryEntries.length === 1 ? '' : 's'}`
    if (count === 0 && directoryEntries.length === 0) {
      table?.insertAdjacentHTML('beforeend', `<div class="empty-state"><strong>No mining pool records for ${escapeHtml(coin?.name || 'this selection')}</strong><small>Add a complete custom endpoint; the wallet will keep the selected coin instead of opening unrelated settings.</small></div>`)
    }
    refreshIcons()
  }
  q('#pool-table')?.addEventListener('click', async (event) => {
    const directoryButton = event.target.closest('[data-add-directory-pool]')
    if (directoryButton) {
      const entry = state.catalog?.poolDirectory?.entries?.find((candidate) => candidate.id === directoryButton.dataset.addDirectoryPool)
      if (entry) openCustomPoolDialog(entry)
      return
    }
    const editButton = event.target.closest('[data-edit-pool]')
    if (editButton) {
      const pool = state.customPools.find((entry) => entry.id === editButton.dataset.editPool)
      if (pool) openCustomPoolDialog(pool)
      return
    }
    const removeButton = event.target.closest('[data-remove-pool]')
    if (removeButton) {
      const pool = state.customPools.find((entry) => entry.id === removeButton.dataset.removePool)
      if (!pool || !await confirmAction({
        title: 'Delete custom pool?',
        message: `Delete the saved custom pool "${pool.displayName}"? Existing jobs keep their copied endpoint configuration.`,
        confirmLabel: 'Delete pool',
        danger: true,
      })) return
      removeButton.disabled = true
      try {
        await request('removeCustomPool', { poolId: pool.id })
        state.customPools = await request('customPools')
        renderPools()
        renderPoolChoices()
        showToast(`Deleted custom pool ${pool.displayName}`)
      } catch (error) {
        showError(error)
        removeButton.disabled = false
      }
      return
    }
    const button = event.target.closest('[data-use-pool]')
    if (!button) return
    const pool = allPools().find((entry) => entry.id === button.dataset.usePool)
    if (!pool) return
    void openQuickStart(pool).catch(showError)
  })
  q('#pool-search')?.addEventListener('input', () => {
    const query = value('#pool-search').trim().toLowerCase()
    qa('#pool-table .data-row').forEach((row) => { row.hidden = Boolean(query) && !String(row.dataset.poolName || '').includes(query) })
  })

  const renderHardware = () => {
    const threads = Math.max(1, Number(state.hardware?.cpu?.logicalThreads || 1))
    const input = q('#cpu-threads')
    let selectedThreads = 1
    if (input) {
      input.max = String(threads)
      const current = Number(input.value)
      selectedThreads = Number.isInteger(current) && current >= 1 && current <= threads ? current : 1
      input.value = String(selectedThreads)
      input.dispatchEvent(new Event('input'))
    }
    const cpuName = q('.device-panel .device-row.idle strong')
    const cpuDetail = q('.device-panel .device-row.idle small')
    if (cpuName) cpuName.textContent = state.hardware?.cpu?.model || 'CPU unavailable'
    if (cpuDetail) cpuDetail.textContent = `${threads} logical threads`
    const gpuName = q('.device-panel .device-row:not(.idle) strong')
    const gpuDetail = q('.device-panel .device-row:not(.idle) small')
    const usableGpus = (state.hardware?.gpus || []).filter((entry) => entry.usable !== false)
    const gpu = usableGpus.find((entry) => entry.active) || usableGpus[0]
    if (gpuName) gpuName.textContent = gpu?.renderer || (gpu ? `GPU ${gpu.vendorId.toString(16)}:${gpu.deviceId.toString(16)}` : 'No compatible GPU detected')
    if (gpuDetail) gpuDetail.textContent = gpu?.driverVersion ? `Driver ${gpu.driverVersion}` : 'A hardware GPU and vendor driver are required'
    const container = q('#hardware-device-list')
    if (container) {
      if (state.hardwareMode === 'asic') {
        container.innerHTML = '<div class="empty-state"><strong>External ASIC required</strong><small>Configure the pool and payout address in the ASIC vendor interface. The wallet does not execute or administer remote firmware.</small></div>'
      } else if (state.hardwareMode === 'cpu') {
        container.innerHTML = `<label class="hardware-option selected"><input type="checkbox" data-device-id="cpu:0" checked disabled /><span class="device-icon"><i data-lucide="cpu"></i></span><span><strong>${escapeHtml(state.hardware?.cpu?.model || 'CPU unavailable')}</strong><small>${threads} logical threads - ${selectedThreads} selected</small></span><span class="status-pill ready">Ready</span></label>`
      } else {
        const gpus = usableGpus
        container.innerHTML = gpus.length > 0
          ? gpus.map((entry, index) => {
              const label = entry.renderer || `GPU ${Number(entry.vendorId || 0).toString(16)}:${Number(entry.deviceId || 0).toString(16)}`
              const detail = entry.driverVersion ? `Driver ${entry.driverVersion}` : 'Detected by Chromium GPU service'
              return `<label class="hardware-option selected"><input type="checkbox" data-device-id="${escapeHtml(entry.id || String(index))}" checked /><span class="device-icon"><i data-lucide="monitor-cog"></i></span><span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(detail)}</small></span><span class="status-pill ready">Ready</span></label>`
            }).join('')
          : '<div class="empty-state"><strong>No GPU detected</strong><small>Install a supported graphics driver, then use Detect again. A GPU job cannot start without a detected device.</small></div>'
      }
      qa('input[data-device-id]', container).forEach((input) => input.addEventListener('change', () => { state.rawDirty = false; syncRawConfig() }))
    }
    qa('[data-hardware-tab]').forEach((button) => {
      const active = button.dataset.hardwareTab === state.hardwareMode
      button.classList.toggle('active', active)
      button.hidden = state.hardwareMode === 'asic'
      button.disabled = !active
    })
    qa('[data-hardware-pane]').forEach((pane) => pane.classList.toggle('active', pane.dataset.hardwarePane === state.hardwareMode))
    refreshIcons()
  }

  const renderSettings = () => {
    if (q('#module-data-path')) q('#module-data-path').value = state.status?.dataPath || 'Altbase/Mining'
    const info = qa('.module-info strong')
    if (info[0]) info[0].textContent = state.status?.installedVersion || 'Not installed'
    if (info[1]) info[1].textContent = state.catalog?.catalogVersion || 'Bundled'
    if (info[3]) info[3].textContent = state.status?.verified ? 'Verified this session' : 'Not verified'
    if (q('#dashboard-module-version')) q('#dashboard-module-version').textContent = `Optional module ${state.status?.installedVersion || state.status?.bundledVersion || 'unavailable'}`
    const labels = qa('.storage-labels span')
    if (labels[0]) labels[0].textContent = `${((state.status?.dataBytes || 0) / 1024 / 1024).toFixed(1)} MB used`
    renderModuleUpdate()
  }

  function moduleOffer({ bundledOnly = false } = {}) {
    const update = state.moduleUpdate
    const bundled = (!state.status?.installed || state.status.updateAvailable) && state.status?.bundledVersion
    const remote = !update?.error && update?.latestVersion && (state.status?.installed ? update.updateAvailable : update.installable)
    if (!bundledOnly && remote && (!bundled || update.preferredSource !== 'bundled')) {
      return { version: update.latestVersion, source: 'GitHub', method: 'installModuleUpdate' }
    }
    return bundled ? { version: bundled, source: 'wallet copy', method: 'install' } : null
  }

  function compareMinerVersions(left, right) {
    const [leftCore, leftSuffix = ''] = String(left).split(/-(.*)/s)
    const [rightCore, rightSuffix = ''] = String(right).split(/-(.*)/s)
    const a = leftCore.split('.').map(Number)
    const b = rightCore.split('.').map(Number)
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1
    }
    if (!leftSuffix || !rightSuffix) return Number(!leftSuffix) - Number(!rightSuffix)
    return leftSuffix.localeCompare(rightSuffix, 'en', { numeric: true })
  }

  function installedMinerUpdates() {
    const installed = new Map()
    for (const miner of state.installedMiners) {
      const current = installed.get(miner.id)
      if (!current || (miner.state !== current.state ? miner.state === 'verified'
        : compareMinerVersions(miner.version, current.version) > 0)) installed.set(miner.id, miner)
    }
    return Array.from(installed.values()).map(current => {
      const miner = state.catalog?.miners.find(entry => entry.id === current.id)
      const releases = effectiveReleases(miner).filter(release => release.artifacts.some(artifact => artifact.platform === state.status?.platform))
      const latest = releases.reduce((best, release) => !best || compareMinerVersions(release.version, best.version) > 0 ? release : best, null)
      const available = latest && (compareMinerVersions(latest.version, current.version) > 0
        || (current.state !== 'verified' && latest.version === current.version))
      const offer = available ? { id: current.id, version: latest.version, method: latest.upstream ? 'installMinerUpdate' : 'installMiner' } : null
      const upstream = updateForMiner(current.id)
      const status = offer ? `${latest.version} available · ${latest.upstream ? 'Publisher' : 'Wallet catalog'}`
        : current.state !== 'verified' ? 'Local package needs a reinstall'
        : upstream?.error || state.minerUpdateError ? `Check failed: ${upstream?.error || state.minerUpdateError}`
        : !miner ? 'No catalog entry on this platform'
        : !upstream ? 'Checking for updates…' : 'Up to date'
      return { current, offer, status, name: current.displayName || miner?.displayName || current.id }
    })
  }

  const renderModuleUpdate = () => {
    const status = state.status
    const update = state.moduleUpdate
    const offer = moduleOffer()
    const miners = installedMinerUpdates()
    const busy = Boolean(state.updateTask)
    const runningJobs = status?.runningJobs?.length > 0
    const availableCount = Number(Boolean(status?.installed && offer)) + miners.filter(row => row.offer).length
    const installButton = q('#install-module')
    q('span', installButton).textContent = offer ? `Install ${offer.version}` : 'Install'
    installButton.disabled = !offer || busy
    const useBundled = q('#install-bundled-module')
    useBundled.hidden = offer?.method !== 'installModuleUpdate' || !status?.bundledVersion
    useBundled.disabled = busy
    useBundled.textContent = `Use wallet copy ${status?.bundledVersion || ''}`.trim()
    q('#install-module-detail').textContent = offer ? `${offer.version} · ${offer.source}`
      : status ? 'No compatible module package available' : 'Checking the module package…'

    const moduleButton = q('#install-module-update')
    moduleButton.hidden = !offer
    moduleButton.disabled = busy || runningJobs
    q('span', moduleButton).textContent = offer ? `Update to ${offer.version}` : 'Update'
    q('#installed-module-version').textContent = `Installed ${status?.installedVersion || '—'}`
    q('#module-update-detail').textContent = offer
      ? `${offer.version} available · ${offer.source}${runningJobs ? ' · Stop active mining jobs to update' : ''}`
      : update?.error ? `Check failed: ${update.error}` : update ? 'Up to date' : 'Checking for updates…'
    q('#miner-update-rows').innerHTML = miners.map(({ current, name, offer: minerOffer, status: minerStatus }) =>
      `<div class="mining-update-row"><div><h3>${escapeHtml(name)}</h3><p>${current.state === 'verified' ? 'Installed' : 'Invalid'} ${escapeHtml(current.version)}</p><p>${escapeHtml(minerStatus)}</p></div>${minerOffer ? `<button class="button primary small" type="button" data-miner-update="${escapeHtml(current.id)}" ${busy ? 'disabled' : ''}>${current.state === 'verified' ? 'Update to' : 'Install'} ${escapeHtml(minerOffer.version)}</button>` : ''}</div>`
    ).join('') || '<p class="mining-update-empty">No miners installed.</p>'

    qa('.mining-updates-trigger').forEach(button => {
      const label = availableCount ? `${availableCount} update${availableCount === 1 ? '' : 's'}` : 'Updates'
      q('[data-update-trigger-label]', button).textContent = label
      q('.mining-update-arrow', button).hidden = availableCount === 0
      button.classList.toggle('has-updates', availableCount > 0)
      button.setAttribute('aria-label', availableCount ? `Mining updates, ${availableCount} available` : 'Mining updates')
    })
    qa('[data-module-update-summary]').forEach(summary => {
      summary.hidden = !status?.installed || (!availableCount && !update?.error)
      summary.classList.toggle('warning', availableCount > 0)
      q('span', summary).textContent = availableCount ? `${availableCount} mining update${availableCount === 1 ? '' : 's'} available.`
        : 'Mining update check failed.'
    })
    qa('[data-cancel-update]').forEach(button => {
      button.hidden = !state.updateTask?.canCancel
    })
  }

  const renderLogSelect = () => {
    const select = q('#log-job-select')
    if (!select) return
    const previous = select.value
    setSelectOptions(select, state.jobs.map((job) => ({ value: job.id, label: `${job.name} - ${job.runtimeState}` })), previous || state.jobs[0]?.id)
  }

  const renderLogStats = () => {
    const job = state.jobs.find((entry) => entry.id === value('#log-job-select')) || state.jobs[0]
    const values = qa('.log-stats strong')
    const metrics = job?.runtimeMetrics
    const reportsShares = job?.miner?.id !== 'nonsenseminer'
    if (values[0]) values[0].textContent = metrics?.startedAt ? formatUptime(metrics.startedAt) : '--'
    if (values[1]) values[1].textContent = reportsShares && Number.isFinite(metrics?.acceptedShares) ? String(metrics.acceptedShares) : '--'
    if (values[2]) values[2].textContent = reportsShares && Number.isFinite(metrics?.rejectedShares) ? String(metrics.rejectedShares) : '--'
    if (values[3]) values[3].textContent = reportsShares && Number.isFinite(metrics?.staleShares) ? String(metrics.staleShares) : '--'
    if (values[4]) values[4].textContent = metrics?.hashrateHps ? formatHashrate(metrics.hashrateHps, metrics.hashrateUnit) : '--'
  }

  async function refreshLogs() {
    if (!state.status?.installed || state.jobs.length === 0) {
      if (q('#mining-log')) q('#mining-log').textContent = 'No managed miner output yet.'
      return
    }
    const jobId = value('#log-job-select') || state.jobs[0].id
    const lines = await request('logs', { jobId, limit: 120 })
    if (q('#mining-log')) q('#mining-log').textContent = lines.length ? lines.join('\n') : 'No managed miner output yet.'
    renderLogStats()
  }

  let miniConsoleSequence = 0
  let miniConsoleRefreshTimer = null
  const compactMiniLogLine = (line) => String(line || '')
    .replace(/^\S+\s+\[[^\]]+\]\s+/, '')
    .replace(/^\s*\[[^\]]+\]\s*/, '')
    .trim()
    .slice(0, 180)
  async function refreshMiniConsole() {
    const output = q('#mining-mini-console')
    const label = q('#mini-console-job')
    const status = q('#mini-console-state')
    if (!output || !label || !status) return
    const job = state.jobs.find((entry) => ['running', 'connecting', 'restarting'].includes(entry.runtimeState))
    const miner = altbaseActive() ? altbaseMining.state : null
    const sequence = ++miniConsoleSequence
    status.classList.toggle('active', Boolean(job || miner))
    status.textContent = job || miner ? 'Live' : 'Idle'
    if (!job) {
      label.textContent = miner ? 'Altbase Coin - CPU' : 'No active miner'
      output.textContent = miner ? `${altbasePhaseLabel(miner)}\n${formatHashrate(miner.hashrate)} · ${altbaseShareLabel(miner)}` : 'Start a miner to see its latest output.'
      return
    }
    label.textContent = `${job.name} - ${job.miner?.id || 'miner'}`
    try {
      const lines = await request('logs', { jobId: job.id, limit: 12 })
      if (sequence !== miniConsoleSequence) return
      const compact = lines.map(compactMiniLogLine).filter(Boolean).slice(-10)
      output.textContent = compact.length ? compact.join('\n') : 'Miner is starting...'
      output.scrollTop = output.scrollHeight
    } catch {
      if (sequence === miniConsoleSequence) output.textContent = 'Waiting for miner output...'
    }
  }
  const scheduleMiniConsoleRefresh = () => {
    if (miniConsoleRefreshTimer || !q('[data-view="dashboard"]')?.classList.contains('active')) return
    miniConsoleRefreshTimer = setTimeout(() => {
      miniConsoleRefreshTimer = null
      void refreshMiniConsole()
    }, 900)
  }

  let logRefreshTimer = null
  let logRefreshInFlight = false
  let logRefreshQueued = false
  const scheduleLogRefresh = () => {
    logRefreshQueued = true
    if (logRefreshTimer || logRefreshInFlight) return
    logRefreshTimer = setTimeout(async () => {
      logRefreshTimer = null
      if (!logRefreshQueued) return
      logRefreshQueued = false
      logRefreshInFlight = true
      try {
        await refreshLogs()
      } catch {
        // A later miner event will retry without interrupting the running job.
      } finally {
        logRefreshInFlight = false
        if (logRefreshQueued) scheduleLogRefresh()
      }
    }, 750)
  }

  let minerUpdateRequest = null
  async function refreshMinerUpdates(force = false) {
    if (!state.status?.installed) return
    if (minerUpdateRequest) return minerUpdateRequest
    minerUpdateRequest = (async () => {
      try {
        const result = await request('checkMinerUpdates', { force })
        state.minerUpdates = Array.isArray(result?.miners) ? result.miners : []
        state.minerUpdateError = ''
      } catch (error) {
        state.minerUpdates = []
        state.minerUpdateError = error.message
      }
      renderCoinOptions()
      renderMiners()
      renderModuleUpdate()
    })()
    try { await minerUpdateRequest } finally { minerUpdateRequest = null }
  }

  let moduleUpdateRequest = null
  let moduleUpdateTimer = null
  let lastModuleUpdateAttempt = 0
  async function refreshModuleUpdate(force = false) {
    if (moduleUpdateRequest) return moduleUpdateRequest
    lastModuleUpdateAttempt = Date.now()
    moduleUpdateRequest = (async () => {
      try {
        state.moduleUpdate = await request('checkModuleUpdates', { force })
      } catch (error) {
        state.moduleUpdate = { error: error instanceof Error ? error.message : String(error) }
      }
      renderSettings()
      return state.moduleUpdate
    })()
    try { return await moduleUpdateRequest } finally {
      moduleUpdateRequest = null
      lastModuleUpdateAttempt = Date.now()
      clearTimeout(moduleUpdateTimer)
      moduleUpdateTimer = setTimeout(() => void refreshModuleUpdateIfDue(), state.moduleUpdate?.error ? 5 * 60_000 : 15 * 60_000)
    }
  }

  async function refreshModuleUpdateIfDue() {
    if (!host || !hostReady || !state.status || document.hidden) return
    const retry = Boolean(state.moduleUpdate?.error)
    const interval = retry ? 5 * 60_000 : 15 * 60_000
    if (Date.now() - lastModuleUpdateAttempt >= interval) {
      await Promise.all([refreshModuleUpdate(retry), refreshMinerUpdates(retry)])
    }
  }

  document.addEventListener('visibilitychange', () => void refreshModuleUpdateIfDue())
  window.addEventListener('focus', () => void refreshModuleUpdateIfDue())
  qa('[data-review-module-update]').forEach(button => button.addEventListener('click', () => {
    const quickStart = q('#quick-start-dialog')
    if (quickStart?.open) quickStart.close()
    state.updatesReturnTo = q('.screen.active')?.dataset.view || 'dashboard'
    setScreen('updates')
  }))
  q('#close-mining-updates')?.addEventListener('click', () => setScreen(state.updatesReturnTo))

  async function refreshData() {
    state.status = await request('status')
    if (!state.status.installed) {
      altbaseMining.state = null
      state.jobs = []
      state.installedMiners = []
      state.customPools = []
      state.minerUpdates = []
      renderModuleUpdate()
      setScreen('install')
      return
    }
    const [catalog, customPools, jobs, miners, hardware] = await Promise.all([
      request('catalog'), request('customPools'), request('listJobs'), request('installedMiners'), request('hardware'),
    ])
    state.catalog = catalog
    state.customPools = customPools
    state.jobs = jobs
    state.installedMiners = miners
    state.hardware = hardware
    renderCoinOptions()
    renderJobs()
    renderMiners()
    renderPools()
    renderHardware()
    renderSettings()
    renderLogSelect()
    renderLogStats()
    void refreshMiniConsole()
  }

  async function applyPackageUpdate(offer, { initial = false } = {}) {
    if (!offer || state.updateTask) return
    const remote = offer.method === 'installModuleUpdate'
    const name = offer.id || 'Mining'
    const errorLabel = q(initial ? '#install-module-error' : '#mining-update-error')
    const progress = initial ? '#install-progress' : '#module-update-progress'
    const params = offer.id ? { minerId: offer.id, version: offer.version } : { version: offer.version }
    state.updateTask = { ...offer, progress, canCancel: remote || Boolean(offer.id) }
    errorLabel.hidden = true
    renderModuleUpdate()
    setProgress(progress, `${offer.method === 'install' ? 'Verifying' : 'Downloading'} ${name} ${offer.version}…`, 0, 0)
    try {
      if (!initial && !offer.id) {
        state.status = await request('status')
        if (state.status.runningJobs?.length) throw new Error('Stop active mining jobs to update the module.')
      }
      const result = await request(offer.method, params)
      if (!offer.id) {
        if (!result?.installed || result.installedVersion !== offer.version) throw new Error('The requested version was not installed. Check for updates again.')
        window.location.reload()
        return
      }
      await refreshData()
      showToast(`${name} ${offer.version} installed`)
    } catch (error) {
      errorLabel.textContent = error.message
      errorLabel.hidden = false
    } finally {
      state.updateTask = null
      clearProgress(progress)
      renderModuleUpdate()
    }
  }

  q('#install-module')?.addEventListener('click', () => void applyPackageUpdate(moduleOffer(), { initial: true }))
  q('#install-bundled-module')?.addEventListener('click', () => void applyPackageUpdate(moduleOffer({ bundledOnly: true }), { initial: true }))
  q('#install-module-update')?.addEventListener('click', () => void applyPackageUpdate(moduleOffer()))
  q('#miner-update-rows')?.addEventListener('click', event => {
    const button = event.target.closest('[data-miner-update]')
    if (!button) return
    const miner = installedMinerUpdates().find(row => row.current.id === button.dataset.minerUpdate)
    void applyPackageUpdate(miner?.offer)
  })
  qa('[data-cancel-update]').forEach(button => button.addEventListener('click', async () => {
    const task = state.updateTask
    if (!task?.canCancel) return
    try {
      const response = task.id ? await request('cancelMinerDownload', { minerId: task.id }) : await request('cancelModuleDownload')
      if (response?.ok === false) showToast('No download is active yet.')
    } catch (error) { showError(error) }
  }))

  q('#refresh-dashboard')?.addEventListener('click', () => void Promise.all([refreshData(), refreshModuleUpdate(true)]).catch(showError))
  q('#quick-start-dashboard')?.addEventListener('click', () => {
    const preferredCoinId = state.context.selectedCoinId || state.quickCoinId || value('#job-coin')
    if (preferredCoinId === 'altbase') {
      setScreen('altbase')
      return
    }
    const coinId = quickPoolsForCoin(preferredCoinId).length > 0
      ? preferredCoinId
      : (state.catalog?.coins || []).find((coin) => quickPoolsForCoin(coin.id).length > 0)?.id
    if (!coinId) return showError(new Error('No coin has a configured pool and compatible miner on this computer'))
    void openQuickStartForCoin(coinId).catch(showError)
  })
  q('#refresh-catalog')?.addEventListener('click', () => void refreshData().then(() => showToast('Bundled catalog refreshed')).catch(showError))
  q('#detect-hardware')?.addEventListener('click', async () => {
    const button = q('#detect-hardware')
    button.disabled = true
    try { state.hardware = await request('hardware'); renderHardware(); showToast('Hardware detection refreshed') } catch (error) { showError(error) } finally { button.disabled = false }
  })
  q('#detect-dashboard-hardware')?.addEventListener('click', async () => {
    const button = q('#detect-dashboard-hardware')
    button.disabled = true
    try { state.hardware = await request('hardware'); renderHardware(); showToast('Hardware detection refreshed') } catch (error) { showError(error) } finally { button.disabled = false }
  })
  q('#refresh-module')?.addEventListener('click', async (event) => {
    const button = event.currentTarget
    button.disabled = true
    q('span', button).textContent = 'Checking…'
    try {
      await refreshData()
      await Promise.all([refreshModuleUpdate(true), refreshMinerUpdates(true)])
    } catch (error) { showError(error) } finally {
      button.disabled = false
      q('span', button).textContent = 'Check for updates'
    }
  })
  q('#verify-module')?.addEventListener('click', async () => {
    try { const result = await request('verify'); showToast(`Verified ${result.files} module files`) } catch (error) { showError(error) }
  })
  q('#open-data-folder')?.addEventListener('click', () => void request('openDataFolder').catch(showError))
  q('#open-logs-folder')?.addEventListener('click', () => void request('openLogsFolder').catch(showError))
  q('#settings-open-logs')?.addEventListener('click', () => void request('openLogsFolder').catch(showError))
  q('#clear-mining-cache')?.addEventListener('click', async () => {
    try { await request('clearCache'); await refreshData(); showToast('Download cache cleared') } catch (error) { showError(error) }
  })
  q('#clear-logs')?.addEventListener('click', async () => {
    try { await request('clearLogs', { jobId: value('#log-job-select') || undefined }); await refreshLogs(); showToast('Mining logs cleared') } catch (error) { showError(error) }
  })
  q('#remove-module')?.addEventListener('click', async () => {
    if (!await confirmAction({
      title: 'Remove Mining module?',
      message: 'Stop all jobs and remove the Mining module, miners, configurations and logs? Wallet balances and transaction history are not affected.',
      confirmLabel: 'Remove module',
      danger: true,
    })) return
    try { await request('remove', { preserveData: false }); await refreshData(); setScreen('install'); showToast('Mining module removed') } catch (error) { showError(error) }
  })
  q('#validate-job')?.addEventListener('click', () => void validateJob().catch(showError))
  q('#save-job')?.addEventListener('click', () => void saveCurrentJob().then(() => setScreen('dashboard')).catch(showError))
  q('#save-draft')?.addEventListener('click', () => void saveCurrentJob().catch(showError))
  q('#download-start')?.addEventListener('click', () => void downloadAndStart().catch(showError))
  qa('#review-confirm-config, #review-confirm-risk').forEach((input) => input.addEventListener('change', updateReviewConsent))
  q('#new-mining-job')?.addEventListener('click', () => {
    state.editingJobId = null
    state.rawDirty = false
    state.currentStep = 1
    state.maxStepReached = 1
    state.autoJobName = ''
    state.autoConfigFile = ''
    state.poolDraft = { key: '', host: '', port: '', protocol: '', endpointUrl: '', customized: false }
    if (q('#job-name')) q('#job-name').value = ''
    if (q('#job-config-file')) q('#job-config-file').value = ''
    if (q('#job-raw-config')) q('#job-raw-config').value = ''
    if (q('#cpu-threads')) q('#cpu-threads').value = '1'
    if (q('#review-confirm-config')) q('#review-confirm-config').checked = false
    if (q('#review-confirm-risk')) q('#review-confirm-risk').checked = false
    renderCoinOptions()
    renderHardware()
    setStep(1)
    updateReviewConsent()
    setScreen('job')
  })
  q('#cancel-miner-download')?.addEventListener('click', async () => {
    const selected = selectedMiner()
    if (!selected) return
    try { await request('cancelMinerDownload', { minerId: selected.miner.id }); showToast('Miner download cancelled') } catch (error) { showError(error) }
  })
  q('#copy-job-address')?.addEventListener('click', async () => {
    const identity = String(state.miningIdentity?.value || '')
    if (!identity) return
    try { await navigator.clipboard.writeText(identity); showToast('Public mining identity copied') } catch { showToast('Clipboard is unavailable', 'error') }
  })
  q('#job-coin')?.addEventListener('change', () => {
    state.editingJobId = null
    state.rawDirty = false
    state.userSelectedCoinId = value('#job-coin')
    const coin = selectedCoin()
    const supported = coin?.hardware || []
    state.hardwareMode = supported.includes('gpu') ? 'gpu' : supported.includes('cpu') ? 'cpu' : supported[0] || 'gpu'
    renderHardwareModes()
    renderAlgorithmOptions()
    renderHardware()
  })
  q('#job-algorithm')?.addEventListener('change', () => { state.rawDirty = false; renderMinerChoices(); renderPoolChoices(); void refreshMiningIdentity() })
  q('#job-miner-version')?.addEventListener('change', () => { state.rawDirty = false; renderArtifactDetails(); syncRawConfig() })
  q('#job-name')?.addEventListener('input', () => { state.autoJobName = null })
  q('#job-config-file')?.addEventListener('input', () => { state.autoConfigFile = null })
  q('#job-raw-config')?.addEventListener('input', () => { state.rawDirty = true })
  for (const [selector, key] of [['#job-pool-host', 'host'], ['#job-pool-port', 'port'], ['#job-pool-protocol', 'protocol']]) {
    const input = q(selector)
    const capture = (event) => {
      state.poolDraft.key = `${value('#job-coin')}:${value('#job-algorithm')}`
      state.poolDraft[key] = String(event.currentTarget.value ?? '')
      state.poolDraft.endpointUrl = ''
      state.poolDraft.customized = true
    }
    input?.addEventListener('input', capture)
    input?.addEventListener('change', capture)
  }
  qa('#job-name, #job-worker, #job-pool-host, #job-pool-port, #job-pool-protocol, #job-pool-username-template, #job-pool-password, #job-profile, #job-config-file, #job-reconnects, #job-timeout, #job-stats-interval, #job-api-enabled, #job-api-port, #job-restart, #job-restart-delay, #job-start-wallet, #job-pause-battery, #job-idle-only, #job-idle-delay, #intensity, #temp-limit, #cpu-threads').forEach((input) => input.addEventListener('change', () => { state.rawDirty = false; syncRawConfig() }))
  q('#log-job-select')?.addEventListener('change', () => void refreshLogs().catch(showError))
  q('#miner-search')?.addEventListener('input', applyMinerFilters)
  q('#miner-hardware-filter')?.addEventListener('change', applyMinerFilters)
  q('#module-confirm-cancel')?.addEventListener('click', () => settleConfirmation(false))
  q('#module-confirm-accept')?.addEventListener('click', () => settleConfirmation(true))
  q('#module-confirm-dialog')?.addEventListener('cancel', (event) => {
    event.preventDefault()
    settleConfirmation(false)
  })
  q('#module-confirm-dialog')?.addEventListener('close', () => {
    if (pendingConfirmation) settleConfirmation(false)
  })

  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="https://"]')
    if (!anchor || !parentBridge?.openExternal) return
    event.preventDefault()
    void parentBridge.openExternal(anchor.href)
  })

  window.addEventListener('message', (event) => {
    if (!embedded || event.source !== window.parent || event.data?.source !== 'altbase-wallet') return
    if (event.data.type === 'host-ready') {
      markHostReady()
      notifyParent('ready')
      return
    }
    if (event.data.type === 'response') {
      const requestId = String(event.data.requestId || '')
      const pending = parentRequests.get(requestId)
      if (!pending) return
      parentRequests.delete(requestId)
      pending.resolve(event.data.response || { ok: false, error: 'Wallet host returned an empty response' })
      return
    }
    if (event.data.type === 'event') {
      for (const listener of parentEventListeners) listener(event.data.payload)
      return
    }
    if (event.data.type === 'context') {
      markHostReady()
      const nextSelectedCoinId = event.data.selectedCoinId || state.context.selectedCoinId
      const nextEntryMode = event.data.entryMode === 'coin' && nextSelectedCoinId ? 'coin' : state.context.entryMode
      const scopeChanged = nextSelectedCoinId !== state.context.selectedCoinId || nextEntryMode !== state.context.entryMode
      if (scopeChanged) state.userSelectedCoinId = null
      state.context = {
        coins: Array.isArray(event.data.coins) ? event.data.coins : [],
        selectedCoinId: nextSelectedCoinId,
        entryMode: nextEntryMode,
        theme: event.data.theme || 'dark',
        language: event.data.language || 'en',
      }
      document.body.classList.toggle('light-module', state.context.theme === 'light')
      renderAltbaseMining()
      renderAltbaseActivity()
      if (state.catalog) {
        renderCoinOptions()
        renderPools()
        if (scopeChanged && state.context.entryMode === 'coin') {
          setScreen('dashboard')
          if (state.status?.installed && state.autoOpenedCoinId !== nextSelectedCoinId) {
            state.autoOpenedCoinId = nextSelectedCoinId
            void openQuickStartForCoin(nextSelectedCoinId).catch(showError)
          }
        }
      }
    }
  })

  if (host?.onEvent) host.onEvent((event) => {
    if (event?.type === 'module-download-progress') {
      if (state.updateTask?.method === 'installModuleUpdate' && event.version === state.updateTask.version) {
        setProgress(state.updateTask.progress, `${event.resumed ? 'Continuing' : 'Downloading'} Mining ${event.version}…`, event.received, event.total)
      }
    }
    if (event?.type === 'miner-download-progress') {
      if (state.updateTask?.id === event.minerId && state.updateTask.version === event.version) {
        setProgress(state.updateTask.progress, `${event.resumed ? 'Continuing' : 'Downloading'} ${event.minerId} ${event.version}…`, event.received, event.total)
      }
      setProgress('#miner-progress', `${event.resumed ? 'Continuing' : 'Downloading'} ${event.minerId} ${event.version}...`, event.received, event.total)
      if (q('#quick-start-dialog')?.open) {
        setProgress('#quick-start-progress', `${event.resumed ? 'Continuing' : 'Downloading'} ${event.minerId} ${event.version}...`, event.received, event.total)
        const percent = event.total > 0 ? Math.max(0, Math.min(100, Math.round((event.received / event.total) * 100))) : 0
        const button = q('#quick-start-run')
        const label = q('span', button)
        const icon = q('i', button)
        if (label) label.textContent = `Downloading ${percent}%`
        if (icon) icon.setAttribute('data-lucide', 'loader-circle')
        refreshIcons()
      }
    }
    if (event?.type === 'log') {
      if (q('[data-view="logs"]')?.classList.contains('active')) scheduleLogRefresh()
      scheduleMiniConsoleRefresh()
    }
    if (event?.type === 'job-metrics') {
      const job = state.jobs.find((entry) => entry.id === event.jobId)
      if (job) {
        job.runtimeMetrics = event.metrics
        renderJobs()
        renderLogStats()
        scheduleMiniConsoleRefresh()
      }
    }
    if (['module-installed', 'module-removed', 'miner-installed', 'miner-removed', 'custom-pools-changed', 'jobs-changed', 'job-state'].includes(event?.type)) {
      void refreshData().catch(showError)
    }
  })

  const initialize = async () => {
    const hashScreen = window.location.hash.replace('#', '')
    const requestedScreen = screens.some((screen) => screen.dataset.view === hashScreen) ? hashScreen : 'dashboard'
    setStep(1)
    refreshIcons()
    notifyParent('ready')
    if (!host) {
      setScreen(requestedScreen)
      return
    }
    try {
      if (embedded && !hostReady) {
        await Promise.race([
          hostReadyPromise,
          new Promise((_, reject) => setTimeout(() => reject(new Error('Wallet host did not initialize the Mining module')), 15_000)),
        ])
      }
      state.status = await request('status')
      void refreshModuleUpdate(false).catch(() => undefined)
      if (!state.status.installed) setScreen('install')
      else {
        await refreshData()
        const initialScreen = requestedScreen === 'install'
            ? 'dashboard'
            : requestedScreen
        setScreen(initialScreen)
        if (initialScreen === 'dashboard' && state.context.entryMode === 'coin' && state.context.selectedCoinId) {
          state.autoOpenedCoinId = state.context.selectedCoinId
          await openQuickStartForCoin(state.context.selectedCoinId)
        }
        void refreshMinerUpdates(false).catch(() => undefined)
      }
    } catch (error) {
      setScreen('install')
      showError(error)
    } finally {
      document.body.dataset.moduleReady = 'true'
    }
  }

  enhanceThemedSelects()
  refreshIcons()
  void initialize()
})()
