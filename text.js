// PDF.js exposes positioned spans and <br> elements, not paragraphs.
function cleanPDF(text) {
  return text.normalize('NFC')
    .replace(/[ﬀﬁﬂﬃﬄ]/g, s => s.normalize('NFKC'))
    .replace(/\u00ad\s*/g, '')
    .replace(/([a-zA-Z]+)[‐-][ \t]*\r?\n[ \t]*(?=[a-z])/g, (_, word) =>
      /^(?:non|pre|post|multi|sub|use|after|out|cross|self|well|high|low|semi|end|open|fine|real|state|in|of|to|the|two|zero|human|large|long|short|fail|co|side|site|server|client|time)$/i.test(word) ? word + '-' : word)
    .replace(/[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*/g, s => (s.split('\n').length > 2 ? '\n\n' : ' '))
    // PDF.js may insert a space after a grouping comma. Restrict repairs to
    // count phrases, not reference lists, coordinate pairs or bare sequences.
    .replace(/\[[^\]\n]*\]|\([^()\n]*\)|(?<![\d.,])\d{1,3}(?:,\s?\d{3})+(?= (?:[a-z]+[- ]){0,3}(?:repositor(?:y|ies)|samples?|projects?|programs?|documents?|lines?|files?|examples?|requests?|cases?|tokens?|users?|entries|records?|instances?|functions?|packages?|systems?|applications?|observations?|trials?|participants?|experiments?|datasets?|models?|tasks?|commits?|vulnerabilities|defects?|agents?|runs?|pages?|queries|pairs?|reports?|rows?|tests?|events?|items?|words?|messages?|images?|points?)\b)/gi,
      value => /^\d/.test(value) ? value.replace(/,\s+/g,',') : value)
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
  let previous
  let index = -1
  for (const el of layer.querySelectorAll('span, br')) {
    if (el.tagName === 'BR') { index++; continue }
    if (previous?.index === index || el.childElementCount || !el.textContent.trim()) continue
    const {top, height, left} = el.getBoundingClientRect()
    if (!height) continue
    if (previous && index >= 0) {
      const distance = (top - previous.top) / previous.height
      const newColumn = distance < -2 && left > previous.left + 4*height
      const heading = Math.abs(height / previous.height - 1) > 0.13 && distance > 1
      if (distance > 1.70 || newColumn || heading) breaks[index].before('\n')
    }
    previous = {top,height,left,index}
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
const protectedText = /`[^`\n]+`|\\begin\{(align\*?|equation\*?|displaymath|gather\*?)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?:\\.|[^$\\])+\$|\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|begin|end|texttt|input|includegraphics)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})+|\\(?:[a-zA-Z]+\*?|.)|https?:\/\/[^\s}]+|\[\d+(?:\s*[,–-]\s*\d+)*\]/g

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

const terms = {
  'taint tracker':'污点跟踪器', 'taint trackers':'污点跟踪器', 'taint tracking':'污点跟踪',
  'taint path':'污点传播路径', 'fuzzers':'模糊测试工具', 'fuzzer':'模糊测试工具',
  'dangerous sink':'危险汇点', 'agent harnesses':'智能体运行框架', 'agent harness':'智能体运行框架',
  'coding harnesses':'编程智能体运行框架', 'approval requirement':'审批要求',
  'fail-open error handlers':'失败时放行的错误处理程序', 'fail-closed error handlers':'失败时拒绝的错误处理程序',
  'use-after-free': '释放后使用', 'double free': '重复释放', 'buffer overflow': '缓冲区溢出',
  'out-of-bounds read': '越界读取', 'out-of-bounds write': '越界写入',
  'privilege escalation': '权限提升', 'remote code execution': '远程代码执行',
  'adversarial example': '对抗样本', 'adversarial examples': '对抗样本',
  'taint source': '污点源', 'taint sink': '污点汇', 'taint sinks': '污点汇',
  'sensitive sinks': '敏感汇点', 'untrusted input': '不可信输入',
  'indirect prompt injection': '间接提示注入', 'human-in-the-loop': '人在回路',
  'data flow': '数据流', 'control plane': '控制平面', 'data plane': '数据平面',
  'proof of concept': '概念验证', 'proof-of-concept': '概念验证',
  'zero-day vulnerability': '零日漏洞', 'arbitrary code execution': '任意代码执行',
  'path traversal': '路径遍历', 'code injection': '代码注入', 'command injection': '命令注入',
  'privilege boundary': '权限边界', 'threat actor': '威胁行为者',
  'human-in-the-loop approval': '人工审批', 'human-in-the-loop (hitl) approval': '人工审批（HITL）',
  'authorization check': '授权检查', 'authorization checks': '授权检查',
  'denial of service': '拒绝服务', 'denial-of-service': '拒绝服务',
  'attack surface': '攻击面', 'threat model': '威胁模型', 'taint analysis': '污点分析',
  'precision and recall': '精确率和召回率', 'true positives': '真阳性', 'true negatives': '真阴性',
  'false positives': '误报', 'false negatives': '漏报', 'false positive rate': '误报率',
  'false negative rate': '漏报率', 'prompt injection': '提示注入', 'control flow': '控制流',
  'fail-open': '失败时放行', 'fail-closed': '失败时拒绝',
  'fails open': '失败时放行', 'fails closed': '失败时拒绝',
  'cross-site scripting': '跨站脚本', 'cross-site request forgery': '跨站请求伪造',
  'race condition': '竞态条件', 'side-channel attack': '侧信道攻击',
  'side-channel attacks': '侧信道攻击', 'access control': '访问控制'
}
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
const fixed = Object.keys(terms).filter(t=>!Object.hasOwn(natural,t)).sort((a,b)=>b.length-a.length)
const termPattern = new RegExp('\\b(?:' + fixed.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')\\b','gi')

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
  return result
}

function parts(text, limit = 650, local = true, source = 'en', target = 'zh', technical = true) {
  const useTerms = local && technical && source === 'en' && target === 'zh'
  const saved = []
  function mask(s) {
    saved.push(s)
    return '[' + (10000 + saved.length) + ']'
  }
  let masked = text.replace(protectedText, mask)
  if (useTerms) masked = masked.replace(termPattern, (term, pos, str) =>
    /^(?:fail|fails|failed) (?:open|closed)$/i.test(term) && /^ (?:when|if|on|during|upon)\b/i.test(str.slice(pos+term.length)) ? term : mask(term))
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
      const value = saved[i-10001] ?? m
      return translated && useTerms ? terms[value.toLowerCase()] ?? value : value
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
      const heading = useTerms && academicHeading(restore(input,false))
      if (heading) return heading
      if (!/\p{L}/u.test(input)) return tidy(restore(input))
      const raw = await engine.translate(useTerms ? localInput(input) : input)
      const result = useTerms ? refine(input,raw) : raw
      const ids = s => [...s.matchAll(marker)].map(m=>m[1]).sort().join(',')
      if (ids(input) === ids(result)) return tidy(restore(result))
      if (!local) throw Error('精译中的公式或引用标记不完整，请缩小选区，或使用本机翻译。')
      // If the model damages a marker, translate only the surrounding prose.
      let out = '', pos = 0
      for (const match of input.matchAll(marker)) {
        const prose = input.slice(pos,match.index)
        out += (/\p{L}/u.test(prose) ? await engine.translate(prose) : prose) + restore(match[0])
        pos = match.index + match[0].length
      }
      const tail = input.slice(pos)
      return tidy(out + (/\p{L}/u.test(tail) ? await engine.translate(tail) : tail))
    }
  }))
}

// Conservative signals for manual review, never rewrite numbers or polarity.
function review(source, result, from = 'en', to = 'zh') {
  const flags = []
  const values = s => s.normalize('NFKC').replace(/(?<=\d),(?=\d{3}\b)/g,'')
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
