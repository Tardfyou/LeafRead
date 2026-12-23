(() => {
  const project = /^https:\/\/(www\.)?overleaf\.com\/project\//.test(location.href)
  const desk = location.href === chrome.runtime.getURL('desk.html')
  const host = document.createElement('leaf-read')
  host.lang = 'zh-CN'
  host.dir = 'ltr'
  host.translate = false
  document.documentElement.append(host)
  const root = host.attachShadow({mode:'closed'})
  const icon = path => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
  const mark = `<b>${icon('M12 6C9 4 6 4 2.5 4.5v14c3.5-.5 6.5-.5 9.5 1.5 3-2 6-2 9.5-1.5v-14C18 4 15 4 12 6v14M6 9h2.5M6 12h2.5M15.5 9H18M15.5 12H18')}</b>`
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    :host{all:initial;font:14px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#18312e;color-scheme:light}
    *{box-sizing:border-box} [hidden]{display:none!important} svg{flex-shrink:0}
    button{display:inline-flex;align-items:center;justify-content:center;gap:5px;font:inherit;color:inherit;cursor:pointer;border:none;background:transparent;border-radius:7px;padding:6px 9px;white-space:nowrap}
    button:hover,button[aria-pressed=true]{background:#e6f5ee;color:#00694d}
    button:focus-visible{outline:2px solid #138465;outline-offset:1px}
    button:disabled{opacity:.45;cursor:default}
    #launch,#panel{position:fixed;z-index:2147483646;box-shadow:0 10px 42px #142f3024,0 2px 6px #142f3014}
    #launch{bottom:22px;right:26px;gap:9px;border:1px solid #c8ded3;background:white;padding:7px 15px 7px 8px;border-radius:24px;font-weight:600}
    #launch:hover{background:#edf9f3}
    b{display:grid;place-items:center;background:#087756;color:white;width:28px;height:28px;border-radius:9px}
    b svg{width:19px;height:19px}
    #panel{display:flex;flex-direction:column;width:min(470px,96vw);max-height:calc(100vh - 18px);background:white;border:1px solid #d4e1db;overflow:hidden;border-radius:16px;font-size:13px}
    header,footer,nav{display:flex;gap:4px;align-items:center;padding:12px 14px}
    header{gap:10px;cursor:move;user-select:none;touch-action:none;background:linear-gradient(115deg,#f3fbf7,#fff 75%)}
    strong{font-size:16px;letter-spacing:-.35px;font-weight:680}
    small{color:#61736e;font-size:12px;border-left:1px solid #cfddd7;padding-left:11px}
    #close{margin-left:auto;color:#4f645d;padding:6px}
    .languages{display:flex;align-items:center;gap:10px;padding:1px 18px 10px;color:#51685f;font-size:13px}
    .languages select{appearance:auto;max-width:47%;min-width:0;padding:3px 1px;border:0;background:transparent;color:#1d5141;font:inherit;cursor:pointer}
    .languages select:hover{background:#f2f8f5}
    #direction{display:flex;align-items:center;color:#859b92}
    .languages #hint{margin-left:auto;font-size:12px;color:#876221}
    #track{height:2px;background:#eef4f0;flex-shrink:0}
    #bar{height:2px;background:#159569;width:0}
    #pending{padding:14px 21px;color:#45655b;background:#f3f9f6;font-size:13px}
    #scroll{overflow:auto;overscroll-behavior:contain;max-height:min(60vh,665px);padding:0 21px;user-select:text}
    article{font-size:16px;line-height:1.85;overflow-wrap:anywhere;white-space:pre-wrap;padding:17px 0;color:#142724}
    mark{background:#ffe8a7;border-radius:3px;color:#623400}
    article.reviewed{border-left:2px solid #cfe8dd;padding-left:12px;margin:9px 0;padding-block:7px}
    article+article{border-top:1px solid #e5eeea}
    section{color:#546862;font:16px/1.5 Georgia,serif;margin:0 0 11px;border-left:2px solid #a5d2bf;padding-left:12px}
    #scroll:not(.compare) article:not(.check) section{display:none}
    .check aside{font-size:12px;color:#865425;background:#fff5dd;padding:4px 8px;border-radius:6px;margin-bottom:10px}
    footer{justify-content:space-between;border-top:1px solid #e6ecea;flex-wrap:wrap;padding:10px 12px}
    #status{display:flex;align-items:center;gap:6px;color:#55706a;padding:0 5px;font-size:12px}
    #status:before{content:"";width:6px;height:6px;border-radius:50%;background:#169066}
    #status[data-busy=true]:before{background:#c1821c}
    #pdfNote{font-size:13px;line-height:1.6}
    #pdfNote,#message{padding:14px 19px;line-height:1.7;color:#704916;background:#fff8eb;max-height:22vh;overflow:auto}
    nav{padding:0;gap:2px;margin-left:auto;flex-wrap:wrap}
    #fine{color:white;font-weight:550;background:#087756;padding-inline:11px}
    #fine:hover,#confirm{color:white;background:#075b44}
    #ask{padding:14px 18px;background:#f0f8f4;overflow:auto}
    #ask nav{justify-content:flex-end;margin-top:8px;gap:8px}
    @media(max-width:440px){nav button{padding:5px 6px}small{max-width:42vw;line-height:1.25}}
  `)
  root.adoptedStyleSheets = [sheet]
  root.innerHTML = `
  <button id="launch" title="翻译当前 PDF 页 · 划选文字也可翻译">${mark}翻译本页</button>
  <div id="panel" role="region" aria-label="论文翻译" hidden>
    <header>${mark}<strong>LeafRead</strong><small id="source"></small><button id="close" title="关闭 (Esc)" aria-label="关闭">${icon('M5 5l14 14M19 5L5 19')}</button></header>
    <div class="languages">
      <select id="from" aria-label="原文语言"></select>
      <span id="direction">${icon('M3 12h18M16 7l5 5-5 5')}</span>
      <select id="to" aria-label="译文语言"></select>
      <span id="hint"></span>
    </div>
    <div id="track"><div id="bar"></div></div>
    <div id="pdfNote" role="alert" hidden>本页 PDF 文字层中，比较符号附近有无法识别的字符。请对照原页，或改选 LaTeX 源码。</div>
    <div id="scroll" tabindex="0" aria-label="翻译结果"></div>
    <div id="pending" hidden></div>
    <div id="message" role="alert" hidden></div>
    <div id="ask" hidden><span></span><nav><button id="cancel">取消</button><button id="confirm">发送并精译</button></nav></div>
    <footer><span id="status" role="status"></span><nav>
      <button id="retry" hidden>重试</button>
      <button id="compare" aria-pressed="false" title="显示或隐藏原文">${icon('M3 4h18v16H3zM12 4v16M6 9h3M6 12h3M15 9h3M15 12h3')}对照</button>
      <button id="copy" title="仅复制译文">${icon('M9 9h12v12H9zM5 15H3V3h12v2')}<span>复制</span></button>
      <button id="page" title="翻译当前 PDF 页">${icon('M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6')}本页</button>
      <button id="fine" title="确认后发送至 DeepSeek">${icon('M10 3q0 9-8 10 8 1 8 9 1-8 9-9-8-1-9-10M19 2v6M16 5h6')}AI 精译</button>
    </nav></footer>
  </div>`
  const $ = id => root.getElementById(id)
  const panel = $('panel'), scroll = $('scroll')
  let current, request, output = [], drag, origin, selectedTimer, manualPosition
  let enabled = true
  const prefs = {auto:true,target:'zh',compare:false,hyMt:false}
  const ready = chrome.storage.local.get(prefs).then(values=>{
    Object.assign(prefs,values)
    setCompare(prefs.compare)
    $('to').value = prefs.target
  })
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area !== 'local') return
    for (const key of Object.keys(prefs)) if (changes[key]) prefs[key] = changes[key].newValue
    if (changes.compare) setCompare(prefs.compare)
    if ((changes.reviewMemory || changes.hyMt) && current) close()
    if (changes.sites && !project && !desk) {
      const contains = list => list?.includes(location.protocol+'//*/*') ||
        list?.includes(location.protocol+'//'+location.hostname+'/*')
      if (contains(changes.sites.oldValue) && !contains(changes.sites.newValue)) {
        enabled = false
        close()
        releaseEngines()
      }
      if (contains(changes.sites.newValue)) enabled = true
    }
  })
  $('launch').hidden = !project
  $('page').hidden = desk
  if (!project) {
    $('page').lastChild.textContent = '正文'
    $('page').title = '提取并翻译网页正文'
  }
  languageOptions($('from'),true)
  languageOptions($('to'))
  $('to').value = 'zh'
  const place = (x,y) => {
    panel.style.left = Math.max(0,Math.min(x, innerWidth-panel.offsetWidth-6))+'px'
    panel.style.top = Math.max(0,Math.min(y, innerHeight-panel.offsetHeight-6))+'px'
  }
  function show(item) {
    current = item
    $('launch').hidden = true
    panel.hidden = false
    $('source').textContent = item.label + (item.text ? '  ·  '+item.text.length.toLocaleString()+' 字符' : '')
    const pdf = document.querySelector('.pdfjs-viewer-inner, .pdfViewer')?.getBoundingClientRect()
    if (manualPosition) return place(...manualPosition)
    const left = Math.max(10,(pdf?.left ?? innerWidth/2) - panel.offsetWidth - 12)
    const nearRight = item.rect && item.rect.left+item.rect.width/2 > innerWidth/2
    const x = item.label.startsWith('PDF') ? left : nearRight ? 14 : innerWidth-panel.offsetWidth-20
    place(x, Math.min(92,innerHeight*0.12))
  }
  const fit = () => place(panel.offsetLeft, panel.offsetTop)
  new ResizeObserver(fit).observe(panel)
  window.addEventListener('resize',fit)
  const handle = root.querySelector('header')
  handle.onpointerdown = e => {
    if (e.target.closest('button')) return
    drag = [e.clientX-panel.offsetLeft,e.clientY-panel.offsetTop]
    handle.setPointerCapture(e.pointerId)
  }
  handle.onpointermove = e => {
    if (!drag) return
    manualPosition = [e.clientX-drag[0], e.clientY-drag[1]]
    place(...manualPosition)
  }
  handle.onlostpointercapture = () => drag = null

  function close() {
    request?.abort()
    manualPosition = null
    clearTimeout(selectedTimer)
    panel.hidden = true
    $('launch').hidden = !project || !enabled
    current = null
    output = []
    scroll.replaceChildren()
  }
  $('close').onclick = close
  function setCompare(value) {
    scroll.classList.toggle('compare',value)
    $('compare').setAttribute('aria-pressed',value)
  }
  $('compare').onclick = () => {
    const value = !scroll.classList.contains('compare')
    setCompare(value)
    chrome.storage.local.set({compare:value})
  }
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.join('\n\n'))
      root.querySelector('#copy span').textContent = '已复制'
    } catch { root.querySelector('#copy span').textContent = '复制失败' }
    setTimeout(() => root.querySelector('#copy span').textContent='复制',1500)
  }
  function message(text) {
    $('message').hidden = !text
    $('message').textContent = text
  }
  function status(text) {
    $('status').textContent = text
    $('status').dataset.busy = String(!text.includes('完成'))
  }

  function addRow(block, result, target) {
    const row = document.createElement('article')
    const original = document.createElement('section')
    original.dir = 'auto'
    original.lang = block.from
    const translated = document.createElement('div')
    translated.dir = 'auto'
    translated.lang = target
    if (block.notation && !block.corrected) {
      const note = document.createElement('small')
      note.textContent = /[\uE000-\uF8FF]/.test(result)
        ? '公式含特殊字体，请对照 PDF 原页' : '公式原样保留'
      translated.textContent = result
      row.append(note,translated)
      scroll.append(row)
      return
    }
    const flags = block.corrected ? [] : review(block.original,result,block.from,target)
    if (block.corrected) {
      row.classList.add('reviewed')
      row.title = '此段来自已导入的本机校订稿'
    }
    if (flags.length || block.fallback) {
      const note = document.createElement('aside')
      note.textContent = [block.fallback,flags.length ? '请核实'+flags.join('和') : ''].filter(Boolean).join(' · ')
      row.className = 'check'
      row.append(note)
    }
    function fill(element,content) {
      if (!flags.length) { element.textContent = content; return }
      // Highlight only evidence, never inject markup from a page or model.
      const signals = /\d+(?:[.,]\d+)*[%％]?|\b(?:not|no|never|cannot|unless|without|outside)\b|不在|之外/gi
      let pos = 0
      for (const match of content.matchAll(signals)) {
        const span = document.createElement('mark')
        span.textContent = match[0]
        element.append(content.slice(pos,match.index),span)
        pos = match.index+match[0].length
      }
      element.append(content.slice(pos))
    }
    fill(original,block.original)
    fill(translated,result)
    if (block.from !== target) row.append(original)
    row.append(translated)
    scroll.append(row)
  }

  async function read(item, {fresh=false, cloud=false, reverse=false} = {}) {
    if (!item || !enabled) return
    request?.abort()
    request = new AbortController()
    const {signal} = request
    $('pending').hidden=true
    const progress = value => { if (!signal.aborted) status(value) }
    output = []
    scroll.replaceChildren()
    scroll.scrollTop = 0
    $('bar').style.width = '0%'
    $('hint').textContent = ''
    $('pdfNote').hidden = !item.damagedRelation
    $('copy').disabled = $('fine').disabled = true
    $('retry').hidden = $('ask').hidden = true
    $('compare').disabled = !item.text
    message('')
    show(item)
    await ready
    if (signal.aborted) return
    if (fresh) {
      $('from').value = 'auto'
      $('to').value = prefs.target
    }
    $('from').options[0].text = '自动识别'
    if (!item.text && item.waitForPdf) {
      progress('等待 PDF 渲染…')
      const until = Date.now()+20000
      while (!signal.aborted && Date.now() < until) {
        await new Promise(resolve=>setTimeout(resolve,500))
        if (signal.aborted) return
        const page = pageText()
        if (page?.text) return start({...page,paper:true})
      }
    }
    if (!item.text) {
      status('未找到文字')
      message(project ? '请等待 Overleaf 内置 PDF 渲染后再点「本页」，或划选左侧源码。图片和扫描页无法取词。'
        : '没有找到可阅读的正文，请直接划选页面文字。')
      return
    }
    const pending=$('pending')
    const started=Date.now()
    const tick=()=>{
      if (signal.aborted) return
      pending.hidden=false
      const seconds=Math.floor((Date.now()-started)/1000)
      pending.textContent='正在翻译，译文将按段显示'+(seconds ? ' · '+seconds+' 秒' : '…')
    }
    tick()
    const timer=setInterval(tick,1000)
    const done=()=>{
      clearInterval(timer)
      signal.removeEventListener('abort',done)
      if (!signal.aborted) pending.hidden=true
    }
    signal.addEventListener('abort',done,{once:true})
    let name = cloud ? 'DeepSeek' : '本机'
    progress('正在识别语言…')
    try {
      const plan = await planTranslation({...item,reverse,wholeSentences:true},$('from').value,$('to').value,cloud,signal)
      signal.throwIfAborted()
      const {source,target,mixed,blocks,uncertain} = plan
      if ($('from').value === 'auto') {
        $('from').options[0].text = mixed ? '自动 · 多语种' : '自动 · '+languageNames[source]
        if (uncertain && !mixed) $('hint').textContent = '可手动校正'
      }
      $('to').value = target
      if (source === target && !mixed) {
        status('语言相同')
        message('原文已是'+languageNames[target]+'，请在上方切换译文语言。')
        return
      }
      const model = !cloud && prefs.hyMt && target==='zh' && blocks.some(b=>b.from==='en' && !b.corrected)
        ? {fallbacks:0,offline:false} : null
      if (model) name='本机精译'
      $('fine').disabled = cloud
      const failures = new Map()
      for (const block of blocks) {
        signal.throwIfAborted()
        progress(name+' · '+(output.length+1)+' / '+blocks.length)
        const engine = engineFor(block.from,target,block.technical,cloud,signal,progress,model)
        const previous=model?.fallbacks
        let result
        try {
          if (!block.from) throw Error('此段语言暂不支持')
          if (failures.has(block.from)) throw Error(failures.get(block.from))
          result = block.corrected ?? (block.from === target ? block.original : (await block.translate(engine)).trim())
          signal.throwIfAborted()
          if (!result) throw Error('未返回译文，请重试。')
        } catch (error) {
          if (signal.aborted || !mixed || cloud) throw error
          failures.set(block.from,error.message)
          const failed = document.createElement('article')
          failed.className = 'check'
          const note = document.createElement('aside')
          note.textContent = (languageNames[block.from] || '原文') + '未翻译 · ' + error.message
          failed.append(note,block.original)
          scroll.append(failed)
          output.push(null)
          continue
        }
        if (model && previous!==model.fallbacks) {
          block.fallback = model.offline ? '本机模型不可用，已用 Chrome 翻译' : '本机精译未通过核对，已用 Chrome 翻译'
        }
        output.push(result)
        addRow(block,result,target)
        $('bar').style.width = output.length/blocks.length*100+'%'
      }
      if (failures.size) {
        status('部分未译')
        $('bar').style.width = '100%'
        $('retry').textContent = '重试'
        $('retry').hidden = false
      } else {
        const count = blocks.filter(block=>block.corrected).length
        if (model?.fallbacks) status('已完成 · '+model.fallbacks+' 段改用 Chrome')
        else if (count===blocks.length) status('本机校订 · 已完成')
        else status(name+' · 已完成'+(count ? ' · '+count+' 处校订' : ''))
        $('copy').disabled = !output.length
      }
    } catch (e) {
      if (signal.aborted) return
      status(name+' · 已暂停')
      $('retry').textContent = cloud ? '本机重译' : '重试'
      $('retry').hidden = false
      message(e.message || '翻译失败，请重试。')
    } finally {
      done()
      if (!signal.aborted && cloud) $('fine').disabled = false
    }
  }
  const start = item => read(item,{fresh:true,reverse:true})
  const whole = () => start(project ?
    {...(pageText() || {text:'',label:'PDF 本页'}),paper:true,waitForPdf:true} : articleText())
  $('from').onchange = () => read(current,{reverse:true})
  $('to').onchange = () => read(current)
  $('retry').onclick = () => read(current)
  $('launch').onclick = $('page').onclick = whole
  $('fine').onclick = async e => {
    if (!e.isTrusted) return
    const id = request
    try {
      const configured = await chrome.runtime.sendMessage({action:'configure'})
      if (configured !== true || id !== request || id.signal.aborted) return
      root.querySelector('#ask span').textContent = '将当前'+current.label+'（'+current.text.length.toLocaleString()+' 字符）发送至 DeepSeek，译为'+languageNames[$('to').value]+'。按 API 用量计费，请先确认允许外发。'
      $('ask').hidden = false
    } catch { message('扩展已更新，请刷新当前标签页。') }
  }
  $('cancel').onclick = () => $('ask').hidden = true
  $('confirm').onclick = e => {
    if (e.isTrusted && !$('ask').hidden && current) read(current,{cloud:true})
  }
  if (desk) {
    const input = document.querySelector('#input')
    const submit = () => {
      const text = input.value.trim()
      if (text) start({text,label:'粘贴文本'})
      else input.focus()
    }
    document.querySelector('#run').onclick = submit
    document.querySelector('#clear').onclick = () => { input.value=''; close(); input.focus() }
    input.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit() }
    input.focus()
  }

  // Resolve :hover only on the shortcut, with no page-wide pointer tracking.
  function pointedParagraph() {
    if (desk) return null
    const node = [...document.querySelectorAll(':hover')].at(-1)
    if (!node || node === host) return null
    if (project) {
      const layer = node.closest('.textLayer')
      const span = node.closest('span')
      if (layer && span) {
        const text = layerText(layer,span)
        if (text) return {text,label:'PDF 段落',paper:true,topics:pdfTopics(layer),damagedRelation:damagedRelation(layer.textContent)}
      }
      const line = node.closest('.cm-line')
      if (line?.innerText.trim()) return {text:line.innerText.trim(),label:'LaTeX 当前行',paper:true}
      return null
    }
    const el = node.closest('p,li,blockquote,td,figcaption,h1,h2,h3,h4,h5,h6')
    if (!el || el.closest(blocked) || el.querySelector(blocked) || !el.innerText.trim()) return null
    return {text:el.innerText.trim(),label:'网页段落',hint:el.closest('[lang]')?.lang,rect:el.getBoundingClientRect()}
  }
  function pick(scope) {
    if (!scope) {
      const node = getSelection()?.anchorNode
      scope = document.activeElement?.closest('.cm-content') || (node?.nodeType === 1 ? node : node?.parentElement)
    }
    if (!scope || scope === host || desk) return null
    if (project) {
      const item = selection(scope)
      return item?.text ? {...item,paper:true} : null
    }
    return webSelection(scope)
  }
  document.addEventListener('pointerdown', e => {
    clearTimeout(selectedTimer)
    origin = enabled && !desk && prefs.auto && e.isTrusted && e.button === 0 && e.target !== host ? e.target : null
  },true)
  document.addEventListener('pointercancel', () => { origin = null },true)
  document.addEventListener('pointerup', e => {
    if (!e.isTrusted || !origin || e.button !== 0) return
    const scope = origin
    origin = null
    selectedTimer = setTimeout(() => {
      if (!enabled || !chrome.runtime?.id) return
      const item = pick(scope)
      if (item) start(item)
    },40)
  },true)
  document.addEventListener('keydown',e => {
    if (!enabled) return
    if (e.key === 'Escape') close()
    if (!project && e.target.closest?.(blocked)) return
    if (e.isTrusted && e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT' && !e.repeat) {
      const item = pick() || pointedParagraph()
      if (item) { e.preventDefault();start(item) }
    }
  },true)
  chrome.runtime.onMessage.addListener(({action},sender,reply)=>{
    if (sender.id !== chrome.runtime.id) return
    if (action === 'ping') { reply(true); return }
    if (action === 'disable') {
      enabled = false
      close()
      releaseEngines()
      reply(true)
      return
    }
    enabled = true
    if (action === 'article') { whole();reply(true);return }
    if (action === 'selected') {
      const item = pick()
      if (item) start(item)
      reply(!!item)
      return
    }
    reply(true)
  })
  window.addEventListener('pagehide',()=>{ close(); releaseEngines() })
})()
