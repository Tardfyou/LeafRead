// PDF.js exposes positioned spans and <br> elements, not paragraphs.
function cleanPDF(text) {
  const source = text.normalize('NFC')
  return source
    .replace(/[ﬀﬁﬂﬃﬄ]/g, s => s.normalize('NFKC'))
    .replace(/\u00ad\s*/g, '')
    .replace(/([a-zA-Z]+)[‐-][ \t]*\r?\n[ \t]*(?=([a-zA-Z]+))/g, (_, word, next) => {
      const joined = word+next
      if (/^(?:commit|commits|control|controls|controller|controllers)$/i.test(joined)) return word
      if (source.includes(joined) || /^(?:previous|present|prevent|information|instead|internal|theory|software|understand|communication|partition|subject|subset|submit|subsystem|subagent|inference)/i.test(joined)) return word
      const compound = word+'-'+next
      if (source.includes(compound) || /^[A-Z]+$/.test(next) || variants.has(compound.toLowerCase())) return word+'-'
      return /^(?:non|pre|post|multi|sub|use|after|out|cross|self|well|high|low|semi|end|open|fine|real|state|in|of|to|the|two|zero|human|large|long|short|fail|co|side|site|server|client|time|commit|control|data|compiler|compilation|approval|fixed|single|one|four|shell|agent|user|framework|language|case|alert|check|per|whole|read|within)$/i.test(word) ? word+'-' : word
    })
    .replace(/[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*/g, s => (s.split('\n').length > 2 ? '\n\n' : ' '))
    // PDF.js may insert a space after a grouping comma. Restrict repairs to
    // count phrases, not reference lists, coordinate pairs or bare sequences.
    .replace(/\[[^\]\n]*\]|\([^()\n]*\)|(?<![\d.,])\d{1,3}(?:,[ \t]?\d{3})+(?= (?:[a-z]+[- ]){0,3}(?:repositor(?:y|ies)|samples?|projects?|programs?|documents?|lines?|files?|examples?|requests?|cases?|tokens?|users?|entries|records?|instances?|functions?|packages?|systems?|applications?|observations?|trials?|participants?|experiments?|datasets?|models?|tasks?|commits?|vulnerabilities|defects?|agents?|runs?|pages?|queries|pairs?|reports?|rows?|tests?|events?|items?|words?|messages?|images?|points?)\b)/gi,
      value => /^\d/.test(value) ? value.replace(/,[ \t]+/g,',') : value)
    .replace(/(\d),[ \t]+(\d{3})(?=[ \t]*(?:[⋆★]|-[a-z]))/gi,'$1,$2')
    .replace(/(\d) -(?=[a-z])/g,'$1-')
    .replace(/(\d),[ \t]+(\d{3})(?=[ \t]+(?:draw|runs?|parseable|characters?|disjoint|alerts?|candidates?|benchmarks?)\b)/gi,'$1,$2')
    .replace(/[ \t]+/g, ' ').trim()
}

// Preserve PDF.js reading order. A gap or heading-size change between
// consecutive baselines is a paragraph break, even within the same column.
function layerText(layer, focus) {
  const clone = layer.cloneNode(true)
  const breaks = clone.querySelectorAll('br')
  if (focus) {
    const index = [...layer.querySelectorAll('span')].indexOf(focus)
    if (index < 0) return ''
    clone.querySelectorAll('span')[index].before('\uE100')
  }
  let previous, lastWord = ""
  let index = -1
  for (const el of layer.querySelectorAll('span, br')) {
    if (el.tagName === 'BR') { index++; continue }
    if (el.childElementCount || !el.textContent.trim()) continue
    if (previous?.index === index) { lastWord = el.textContent; continue }
    const {top, height, left} = el.getBoundingClientRect()
    if (!height) continue
    if (previous && index >= 0) {
      const distance = (top - previous.top) / previous.height
      const newColumn = distance < -2 && left > previous.left + 4*height
      const heading = Math.abs(height / previous.height - 1) > 0.13 && distance > 1
      const indent = (left-previous.left)/height
      const sentenceEnd = /[.!?][”’"')\]]?\s*$/.test(lastWord)
      const paragraph = sentenceEnd && distance >= 0.95 && indent > 0.6 && indent < 1.6
      if (distance > 1.70 || (newColumn && sentenceEnd) || heading || paragraph) breaks[index].before('\n')
    }
    previous = {top,height,left,index}
    lastWord = el.textContent
  }
  clone.querySelectorAll('.endOfContent, .endOfContentElement, [role=img]').forEach(n => n.remove())
  breaks.forEach(node => node.replaceWith('\n'))
  const text = cleanPDF(clone.textContent)
  if (!focus) return text
  const paragraph = text.split(/\n\n/).find(part=>part.includes('\uE100'))
  return paragraph?.replace('\uE100','') || ''
}

function pageText() {
  let best = 0, page
  for (const node of document.querySelectorAll('.pdfViewer .page, .pdfjs-viewer .page')) {
    const r = node.getBoundingClientRect()
    const clip = node.closest('.pdfjs-viewer-inner')?.getBoundingClientRect()
    const area = Math.max(0, Math.min(r.bottom, innerHeight, clip?.bottom ?? Infinity) -
      Math.max(0, r.top, clip?.top ?? 0)) * Math.max(0, Math.min(r.right, innerWidth) - Math.max(0, r.left))
    if (area > best) { best = area; page = node }
  }
  const layer = page?.querySelector('.textLayer')
  if (!layer) return null
  return { text: layerText(layer), label: 'PDF · 第 ' + (page.dataset.pageNumber || '?') + ' 页' }
}

function selection(scope) {
  const sel = getSelection()
  const editor = scope.closest('.cm-content')
  if (editor) {
    let text
    const receive = e => { text = e.detail }
    editor.addEventListener('leafread:result', receive)
    editor.dispatchEvent(new Event('leafread:selection', {bubbles:true}))
    editor.removeEventListener('leafread:result', receive)
    if (typeof text === 'string') return { text:text.trim(), label:'LaTeX 选区' }
  }
  if (!sel?.rangeCount || sel.isCollapsed) return null
  const isPDF = !!scope.closest('.textLayer, .pdfViewer, .pdfjs-viewer')
  if (!isPDF && !editor && !scope.closest('.cm-editor, .ace_editor')) return null
  const parent = node => node.nodeType === 1 ? node : node.parentElement
  const inside = isPDF ? '.pdfViewer, .pdfjs-viewer, .textLayer' : '.cm-editor, .ace_editor'
  if (![sel.anchorNode,sel.focusNode].every(n => parent(n)?.closest(inside))) return null
  return {text:isPDF ? cleanPDF(sel.toString()) : sel.toString().trim(), label:isPDF ? 'PDF 选区' : 'LaTeX 选区'}
}

// Keep math, command arguments that identify references, URLs and citations intact.
const protectedText = /`[^`\n]+`|\\begin\{(align\*?|equation\*?|displaymath|gather\*?)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?![\s$])(?:\\.|[^$\\\n])+?(?<![\s\\])\$(?!\d)|\$\s+(?!\d+\s+[a-z]{2,})(?:\\.|[^$\\\n]){1,500}?\s+\$(?!\d)|\$\s?\d[\d,]*(?:\.\d+)?(?:[KMB]\b)?|\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|begin|end|texttt|input|includegraphics)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})+|\\(?:[a-zA-Z]+\*?|.)|https?:\/\/[^\s}]+|\[\d+(?:\s*[,–-]\s*\d+)*\]/g

const headings = {
  abstract:'摘要', introduction:'引言', background:'背景', motivation:'研究动机',
  'related work':'相关工作','threat model':'威胁模型', methodology:'研究方法',
  method:'方法',methods:'方法', design:'设计', implementation:'实现', evaluation:'评估',
  experiments:'实验',results:'结果',discussion:'讨论', limitations:'局限性',
  conclusion:'结论', conclusions:'结论',references:'参考文献', appendix:'附录',
  'ethical considerations':'伦理考量', acknowledgments:'致谢', acknowledgements:'致谢'
}
function academicHeading(text) {
  const match = text.match(/^((?:(?:[A-Z]|[0-9]+)(?:\.\d+)*\.?\s+)?)([A-Za-z ]+)$/)
  const name = match?.[2]?.toLowerCase()
  return Object.hasOwn(headings,name) ? match[1]+headings[name] : ''
}

const terms = typeof module !== 'undefined' ? require('./lexicon.js') : securityLexicon
// Let Chrome see the grammar of terms it already handles well. Apply narrow
// vocabulary corrections only if the corresponding English term occurs.
const natural = {
  'untrusted input': ['不受信任的输入','不可信输入'],
  'privilege escalation': ['特权升级','权限提升'],
  'sensitive sinks': ['敏感接收器','敏感汇点'],
  'taint analysis': ['污染分析','污点分析'],
  'access control': ['存取控制','访问控制'],
  'false positive rate': ['假阳性率','误报率'],
  'false negative rate': ['假阴性率','漏报率'],
  'data flow': ['资料流','数据流'],
  'precision and recall': ['精度和召回率','精确率和召回率'],
  'side-channel attacks': ['旁通道攻击','侧信道攻击']
}
// Only inflect count nouns. In particular, do not match partial identifiers.
const variants = new Map(Object.entries(terms))
for (const [en,zh] of Object.entries(terms)) {
  if (!/(?:^| )(?:agent|system|tool|framework|server|model|channel|graph|solver|lattice|subset|set|tokenizer|request|configuration|function|check|method|parser|analyzer|vulnerability|policy|library|entry|property|repository|path|edge|flow|hook|token|component|call|branch|store|sink|tracker|constraint|callback|endpoint|case|manifest|runtime|guard|operation|point|metric|context|key|command|identifier|field|detector|interval|sample|dataset|event|alert|boundary|advisory|slice|requirement|attack|record|result|test|loop|flag|rule|file|rate|handler|invocation|primitive|harness|matcher|chain|route|permission|snapshot|resource|state|layer|runner|algorithm|condition|obligation|counterexample|pathway|arm|module|codebase|project|mode|processor|class|invariant|trace|application|dispatcher|execution|capability|dominator|principle|language|user|approach|example|register|declaration|consumer|verdict|error)$/.test(en)) continue
  const plural = en.endsWith('y') && !en.endsWith('ey') ? en.slice(0,-1)+'ies' :
    en+(/(?:ss|ch|sh|x)$/.test(en)?'es':'s')
  if (!variants.has(plural)) variants.set(plural,zh)
}
const fixed = [...variants.keys()].sort((a,b)=>b.length-a.length)
const termPattern = new RegExp('\\b(?:' + fixed.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')(?![\\w])','gi')
const identifiers = /\b(?:TypeScript|JavaScript|Python|Rust|Golang|Zig|Java|Kotlin|PHP|CodeQL|Semgrep|GitHub|GitLab|Docker|Linux|Unix|Windows|macOS|Node\.js|WebSocket|AutoGPT|PyPI|Claude Code|Codex|ChatGPT|LangChain|LangGraph|OpenAI|PowerShell|React|Bash|YAML|TOML|SQL|NoSQL|Redis|SQLite|PostgreSQL|TensorFlow|PyTorch|[A-Z]{2,}(?:-[A-Z0-9]+)*s?|[A-Za-z_]\w*_\w+|[A-Za-z_]\w*\(\))\b(?:\(\))?/g

// Programming language names and identifiers retain their spelling. "Go"
// is ambiguous, so protect it only in code or programming-language context.
function technicalInput(text, mask) {
  const goLanguage = /\b(?:Rust|Python|Zig|Golang|programming languages?|Go (?:program|code|module|package))\b/i.test(text)
  const input = text.replace(termPattern, (term,pos,str)=>{
    const key = term.toLowerCase()
    if (Object.hasOwn(natural,key)) return term
    if (/(?:policy|policies|rules|requirements|constraints)$/.test(key) && /^ without enforcing them on /.test(str.slice(pos+term.length))) return term
    if (/^fails? (?:open|closed)$/.test(key) && /^ (?:when|if|on|during|upon)\b/i.test(str.slice(pos+term.length))) return term
    return mask(term,variants.get(key))
  })
  const names = input.replace(identifiers, id=>mask(id,id))
  return goLanguage ? names.replace(/\bGo\b/g, word=>mask(word,word)) : names
}

function localInput(s) {
  // Disambiguate a scoped negative only for affirmative declarations.
  // A negative or modal main clause must not be inverted.
  s = s.replace(/(^|[.!?]\s+)((?:(?:Some|Many|Most|Several|The) )?(?:[A-Za-z]+s|They|We) (?:often |sometimes |typically |frequently )?(?:declare|define|specify) (?:[\w-]+ ){0,3}(rules|policies|constraints|requirements)) without enforcing them on (every|all) /g,
    (_,start,claim,noun,quantifier) => start+claim+', but these '+noun+' are not enforced on '+quantifier+' ')
    .replace(/\bon every path to (?=(?:a|an|the) \w+)/gi,'on all paths leading to ')
  // Give the engine an unambiguous verb while retaining the condition.
  return s.replace(/\b(fail|fails|failed) (open|closed)(?= (?:when|if|on|during|upon)\b)/gi, (_,verb,mode)=>{
    const allow = mode.toLowerCase() === 'open'
    if (verb.toLowerCase() === 'failed') return allow ? 'allowed access by default' : 'denied access by default'
    if (verb.toLowerCase() === 'fails') return allow ? 'allows access by default' : 'denies access by default'
    return allow ? 'allow access by default' : 'deny access by default'
  })
}
function refine(source, result) {
  for (const [en,[from,to]] of Object.entries(natural)) {
    if (source.toLowerCase().includes(en)) result = result.replaceAll(from,to)
  }
  if (/\bAI agents?\b/i.test(source)) result = result.replace(/AI ?代理/g,'AI 智能体').replace(/人工智能代理/g,'人工智能体')
  if (/\bLLMs\b/.test(source)) result = result.replace(/\bLLMS\b/g,'LLMs')
  if (/\bapproval rules?\b/i.test(source)) result = result.replaceAll('批准规则','审批规则')
  if (/\bon every path\b/i.test(source)) result = result.replaceAll('每条道路','每条路径')
  if (/\banaly[sz]er\b/i.test(source)) result = result.replaceAll('分析仪','分析器')
  if (/\bdetector\b/i.test(source)) result = result.replaceAll('探测器','检测器')
  if (/\b(?:access|security|authorization|fallback) polic(?:y|ies)\b/i.test(source)) result = result.replaceAll('政策','策略')
  if (/\bstores?\b/i.test(source) && /\b(?:states?|tokens?|records?|approvals?|async|turn|agents?|M|data|keys?|bindings?|channels?|replay|calls?|pending|SDKs?|pending_M)\b/i.test(source)) result = result.replace(/商店|店铺/g,'存储')
  if (/\bharness(?:es)?\b/i.test(source) && /\b(?:AI|LLM|security|agent|SDK|code|coding|CLI|audit|tool|test|open-source|frameworks?|compromised|mainstream|check|permission|D[1-4]|disclosure|guard|RQ[1-9])\b/i.test(source)) result = result.replace(/线束|马具/g,'运行框架')
  if (/\bseams?\b/i.test(source) && /\b(?:control|approval|security|failures?|D[1-9]|defects?|partitioning|breakdown|ablation|RQ[1-9])\b/i.test(source)) result = result.replace(/接缝/g,'失效环节')
  if (/\b(?:study|expe\w+|models?|baselines?|evaluation|control-plane|agents?|LLMs?|benchmark|configurations?|verifiers?)\b/i.test(source) && /\barms?\b/i.test(source)) {
    result = result.replace(/手臂|武器|实验臂/g,'实验组')
  }
  if (/\brepositor(?:y|ies)\b/i.test(source)) result = result.replaceAll('存储库','仓库')
  if (/\bsinks?\b/i.test(source)) result = result.replace(/水槽|接收器|下沉点/g,'汇点')
  if (/\bverdicts?\b/i.test(source)) result = result.replace(/判决/g,'裁决')
  if (/\bdut(?:y|ies)\b/i.test(source)) result = result.replace(/占空比|值班/g,'义务')
  if (/\blattice\b/i.test(source)) result = result.replace(/格子|晶格/g,'格')
  if (/\b(?:fixpoints?|fixed[- ]points?)\b/i.test(source)) result = result.replace(/固定点|定点/g,'不动点')
  if (/\breplay(?:s|ed|ing)?\b/i.test(source)) result = result.replaceAll('重播','重放')
  if (/\brecall (?:that|from)\b/i.test(source)) result = result.replace(/从(方程式|式)回忆/g,'回顾式')
  if (/\brecall\b/i.test(source) && !/\brecall (?:that|from)\b/i.test(source) && /\b(?:precision|rate|percent|classifier|FPR|F1|detection|benchmark|held-out|LOFO|held out|holding out|descriptor|metric|RQ\d)\b|%/i.test(source)) {
    result = result.replace(/回忆|召回(?!率)/g,'召回率')
  }
  if (/\bprecision\b/i.test(source) && /\b(?:alerts?|recall|defects?|errors?|benchmark|metrics?|F1|FPR|classification)\b/i.test(source)) {
    result = result.replaceAll('精度','精确率')
  }
  if (/\bchecks?\b/i.test(source) && /\b(?:paths?|approvals?|code|guard|taint|polic\w+)\b/i.test(source)) result = result.replaceAll('支票','检查')
  if (/\b(?:paths?|guard|approval|signature)\b/i.test(source) && /\btwins?\b/i.test(source)) result = result.replace(/双胞胎|孪生兄弟/g,'等价入口')
  if (/\bdenials?\b/i.test(source) && /\b(?:approv\w+|allow|guards?|permission)\b/i.test(source)) result = result.replaceAll('否认','拒绝')
  return result
}

function parts(text, limit = 650, local = true, source = 'en', target = 'zh', technical = true) {
  const useTerms = local && technical && source === 'en' && target === 'zh'
  const saved = []
  function mask(s,translation) {
    saved.push([s, translation])
    return '[' + (10000 + saved.length) + ']'
  }
  let masked = text.replace(protectedText, s=>mask(s,s))
  if (useTerms) masked = technicalInput(masked,mask)
  const sentences = new Intl.Segmenter(source, {granularity:'sentence'})
  const blocks = []
  let chunk = ''
  function flush() {
    if (chunk.trim()) blocks.push(chunk.trim())
    chunk = ''
  }
  for (const paragraph of masked.split(/\n\s*\n/)) {
    for (let {segment} of sentences.segment(paragraph.replace(/\s+/g, ' '))) {
      if (chunk.length + segment.length > limit) flush()
      while (segment.length > limit) {
        let n = segment.lastIndexOf(' ', limit)
        if (n < limit / 2) {
          n = limit
          const open = segment.lastIndexOf('[', n)
          if (open > 0 && /^\[\d{5,}\]/.test(segment.slice(open)) && segment.indexOf(']',open) >= n) n = open
          if (/[\uDC00-\uDFFF]/.test(segment[n])) n--
        }
        chunk = segment.slice(0,n)
        flush()
        segment = segment.slice(n).trimStart()
      }
      chunk += segment
    }
    flush()
  }
  const marker = /[\[【［]\s*(\d{5,})\s*[\]】］]/g
  function restore(s, translated = true) {
    return s.replace(marker, (m,i) => {
      return saved[i-10001]?.[translated ? 1 : 0] ?? m
    })
  }
  function tidy(s) {
    if (!target.startsWith('zh')) return s
    const compact = text => text.replace(/(?<=[\p{Script=Han}。！？；，]) +(?=\p{Script=Han})/gu,'')
    let pos = 0, clean = ''
    for (const match of s.matchAll(protectedText)) {
      clean += compact(s.slice(pos,match.index)) + match[0]
      pos = match.index + match[0].length
    }
    return clean + compact(s.slice(pos))
  }
  return blocks.map(input => ({
    input, original:restore(input, false),
    async translate(engine) {
      const original = restore(input,false)
      const heading = useTerms && (academicHeading(original) || variants.get(original.toLowerCase()))
      if (heading) return heading
      if (!/\p{L}/u.test(input)) return tidy(restore(input))
      const result = await engine.translate(useTerms ? localInput(input) : input)
      const finish = s => tidy(useTerms ? refine(original,s) : s)
      const ids = s => [...s.matchAll(marker)].map(m=>m[1]).sort().join(',')
      if (ids(input) === ids(result)) return finish(restore(result))
      if (!local) throw Error('精译中的公式或引用标记不完整，请缩小选区，或使用本机翻译。')
      // If the model damages a marker, translate only the surrounding prose.
      let out = '', pos = 0
      for (const match of input.matchAll(marker)) {
        const prose = input.slice(pos,match.index)
        out += (/\p{L}/u.test(prose) ? await engine.translate(prose) : prose) + restore(match[0])
        pos = match.index + match[0].length
      }
      const tail = input.slice(pos)
      return finish(out + (/\p{L}/u.test(tail) ? await engine.translate(tail) : tail))
    }
  }))
}

// Conservative signals for manual review, never rewrite numbers or polarity.
function review(source, result, from = 'en', to = 'zh') {
  const flags = []
  const values = s => s.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?!\d))/g,'')
    .replace(/\s+%/g,'%').match(/[-−]?\d+(?:[.,]\d+)?%?/g)?.map(s=>s.replace(',','.').replace('−','-')) || []
  const before = values(source), after = values(result)
  // A written numeral such as “three” can legitimately become 3.
  // Only allow this to account for extra digits, never for dropped digits.
  const missing = before.some(n=>{
    const index = after.indexOf(n)
    if (index < 0) return true
    after.splice(index,1)
    return false
  })
  const spelled = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve']
  const words = from === 'en' ? source.toLowerCase().match(/[a-z]+/g) || [] : []
  const extra = after.some(n=>{
    const index = words.indexOf(spelled[n])
    if (index < 0) return true
    words.splice(index,1)
    return false
  })
  if (missing || extra) flags.push('数字或百分比')
  if (from !== 'en' || !to.startsWith('zh')) return flags
  if (/\b(?:no|never|not|cannot|neither|without|unless)\b|n['’]t\b/i.test(source)
      && !/[不无没未非否难免除缺禁拒]/.test(result)) flags.push('否定条件')
  if (/\boutside\b/i.test(source) && /不在[^。；]*之外/.test(result)) flags.push('适用范围')
  return flags
}

if (typeof module !== 'undefined') module.exports = {parts, cleanPDF, review, terms}
