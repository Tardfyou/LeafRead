// One local engine per language pair. Retain only the most recent two.
const localEngines = new Map()
function releaseEngines() {
  for (const engine of localEngines.values()) engine.destroy()
  localEngines.clear()
}

async function getLocal(sourceLanguage, targetLanguage, signal, progress) {
  const key = sourceLanguage+'>'+targetLanguage
  if (localEngines.has(key)) return localEngines.get(key)
  if (!globalThis.Translator) throw Error('此页面无法调用本机翻译。可在扩展菜单中打开「粘贴文字翻译」。')
  const pair = {sourceLanguage,targetLanguage}
  const route = languageNames[sourceLanguage]+' → '+languageNames[targetLanguage]
  const availability = await Translator.availability(pair)
  signal.throwIfAborted()
  if (availability === 'unavailable') throw Error('当前 Chrome 无法在此页面使用「'+route+'」。请切换语言或使用粘贴翻译。')
  if (availability !== 'available') {
    if (!navigator.userActivation.isActive && availability !== 'downloading') {
      throw Error('首次使用「'+route+'」需下载本机语言包。点击「重试」开始。')
    }
    progress('正在准备语言包…')
  }
  // Chrome ties the creation signal to the lifetime of the engine.
  // Stop listening once created so later selections can reuse this pair.
  const pending = new AbortController()
  const stop = () => pending.abort()
  const timer = setTimeout(stop,180000)
  signal.addEventListener('abort',stop,{once:true})
  let engine
  try {
    const create = () => Translator.create({...pair, signal:pending.signal,
      monitor(m) {
        m.addEventListener('downloadprogress',e=>{
          if (!signal.aborted && availability !== 'available') progress('下载语言包 '+Math.round(100*e.loaded)+'%')
        })
      }
    })
    try { engine = await create() }
    catch (e) {
      // Chrome can report a cached pair as downloadable briefly during
      // startup. Only retry creation after it confirms the pair is local.
      if (e.name !== 'NotSupportedError') throw e
      for (const delay of [250,500,900]) {
        pending.signal.throwIfAborted()
        await new Promise(resolve=>setTimeout(resolve,delay))
        pending.signal.throwIfAborted()
        const ready=await Translator.availability(pair)
        pending.signal.throwIfAborted()
        if (ready==='unavailable') break
        if (ready!=='available') continue
        engine = await create()
        break
      }
      if (!engine) throw e
    }
  } catch (e) {
    signal.throwIfAborted()
    throw Error('「'+route+'」语言包未就绪。请检查网络后重试，或手动选择其他语言。')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort',stop)
  }
  if (signal.aborted) { engine.destroy(); signal.throwIfAborted() }
  if (localEngines.size >= 2) {
    const first = localEngines.keys().next().value
    localEngines.get(first).destroy()
    localEngines.delete(first)
  }
  localEngines.set(key,engine)
  return engine
}

// Closing the panel or making a new selection stops this model request.
function askLocalModel(request,signal) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const port=chrome.runtime.connect({name:'leafread-hymt'})
    const abort=()=>finish({error:'已取消。'})
    const timer=setTimeout(()=>finish({error:'本机模型响应超时。'}),95000)
    signal.addEventListener('abort',abort,{once:true})
    port.onDisconnect.addListener(()=>{
      void chrome.runtime.lastError
      finish({error:'本机精译连接中断。'})
    })
    function finish(value) {
      if (value.busy) return
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      port.disconnect()
      if (value.error) reject(Error(value.error))
      else resolve(value)
    }
    port.onMessage.addListener(finish)
    port.postMessage(request)
  })
}

function engineFor(from,to,technical,cloud,signal,progress,model) {
  const engine = {
    async translate(text) {
      signal.throwIfAborted()
      if (cloud) {
        const res = await chrome.runtime.sendMessage({action:'translate',text,from,to,technical})
        if (!res?.result) throw Error(res?.error || '未收到精译结果，请检查网络与密钥。')
        return res.result
      }
      const t = await getLocal(from,to,signal,progress)
      signal.throwIfAborted()
      try { return await t.translate(text,{signal}) }
      catch (e) {
        signal.throwIfAborted()
        const key = from+'>'+to
        if (localEngines.get(key) === t) localEngines.delete(key)
        t.destroy()
        throw Error('本机翻译暂时不可用。请重试或缩小选区。')
      }
    }
  }
  if (model && !cloud && from==='en' && to==='zh') {
    engine.localModel = async (text,topics)=>{
      signal.throwIfAborted()
      if (model.offline) return null
      try {
        const value=await askLocalModel({action:'translate',text,technical,topics},signal)
        signal.throwIfAborted()
        return value.result
      } catch {
        signal.throwIfAborted()
        model.offline=true
        return null
      }
    }
    engine.fallback=()=>{ model.fallbacks++ }
  }
  return engine
}

// Decide separately for each substantial paragraph on a multilingual page.
// Short headings can borrow the language of the preceding body text.
async function planTranslation(item, requested, target, cloud, signal) {
  const reviewed = await localReview(item.text,requested,target,cloud)
  signal.throwIfAborted()
  if (reviewed?.exact) {
    return {source:'en',target:'zh',mixed:false,blocks:reviewed.exact}
  }
  const automatic = requested === 'auto'
  const overall = automatic ? await identify(item.text,item) : {code:requested}
  signal.throwIfAborted()
  const groups = []
  const separate = automatic && !item.paper && item.text.includes('\n\n')
  if (!overall.code && !separate) {
    throw Error(overall.unsupported ? '这段文字的语言不在本机支持列表中。若识别有误，请手动选择原文语言。' : '无法确定原文语言，请手动选择。')
  }
  const paragraphs = separate ? item.text.split(/\n\s*\n/) : [item.text]
  let last = overall.code
  for (const [i,para] of paragraphs.entries()) {
    if (!para.trim()) continue
    const guess = separate ? await identify(para,{hint:item.hints?.[i] || last}) : overall
    signal.throwIfAborted()
    const source = guess.unsupported ? '' : guess.code || last
    if (source) last = source
    const previous = groups.at(-1)
    if (previous?.source === source) previous.text += '\n\n'+para
    else groups.push({source,text:para})
  }
  const mixed = groups.length > 1
  const source = groups.find(g=>g.source)?.source || overall.code
  if (!source || (cloud && groups.some(g=>!g.source))) {
    throw Error('部分原文的语言暂不支持，请手动指定语言，或只选择需要翻译的段落。')
  }
  if (source === target && !mixed && item.reverse) target = target === 'en' ? 'zh' : 'en'
  const blocks = []
  for (const group of groups) {
    const from = group.source
    if (!from) {
      blocks.push({from,original:group.text})
      continue
    }
    const technical = item.paper ||
      (from==='en' && target==='zh' && technicalEnglish(group.text.slice(0,500))) || (typeof lookupTerm !== 'undefined' && !!lookupTerm(group.text)) || /\b(?:vulnerabilit(?:y|ies)|attack(?:er)?s?|threat model|security|fail[- ](?:open|closed)|taint|access control|use-after-free|precision and recall)\b/i.test(group.text)
    const topics = !cloud && item.paper && from==='en' && target==='zh'
      ? item.topics || documentTopics(group.text) : undefined
    const pieces = reviewed?.lookup && from==='en' && target==='zh'
      ? group.text.split(/\n\s*\n/).flatMap(para=>alignReviewed(para,reviewed.lookup))
      : [{original:group.text}]
    for (const unit of pieces) {
      if (unit.corrected) { blocks.push(unit); continue }
      const whole = item.wholeSentences && !cloud && from==='en' && target==='zh'
      for (const block of parts(unit.original,cloud ? 3200 : 650,!cloud,from,target,technical,topics,whole)) {
        blocks.push({...block,from,technical})
      }
    }
  }
  return {source,target,mixed,uncertain:overall.uncertain,blocks}
}
