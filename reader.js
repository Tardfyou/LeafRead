(() => {
  const host = document.createElement('leaf-read')
  document.body.append(host)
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
    #track{height:2px;background:#eef4f0;flex-shrink:0}
    #bar{height:2px;background:#159569;width:0}
    #scroll{overflow:auto;overscroll-behavior:contain;max-height:min(60vh,665px);padding:0 21px;user-select:text}
    article{font-size:16px;line-height:1.85;overflow-wrap:anywhere;white-space:pre-wrap;padding:17px 0;color:#142724}
    article+article{border-top:1px solid #e5eeea}
    section{color:#546862;font:16px/1.5 Georgia,serif;margin:0 0 11px;border-left:2px solid #a5d2bf;padding-left:12px}
    #scroll:not(.compare) article:not(.check) section{display:none}
    .check aside{font-size:12px;color:#865425;background:#fff5dd;padding:4px 8px;border-radius:6px;margin-bottom:10px}
    footer{justify-content:space-between;border-top:1px solid #e6ecea;flex-wrap:wrap;padding:10px 12px}
    #status{display:flex;align-items:center;gap:6px;color:#55706a;padding:0 5px;font-size:12px}
    #status:before{content:"";width:6px;height:6px;border-radius:50%;background:#169066}
    #status[data-busy=true]:before{background:#c1821c}
    #message{padding:14px 19px;line-height:1.7;color:#704916;background:#fff8eb;max-height:22vh;overflow:auto}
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
    <div id="track"><div id="bar"></div></div>
    <div id="scroll" tabindex="0" aria-label="翻译结果"></div>
    <div id="message" role="alert" hidden></div>
    <div id="ask" hidden><span></span><nav><button id="cancel">取消</button><button id="confirm">发送并精译</button></nav></div>
    <footer><span id="status" role="status"></span><nav>
      <button id="retry" hidden>重试</button>
      <button id="compare" aria-pressed="false" title="显示或隐藏原文">${icon('M3 4h18v16H3zM12 4v16M6 9h3M6 12h3M15 9h3M15 12h3')}对照</button>
      <button id="copy" title="仅复制中文译文">${icon('M9 9h12v12H9zM5 15H3V3h12v2')}<span>复制</span></button>
      <button id="page" title="翻译当前 PDF 页">${icon('M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6')}本页</button>
      <button id="fine" title="确认后发送至 DeepSeek">${icon('M10 3q0 9-8 10 8 1 8 9 1-8 9-9-8-1-9-10M19 2v6M16 5h6')}AI 精译</button>
    </nav></footer>
  </div>`
  const $ = id => root.getElementById(id)
  const panel = $('panel'), scroll = $('scroll')
  let current, serial = 0, translator, creating, output = [], drag, origin, selectedTimer, manualPosition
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
    place(item.label.startsWith('PDF') ? left : innerWidth-panel.offsetWidth-20, 92)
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
    serial++
    manualPosition = null
    clearTimeout(selectedTimer)
    panel.hidden = true
    $('launch').hidden = false
    current = null
    output = []
    scroll.replaceChildren()
  }
  $('close').onclick = close
  $('compare').onclick = () => $('compare').setAttribute('aria-pressed',scroll.classList.toggle('compare'))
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
  async function getLocal() {
    if (translator) return translator
    if (!globalThis.Translator) throw Error('请在桌面版 Chrome 138 或更高版本中使用，或选择 AI 精译。')
    if (!creating) {
      const pair = {sourceLanguage:'en',targetLanguage:'zh'}
      creating = (async () => {
        const available = await Translator.availability(pair)
        if (available === 'unavailable') throw Error('Chrome 暂不支持本机英译中，请检查浏览器翻译设置。')
        if (available !== 'available') status('正在准备英中语言包…')
        translator = await Translator.create({...pair, monitor(m) {
          m.addEventListener('downloadprogress',e => {
            if (!translator && current && !$('fine').disabled) status('下载语言包 '+Math.round(100*e.loaded)+'%')
          })
        }})
        return translator
      })().finally(()=> creating = null)
    }
    return creating
  }

  async function read(item, cloud = false) {
    const id = ++serial
    output = []
    scroll.replaceChildren()
    scroll.scrollTop = 0
    $('bar').style.width = '0%'
    $('copy').disabled = true
    $('retry').hidden = $('ask').hidden = true
    $('fine').disabled = cloud || !item.text
    $('compare').disabled = !item.text
    message('')
    show(item)
    if (!item.text) {
      status('未找到文字')
      message('请在 Overleaf 内置 PDF 预览中等待页面渲染完成后再点「本页」，或直接划选左侧源码。图片和扫描页无法取词。')
      return
    }
    const name = cloud ? 'DeepSeek' : '本机'
    status(name+' · 准备中…')
    try {
      const blocks = parts(item.text, cloud ? 3200 : 650, !cloud)
      const engine = cloud ? {
        async translate(text) {
          if (id !== serial) throw Error('已取消')
          const res = await chrome.runtime.sendMessage({action:'translate',text})
          if (!res?.result) throw Error(res?.error || '精译失败，请检查网络和密钥。')
          return res.result
        }
      } : await getLocal()
      for (const block of blocks) {
        if (id !== serial) return
        status(name+' · '+(output.length+1)+' / '+blocks.length)
        const result = (await block.translate(engine)).trim()
        if (id !== serial) return
        if (!result) throw Error('未返回译文，请重试。')
        output.push(result)
        const row = document.createElement('article')
        const original = document.createElement('section')
        original.textContent = block.original
        const flags = review(block.original,result)
        if (flags.length) {
          const note = document.createElement('aside')
          note.textContent = '请对照原文核实' + flags.join('和')
          row.className = 'check'
          row.append(note)
        }
        row.append(original,result)
        scroll.append(row)
        $('bar').style.width = output.length/blocks.length*100+'%'
      }
      status(name+' · 已完成')
      $('copy').disabled = false
    } catch (e) {
      if (id !== serial) return
      status(name+' · 已暂停')
      $('retry').textContent = cloud ? '本机重译' : '重试'
      $('retry').hidden = false
      if (!cloud) translator = null
      message(e instanceof DOMException ? '本机翻译未就绪。首次使用需要联网下载语言包，请点击重试。若多页同时翻译，可先关闭其他翻译页。' : e.message)
    } finally {
      if (id === serial) $('fine').disabled = false
    }
  }
  $('retry').onclick = () => read(current)
  $('launch').onclick = $('page').onclick = () => read(pageText() || {text:'',label:'PDF 本页'})
  $('fine').onclick = async e => {
    if (!e.isTrusted) return
    const id = serial
    try {
      const configured = await chrome.runtime.sendMessage({action:'configure'})
      if (!configured || id !== serial) return
      root.querySelector('#ask span').textContent = '将当前'+current.label+'的 '+current.text.length.toLocaleString()+' 个字符分段发送至 DeepSeek，按 API 用量计费。请确认内容允许外发。'
      $('ask').hidden = false
    } catch { message('请刷新 Overleaf 标签页后重试。') }
  }
  $('cancel').onclick = () => $('ask').hidden = true
  $('confirm').onclick = e => {
    if (e.isTrusted && !$('ask').hidden && current) read(current,true)
  }
  document.addEventListener('pointerdown', e => {
    clearTimeout(selectedTimer)
    origin = e.isTrusted && e.button === 0 && e.target !== host ? e.target : null
  },true)
  document.addEventListener('pointerup', e => {
    if (!e.isTrusted || !origin || e.button !== 0) return
    const start = origin
    origin = null
    selectedTimer = setTimeout(() => {
      const item = selection(start)
      if (item?.text) read(item)
    },40)
  },true)
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape') close()
    if (e.isTrusted && e.altKey && e.code === 'KeyT' && !e.repeat) {
      const node = getSelection()?.anchorNode
      const scope = document.activeElement?.closest('.cm-content') || (node?.nodeType === 1 ? node : node?.parentElement)
      const item = scope && selection(scope)
      if (item?.text) { e.preventDefault();read(item) }
    }
  },true)
})()
