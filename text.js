// PDF.js exposes positioned spans and <br> elements, not paragraphs.
function cleanPDF(text) {
  const source = text.normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFC]/g,' ')
  return source
    // Bracketed capitalization at the beginning of an academic quotation.
    // Keep numbered citations and programming-language subscripts intact.
    .replace(/(^|[“"「]\s*)\[([A-Za-z])\](?=[a-z]{1,}\b)/g,'$1$2')
    .replace(/\b([A-Z]) ([A-Z]{4,})\b/g, (m,a,b) =>
      Object.hasOwn(headings,(a+b).toLowerCase()) ? a+b : m)
    .replace(/[ﬀﬁﬂﬃﬄ]/g, s => s.normalize('NFKC'))
    .replace(/\u00ad\s*/g, '')
    .replace(/([a-zA-Z]+)[‐-][ \t]*\r?\n[ \t]*(?=([a-zA-Z]+))/g, (_, word, next) => {
      const joined = word+next
      if (/^(?:commit|commits|control|controls|controller|controllers)$/i.test(joined)) return word
      if (source.includes(joined) || /^(?:previous|present|prevent|information|instead|internal|theory|software|understand|communication|partition|subject|subset|submit|subsystem|subagent|inference|increase|individual|includ|intend|internet|introduc|interact|perform|permission|percent|personal|input|initial|investigat|independ|integr|collect|correct|connect|combin|consider|correlat|predict|prepare|preserv|process|implement|interpre|interfac|origin|failur|together|often|users|require)/i.test(joined)) return word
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
  let previous, lastWord = ''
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
const protectedText = /`[^`\n]+`|\\begin\{(align\*?|equation\*?|displaymath|gather\*?)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?![\s$])(?:\\.|[^$\\\n])+?(?<![\s\\])\$(?!\d)|\$\s+(?!\d+\s+[a-z]{2,})(?:\\.|[^$\\\n]){1,500}?\s+\$(?!\d)|\$\s?\d[\d,]*(?:\.\d+)?(?:[KMB]\b)?|\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|begin|end|texttt|input|includegraphics)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})+|\\(?:[a-zA-Z]+\*?|.)|https?:\/\/[^\s}]+|\[\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]/g

const headings = {
  abstract:'摘要', introduction:'引言', background:'背景', motivation:'研究动机',
  'related work':'相关工作','threat model':'威胁模型', methodology:'研究方法',
  method:'方法',methods:'方法', design:'设计', implementation:'实现', evaluation:'评估',
  experiments:'实验',results:'结果',discussion:'讨论', limitations:'局限性',
  conclusion:'结论', conclusions:'结论',references:'参考文献', appendix:'附录',
  'ethical considerations':'伦理考量', acknowledgments:'致谢', acknowledgements:'致谢'
}
function academicHeading(text) {
  const match = text.match(/^((?:(?:[IVX]+|[A-Z]|[0-9]+)(?:\.\d+)*\.?\s+)?)([A-Za-z ]+)$/)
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
const countNouns = new Set([
  'address','advisory','agent','alert','algorithm','analyzer','application','approach','arm',
  'attack','boundary','branch','browser','call','callback','capability','case','chain',
  'channel','check','class','classifier','client','codebase','command','component','condition',
  'configuration','constraint','consumer','context','controller','counterexample','dataset','declaration','dependency',
  'detector','device','dispatcher','dominator','edge','endpoint','entry','error','event',
  'example','execution','family','feature','field','file','flag','flow','framework',
  'function','graph','group','guard','handler','harness','hook','identifier','interface',
  'interval','interview','invariant','invocation','key','language','lattice','layer','library',
  'loop','manifest','matcher','method','metric','mode','model','module','network',
  'notification','obligation','operation','package','parser','participant','password','path','pathway',
  'pattern','permission','point','policy','primitive','principle','processor','project','property',
  'query','question','rate','record','register','repository','request','requirement','resolver',
  'resource','result','route','rule','runner','runtime','sample','score','sensor',
  'server','session','set','sink','slice','snapshot','solver','state','store',
  'study','subset','system','test','token','tokenizer','tool','trace','tracker',
  'transcript','user','value','vector','verdict','vulnerability',
])
const variants = new Map(Object.entries(terms))
for (const [en,zh] of Object.entries(terms)) {
  if (!countNouns.has(en.split(' ').at(-1))) continue
  const plural = en.endsWith('y') && !en.endsWith('ey') ? en.slice(0,-1)+'ies' :
    en+(/(?:ss|ch|sh|x)$/.test(en)?'es':'s')
  if (!variants.has(plural)) variants.set(plural,zh)
}
const fixed = [...variants.keys()].sort((a,b)=>b.length-a.length)
const termPattern = new RegExp('\\b(?:' + fixed.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')(?![\\w])','gi')
const identifiers = /\b(?:[A-Z]\.[a-z]|[A-Z]{2,}-(?!(?:Based|Assisted|Related|Specific|Enabled|Driven|Level|Powered)\b)[A-Z][a-z]+|npm(?: (?:audit|install|test|run|update))?|pip|Yarn|CVE-\d{4}-\d{4,}|[A-Za-z]\w*(?=\(\))|(?:[A-Z][a-zA-Z]{1,}|[a-z]+[A-Z][A-Za-z]*)[-.]?\d+[A-Za-z0-9]*|[A-Za-z0-9]*[a-z][A-Z][A-Za-z0-9]*|TypeScript|JavaScript|Python|Rust|Golang|Zig|Java|Kotlin|PHP|CodeQL|Semgrep|GitHub|GitLab|Docker|Linux|Unix|Windows|macOS|Node\.js|WebSocket|AutoGPT|PyPI|Claude Code|Codex|ChatGPT|LangChain|LangGraph|OpenAI|PowerShell|React|Bash|YAML|TOML|SQL|NoSQL|Redis|SQLite|PostgreSQL|TensorFlow|PyTorch|[A-Z]{2,}(?:-[A-Z0-9]+)*s?|[A-Za-z_]\w*_\w+)\b(?:\(\))?/g

const versionLabel = /\b(?:(?:Windows|Android|macOS|iOS|Linux|Ubuntu|Debian|Chrome|Firefox|Python|Java|PHP|OpenSSL|Node\.js) \d+(?:\.[\dx]+)*|[A-Z][A-Za-z0-9.]+ \d+(?:\.[\dx]+)+)\b/g
const isVersion = value => !/^(?:Section|Fig\.?|Figure|Table|Chapter|Definition|Equation|Algorithm|Listing|Part|Appendix|Case|Step) /i.test(value)

// Programming language names and identifiers retain their spelling. "Go"
// is ambiguous, so protect it only in code or programming-language context.
function technicalInput(text, mask) {
  const goLanguage = /\b(?:Rust|Python|Zig|Golang|programming languages?|Go (?:program|code|module|package))\b/i.test(text)
  const input = text.replace(termPattern, (term,pos,str)=>{
    const key = term.toLowerCase()
    if (Object.hasOwn(natural,key)) return term
    if (/^(?:machine learning|adversarial learning|target labels?|adaptive attacks?|deep neural networks?|risk-based authentication|adaptive authentication|neural networks?|deep learning|virtual reality|user stud(?:y|ies)|web browsers?|training data|test sets?|dataset|classifiers?|account security|online advertising|network traffic|privacy polic(?:y|ies)|software packages?|code coverage|user-facing|feature extraction|static features?|dynamic features?|language models?|third-party|sampling rate|first-party|personal data|data collection|data sharing|sensitive information|sensitive data|random forests?|support vector machines?)$/.test(key)) return term
    if (/(?:policy|policies|rules|requirements|constraints)$/.test(key) && /^ without enforcing them on /.test(str.slice(pos+term.length))) return term
    if (/^fails? (?:open|closed)$/.test(key) && /^ (?:when|if|on|during|upon)\b/i.test(str.slice(pos+term.length))) return term
    return mask(term,variants.get(key))
  })
  // Long all-caps titles should be translated, not treated as acronyms.
  const versioned = input.replace(versionLabel, v=>isVersion(v) ? mask(v,v) : v)
  const names = versioned.replace(identifiers, id=>{
    if (/^[A-Z]{6,}$/.test(id) && /\b[A-Z]{4,} [A-Z]{4,}\b/.test(text)) return id
    if (/^(?:GB|MB|TB|KB|RAM|GHz|ms|NOT|NEVER|MUST|ONLY|ALL|NONE|ALWAYS|AND|OR|IF|THEN|ELSE|THE|DO|ARE|IS|IN|AT)$/.test(id)) return id
    if (id==='Yarn' && !/\b(?:Spark|npm|cluster|node|queue|packages?|dependencies|Hadoop)\b/i.test(text)) return id
    return mask(id,id)
  })
  return goLanguage ? names.replace(/\bGo\b/g, word=>mask(word,word)) : names
}

function localInput(s) {
  // Preserve exact additional counts, conditions and quantifier scope.
  s=s.replace(/\b(?:instruments?|instrumenting) (?:the |our )?((?:application|source|byte|compiled|program) code)\b/gi,
      (phrase,code)=>/ing /i.test(phrase)?'adding instrumentation to '+code:'adds instrumentation to '+code)
    .replace(/\bin the dark about\b/gi,'unaware of')
    .replace(/\b(supply|provide) ((?:\d+(?:\.\d+)?%|\[\d{5,}\]) of (?:[\w-]+ ){1,6})with ((?:a|an|the) [\w-]+)(?=\s|[.,;]|$)/gi,
      (_,verb,recipient,object)=>verb+' '+object+' to '+recipient.trim())
    .replace(/\bdrawing (?:a|an) ((?:uniformly )?random (?:sample|entry|record|element|subset|value))\b/gi,'selecting a $1')
  s=s.replace(/\bfor (\d+) more (epochs?|iterations?|rounds?|steps?|days?|hours?|minutes?|seconds?|trials?)\b(?! than)/gi,'for an additional $1 $2')
    .replace(/,\s*each with (?=(?:(?:over|about|approximately|more than|less than) )?\d)/gi,', each of which has ')
    .replace(/\bthere (was|is) no alternative to using ([\w -]{1,45})(?=[.,;]|$)/gi,
      (_,be,what)=>'using '+what.trim()+' '+be.toLowerCase()+' the only option')
    .replace(/\bgoing undetected until\b/gi,'not being detected until')
    .replace(/\bnone of (these|those|the) ([A-Za-z -]{1,42}) protect ([A-Za-z -]{1,30}) against\b/gi,
      (_,det,strategy,object)=>det+' '+strategy+' do not protect '+object+' against')
  if (/\b(?:training|train|trained|fine[- ]tuning|networks?|classifier|model)\b/i.test(s)) {
    s=s.replace(/\b(\d+) epochs\b/ig,'$1 training cycles')
  }
  // Make the scope of a passive configuration condition explicit.
  // This is only for the local model; the original remains unchanged.
  s=s.replace(/\bhas not (?:also )?been enabled for(?= (?:[a-z-]+ ){0,2}(?:mode|accounts?|users?|sessions?|devices?|applications?)\b)/gi,'is not enabled in')
  // Disambiguate a scoped negative only for affirmative declarations.
  // A negative or modal main clause must not be inverted.
  s = s.replace(/(^|[.!?]\s+)((?:(?:Some|Many|Most|Several|The) )?(?:[A-Za-z]+s|They|We) (?:often |sometimes |typically |frequently )?(?:declare|define|specify) (?:[\w-]+ ){0,3}(rules|policies|constraints|requirements)) without enforcing them on (every|all) /g,
    (_,start,claim,noun,quantifier) => start+claim+', but these '+noun+' are not enforced on '+quantifier+' ')
  if (/\b(?:enforce|enforced|approval|checks?|guards?)\b/i.test(s)) {
    s=s.replace(/\bon every path to (?=(?:a|an|the) \w+)/gi,'on all paths leading to ')
  }
  // Give the engine an unambiguous verb while retaining the condition.
  return s.replace(/\b(fail|fails|failed) (open|closed)(?= (?:when|if|on|during|upon)\b)/gi, (_,verb,mode)=>{
    const allow = mode.toLowerCase() === 'open'
    if (verb.toLowerCase() === 'failed') return allow ? 'allowed access by default' : 'denied access by default'
    if (verb.toLowerCase() === 'fails') return allow ? 'allows access by default' : 'denies access by default'
    return allow ? 'allow access by default' : 'deny access by default'
  })
}
// Keep prose intact when the native engine can carry through its anchors.
// A model that loses a typed literal falls back to protected translation.
function restoreNames(original,translated) {
  const names = new Map()
  for (let token of original.match(identifiers) || []) {
    token=token.replace(/\(\)$/,'')
    const key = token.toLowerCase()
    if (!names.has(key)) names.set(key,token)
    else if (names.get(key)!==token) names.set(key,null)
  }
  return translated.replace(/[A-Za-z][\w-]*(?:\.[A-Za-z_]\w*)*/g, t=>names.get(t.toLowerCase())||t)
}

function anchors(s) {
  const normal = s.normalize('NFKC').replace(/[–—−]/g,'-').replace(/[【】]/g,c=>c==='【'?'[':']')
  const tokens=normal.match(/\[\s*\d+(?:\s*[,\-、]\s*\d+)*\s*\]|\d+(?:[.,]\d+)*\s?%|\d+\.\d+(?![\d.])|⟨[\p{L}\d._:-]+⟩/gu)||[]
  return tokens.map(t=>t.replace(/\s+/g,'').replace(/、/g,',')).sort().join('|')
}

function preferNatural(source,result) {
  if (!result || !/\p{Script=Han}/u.test(result) || clipped(source,result)) return false
  if (anchors(source)!==anchors(result)) return false
  if (/\bunsafe (?:policies|policy)\b/.test(source) && !/\bunsafe\b/.test(result)) return false
  for (const match of source.matchAll(versionLabel)) {
    if (!isVersion(match[0])) continue
    if (result.includes(match[0]+' 个') || result.includes(match[0]+'个') || !result.includes(match[0])) return false
  }
  // Detect untranslated stretches without requiring acronyms to turn Chinese.
  if (/\b(?:[a-z]{2,} ){4,}[a-z]{2,}\b/.test(result) && /\p{Script=Han}/u.test(result)) return false
  if (/\b(?:never|cannot|not|without|neither|unless|no)\b/i.test(source) && !/[不无沒没未非否难免除缺禁拒]/.test(result)) return false
  for (const id of source.match(identifiers)||[]) {
    if (/^(?:NEVER|NOT|NO|AND|IF|OR|ALL|ONLY|MUST|CAN|THE|WITH|OF|TO|AS|IN|IS|ON|TABLE|FIGURE|DO|IT|WE|BE|AN)$/.test(id)) continue
    if (/^[A-Z]{4,}$/.test(id) && /\b[A-Z]{4,} [A-Z]{4,}\b/.test(source)) continue
    const literal = id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    const occurrence = new RegExp('(?<![A-Za-z0-9_])'+literal+'(?![A-Za-z0-9_])','g')
    if ((result.match(occurrence)||[]).length < (source.match(occurrence)||[]).length) return false
  }
  return true
}

// Use co-occurring concepts in the selected text, not titles, URLs,
// conference names or stored translations, to resolve ambiguous terms.
function subjectHints(text) {
  return {
    interviews:/\b(?:transcri(?:pt|be)\w*|qualitative)\b/i.test(text) && /\b(?:interviews?|sessions?|appointments?|participants?|focus groups?|recordings?|consultants?|counseling)\b/i.test(text),
    packages:/\b(?:package manager|dependencies|call graph|npm|software package|package versions?|dependency graph)\b/i.test(text),
    malware:/\b(?:malware|malicious (?:sample|executable|file)|antivirus|binaries|obfuscated executable)\b/i.test(text),
    immersive:/\b(?:virtual reality|augmented reality|VR|AR headset|head-mounted display)\b/i.test(text),
    rust:/\b(?:Rust|rustc|borrow checker|cargo build|unsafe impl|FFI)\b/.test(text),
    network:/\b(?:DNS|name server|domain name|recursive resolver|CNAME)\b/i.test(text)
  }
}

function refine(source, result, hints) {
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
  if (/\bsinks?\b/i.test(source) && /\b(?:call|path|flow|source|taint|tool|execution|pruning|graph|untrusted)\b/i.test(source)) result = result.replace(/水槽|接收器|下沉点/g,'汇点')
  if (/\bverdicts?\b/i.test(source)) result = result.replace(/判决/g,'裁决')
  if (/\bdut(?:y|ies)\b/i.test(source) && /\b(?:guard|approval|policy|automaton|authorization|declaration|solver|enforcement)\b/i.test(source)) result = result.replace(/占空比|值班/g,'义务')
  if (/\blattice\b/i.test(source) && /\b(?:order|monotone|abstract|product|height|join|meet|solver|complete|fixpoint|fixed-point|theorem|domain)\b/i.test(source)) result = result.replace(/格子|晶格/g,'格')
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
  // Context gates keep a technical sense out of unrelated prose.
  if (/\b(?:classifiers?|classification|feature (?:vectors?|extraction|importance)|training (?:data|set|samples?)|malware|ML|dataset|entropy|predictors?)\b/i.test(source)) {
    if (/\bfeatures?\b/i.test(source)) result = result.replace(/功能|特色/g,'特征')
    if (/\bsamples?\b/i.test(source)) result = result.replaceAll('样品','样本')
    if (/\bclass(?:es)?\b/i.test(source)) result = result.replace(/班级|课程/g,'类别')
    if (/\bfamil(?:y|ies)\b/i.test(source) && /\b(?:malware|malicious|classification|binary|grayware|viruses)\b/i.test(source)) result = result.replace(/家庭|家人/g,'家族')
  }
  if (/\b(?:binary|malware|executable|unpack\w*|packer|obfuscat\w*|feature importance)\b/i.test(source) && !/\b(?:boxes|delivery|shipping|cargo|images?|tensor|compression)\b/i.test(source)) {
    if (/\bpacking\b/i.test(source)) result = result.replaceAll('包装','加壳')
    if (/\bbinary and \w+ classification\b/i.test(source)) result=result.replaceAll('二进制和','二分类和')
  }
  if (hints.immersive && /\bheadsets?\b/i.test(source) && !/\b(?:audio|microphone|headphones?)\b/i.test(source)) result=result.replace(/头戴式耳机|耳机/g,'头显')
  if (hints.interviews) {
    if (/\btranscripts?\b/i.test(source) && !/\b(?:grade|transcript of records|students?|academic records)\b/i.test(source)) result=result.replaceAll('成绩单','转录稿')
    if (/\bappointments?\b/i.test(source) && /\b(?:in-person|clinic|sessions?|transcripts?|calls?|consultants?|consultations?)\b/i.test(source)) result=result.replace(/约会|任命/g,'预约')
  }
  if (hints.network && /\b(?:DNS|name|domain) resolution\b/i.test(source)) result=result.replace(/(DNS|域名|名称)\s*分辨率/g,'$1解析')
  if (hints.malware && !/\b(?:family members|household|relatives|parents|children)\b/i.test(source)) {
    if (/\bfamil(?:y|ies)\b/i.test(source)) result=result.replaceAll('家庭','家族')
    if (/\b(?:packing|packer|packers|packed|unpacked)\b/i.test(source)) result=result.replace(/包装商|打包器/g,'加壳工具').replaceAll('未打包','未加壳').replace(/包装|打包/g,'加壳')
  }
  if (hints.packages || /\b(?:software|code|dependent|vulnerable|library|open-source) packages?\b/i.test(source)) {
    if (/\bdepend(?:s|ed)? on\b/i.test(source)) result=result.replaceAll('取决于','依赖')
    if (/\bfunction[- ]levels?\b/i.test(source)) result=result.replace(/功能层面|功能级别/g,'函数层面')
    if (/\bresolution\b/i.test(source) && !/\b(?:screen|image|display|spatial|time|pixel)\b/i.test(source)) result=result.replaceAll('分辨率','解析')
    if (/\bpackages?\b/i.test(source)) result=result.replaceAll('包装','软件包')
    if (/\binterface contracts?\b/i.test(source)) result=result.replaceAll('接口合约','接口契约')
    if (/\bartifacts?\b/i.test(source)) result=result.replaceAll('工件','产物')
  }
  if (/\b(?:adversar(?:y|ies)|attackers?)\b/i.test(source) && /\b(?:account|attack|threat|victim|password|sensor|input|secure|authentication|privacy|malicious)\w*\b/i.test(source)) result=result.replace(/对手|敌人/g,'攻击者')
  if (/\b(?:authentication|verification|password|login)\b/i.test(source) && /\bchallenge\b/i.test(source) && !/\b(?:main|challenge of|key challenge)\b/i.test(source)) result=result.replace(/触发(?:给定的)?挑战/g,'触发额外验证')
  if (/\bcandidates?\b/i.test(source) && /\b(?:passwords?|keys?|samples?|keystrokes?|trajectory|prediction|tokens?|strings?)\b/i.test(source)) result=result.replace(/候选人|候选者/g,'候选项')
  if (/\b(?:study|results?|analysis|paper|model)\b/i.test(source)) result=result.replace(/显着/g,'显著')
  if (/\bet al\.\s*(?:\[\d|[a-z])/.test(source)) {
    result=result.replace(/(等人(?:的(?:一项)?(?:方法|研究|工作))?)。\s*(?=\[|[一-龥])/g,'$1')
  }
  if (/\b(?:CPU|RAM|compute|server|machine)\b/i.test(source) && /\bcores\b/.test(source)) result=result.replace(/(\d[\d,]* 个?)内核/g,'$1核心')
  if (/\b(?:classification|classifiers?|model|features?|training|network|prediction|sample|accuracy)\b/i.test(source)) {
    if (/\b(?:classifiers?|classification|families)\b/i.test(source)) result=result.replace(/二进制和家族分类/g,'二分类和家族分类').replace(/样本的族(?!群)/g,'样本所属的家族')
    if (/\bdense[- ]layers?\b/i.test(source)) result=result.replace(/密集层|稠密层|密层/g,'全连接层')
  }
  if (/\b(?:authentication|login|authorization)\b/i.test(source)) result=result.replaceAll('身份认证度量','身份认证措施')
  if (/\b(?:clinic|patients?|consultations?|counseling)\b/i.test(source) && /\breferrals?\b/i.test(source)) result=result.replace(/(?:份|笔|名)?推荐人?(?!信)/g,'次转介')
  if (/\bexfiltration\b/i.test(source)) result=result.replace(/(?:数据)?渗透(?!测试)|DNS\s*泄漏/g,t=>t.startsWith('DNS')?'DNS 数据外传':'数据外传')
  if (/\b(?:poisoning|poisoned)\b/i.test(source) && /\b(?:models?|classifier|attacks?|training|data|dataset|triggers?|labels?|AI)\b/i.test(source) && !/\b(?:food|chemical|patient|hospital)\b/i.test(source)) result=result.replace(/中毒/g,'投毒')
  if (/\bcode completion\b/i.test(source)) result=result.replace(/代码完成|CODE COMPLETION/gi,'代码补全')
  if (/\bfederated learning\b/i.test(source)) result=result.replaceAll('联合学习','联邦学习')
  if (/\b(?:tokenizer|tokenization)\b/i.test(source) && /\b(?:language|model|NLP|tokenizer|text|LLMs?)\b/i.test(source)) result=result.replace(/(?:令牌化|标记化)程序|标记器/g,'分词器')
  if (/\bisolation forest\b/i.test(source)) result=result.replaceAll('隔离森林','孤立森林')
  if (/\bfalse positives?\b/i.test(source)) result=result.replace(/误报错误|假阳性/g,'误报')
  if (/\b(?:precision|recall)\b/i.test(source) && /\b(?:classification|detect\w*|benign|false positives?|false negatives?|evasion|predictions?)\b/i.test(source)) result=result.replace(/精度/g,'精确率')
  if (/\bfeatures?\b/i.test(source) && /\b(?:feature selection|model input|testing set|feature vectors?|based features)\b/i.test(source)) result=result.replace(/功能|特色/g,'特征')
  if (/\b(?:benign|malicious) class\b/i.test(source)) result=result.replace(/良性课|良性类(?!别)/g,'良性类别')
  if (/\b(?:machine|deep|reinforcement|federated) learning\b/i.test(source)) result=result.replace(/培训集/g,'训练集')
  if (/\b(?:features?|bytecode|embeddings?|classifier|training|neural|algorithm|dataset)\b/i.test(source)) result=result.replace(/\btraining\b/gi,'训练').replace(/\btesting\b/gi,'测试')
  if (/\bimpossible without\b/i.test(source)) result=result.replace(/无需([^。，；]{1,24})就不可能/g,'如果不$1，就不可能')
  if (/\b(?:research|work|studies)\b/i.test(source)) result=result.replace(/研究(?:已经)?研究了/g,'研究考察了')
  if (/\b(?:train|training|trained|fine[- ]tuning|classifier|model)\b/i.test(source) && /\bepochs?\b/i.test(source)) result=result.replace(/(\d+)\s*个?(?:时期|训练周期|时代|纪元)/g,'$1 轮训练')
  if (/\btrue positive rate\b/i.test(source)) result=result.replace(/真正的阳性率|真阳性比率/g,'真阳性率')
  if (/\btrue negative rate\b/i.test(source)) result=result.replace(/真正的阴性率|真阴性比率/g,'真阴性率')
  if (/\b(?:poison\w*|Trojan|malware|classes|classifier|training)\b/i.test(source)) {
    if (/\btrojan\b/i.test(source)) result=result.replace(/特洛伊木马/g,'木马')
    if (/\bprobability\b/i.test(source) && /\botherwise\b/i.test(source)) result=result.replace(/并以其他方式|其它方式/g,'否则')
  }
  if (/\b(?:cache|DNS|query|servers?|TTL|addresses|networks?|permutation|records?|array|list|sort|elements?|sequence|items?|packet)\b/i.test(source) && /\b(?:order|re-?order(?:ing)?)\b/i.test(source) &&
      !/\b(?:shopping|customer|commerce|buy|purchase|shipping|payment|invoice|products?)\b/i.test(source)) result=result.replace(/重新订购/g,'重新排序').replace(/订单/g,'顺序')
  if (/\bNP-complete\b/i.test(source)) result=result.replace(/NP[ -]?(?:完整的|complete)/gi,'NP 完全的')
  if (/\b(?:interviews?|participants?|qualitative|inductive analysis)\b/i.test(source) && /\bcodebooks?\b/i.test(source)) result=result.replaceAll('代码簿','编码手册')
  if (/\b(?:image|images)\b/i.test(source) && /\b(?:operating system|firmware|machine|devices?|installations?|disk|boot|deployment|OS)\b/i.test(source)) result=result.replaceAll('黄金图像','黄金镜像').replaceAll('磁盘图像','磁盘镜像')
  if (/\bpositive identification\b/i.test(source) && /\b(?:detection|rate|malware|trojan|classifier)\b/i.test(source)) result=result.replace(/积极识别|正面识别/g,'成功检出')
  if (/\b(?:fingerprinting|identifiers?|tracking)\b/i.test(source)) {
    result=result.replace(/指纹指纹技术/g,'指纹识别技术').replace(/设备的独特性\s*ID/g,'设备 ID 的唯一性')
  }
  if (/\b(?:users?|privacy|data)\b/i.test(source)) result = result.replace(/第 ?3 ?方/g,'第三方')
  if (/\btraining data(?:set)?s?\b/i.test(source)) result=result.replaceAll('培训数据','训练数据')
  if (/\b(?:theorem|proof|provably|correctness|formal|abstraction|inference|analysis)\b/i.test(source) && /\bsound\b/i.test(source) &&
      !/\b(?:audio|music|noise|acoustic|voice|wave|microphone)\b/i.test(source)) {
    result=result.replace(/声音(?=[方法技术推理系统分析最])/g,'可靠的')
  }
  if (/\b(?:browser|extension|app|application) store\b/i.test(source)) result=result.replace(/(扩展|应用程序|应用)存储(?!空间|系统|接口|区)/g,'$1商店')
  if (hints.rust) {
    result=result.replace(/板条箱|木箱/g,'crate')
    if (/\bunsafe\b/.test(source)) result=result.replace(/不安全(?:的)?(?=代码|块|函数|策略|政策|操作)/g,' unsafe ').replace(/unsafe 政策/g,'unsafe 代码使用规范').trim()
  }
  if (/\b(?:malware|backdoor|trojan|poisoning|classifier|antivirus)\b/i.test(source) && /\bfamily[- ]targeted\b/i.test(source)) {
    result=result.replace(/家庭目标|针对家庭的/g,'针对特定家族的').replaceAll('家庭攻击','家族定向攻击')
  }
  if (/\b(?:trigger|model|network|training|classifier)\w*\b/i.test(source) && /\bpoisoned\b/i.test(source)) result=result.replace(/因(.{1,18})而投毒/g,'因$1而被投毒')
  if (/\b(?:undetected|unnoticed)\s+until\b/i.test(source)) result=result.replace(/直到([^。；]{1,70})之前才被/g,'直到$1才被')
  // In 'provide N% of X with Y', N% quantifies X, not Y.
  const share=source.match(/\b(?:supply|provide) (\d+(?:\.\d+)?%) of [\w -]+ with (?:a|an|the) \w+/i)
  if (share) {
    result=result.replace(/提供([\u4e00-\u9fff]{2,26})的\s*(\d+(?:\.\d+)?%)\s*的?([\u4e00-\u9fff]{1,8})(?=[。；，]|$)/g,
      (whole,recipient,rate,object)=>rate===share[1] ? '为 '+rate+' 的'+recipient+'提供'+object : whole)
  }
  if (/\bground[- ]truth\b/i.test(source) && /\b(?:data|training|samples?|classification|classifier|labels?|evaluation|benchmark)\b/i.test(source)) result=result.replace(/地面实况|地面真相|地面真实情况/g,'真实标注')
  if (/\b(?:application|source|program|compiled) code\b/i.test(source) && /\binstrument(?:s|ing|ation)?\b/i.test(source)) result=result.replace(/(?:添加|增加)?(?:仪器仪表|仪表|检测仪器)/g,'插桩').replace(/(?:添加|增加)了?检测(?!到|结果|器)/g,'进行了插桩')
  if (/\b(?:dataset|sample|population|survey|queries|identification|records|privacy|census|data)\b/i.test(source)) {
    if (/\bre-?identified\b/i.test(source)) result=result.replace(/重新确定|重新鉴定/g,'重新识别')
    if (/\bpopulation undercounts?\b/i.test(source)) result=result.replace(/人口不足|人口低估/g,'人口漏计')
    if (/\bdifferentially private\b/i.test(source)) result=result.replace(/差分私密的|差分私有的/g,'满足差分隐私的')
    if (/\b(?:state|states) datasets?\b/i.test(source) && /\b(?:age|county|sex|race|cities|census|population|residents?)\b/i.test(source)) result=result.replaceAll('状态数据集','州级数据集')
  }
  if (/\b(?:web|website|tracking|browser|DNS|internet)\b/i.test(source) && /\bdomains?\b/i.test(source)) result=result.replaceAll('领域','域名')
  if (/\bchipsets?\b/i.test(source)) result=result.replaceAll('芯片组模型','芯片组型号')
  if (/\b(?:threats?|security|code|vulnerabilities)\b/i.test(source)) result=result.replaceAll('安全性和安全性','运行安全与信息安全')
  // "Each with N X" does not make X the owner of N other Xs.
  if (/,\s*each with (?:over |about |more than |at least )?\d/i.test(source)) {
    result=result.replace(/每个([\u4e00-\u9fff]{1,5})都(拥有|有)([^，。；]{1,16})\1/g,'各自$2$3$1')
  }
  return result
}

// Mathematical derivations often have many symbols but almost no prose.
// A PDF font with a private character map may not have a Unicode equivalent.
function isDerivation(s) {
  const operators=s.match(/[=∴∵∃∀∈∩∪∧∨⇐⇑⇓⇒→↦⊢⊥⊔⊆⊇≤≥≜]/g)?.length || 0
  const words=s.match(/\b[A-Za-z]{4,}\b/g)?.length || 0
  return operators>=2 && operators>=words && operators*42>=s.length
}

// A PDF table can appear as one line of labels and placeholders. Preserve
// missing cells verbatim instead of sending the whole row as one sentence.
const emptyCell = /(\bN\/A\b)/i
const numericRun = /((?<!\S)(?:\d+(?:[.,]\d+)*%?[ \t]+){2,}\d+(?:[.,]\d+)*%?(?![\w.]))/
const tableDivider = text => {
  if ((text.match(/\bN\/A\b/gi)?.length || 0)>=2) return emptyCell
  if (text.length>40 && (text.match(/\d/g)?.length || 0)>text.length*0.16 &&
      !/[`$\\]/.test(text) && numericRun.test(text)) return numericRun
  return null
}
const clipped = (src,dst) => {
  const words = src.match(/[a-zA-Z]{2,}/g)?.length || 0
  const han = dst.match(/\p{Script=Han}/gu)?.length || 0
  return words >= 12 && han < words*0.55 && dst.length < src.length*0.40
}

function parts(text, limit = 650, local = true, source = 'en', target = 'zh', technical = true) {
  const useTerms = local && technical && source === 'en' && target === 'zh'
  const hints = useTerms ? subjectHints(text) : null
  const saved = []
  function mask(s,translation) {
    saved.push([s, translation])
    return '[' + (10000 + saved.length) + ']'
  }
  let masked = !useTerms || /[`$\\]/.test(text) ? text.replace(protectedText,s=>mask(s,s)) :
    text.split(/(\n\s*\n)/).map(para=>
    isDerivation(para) ? mask(para,para) : para.replace(protectedText,s=>mask(s,s))
  ).join('')
  if (useTerms) {
    if (!hints.rust) masked=masked.replace(/\bunsafe(?= (?:policies|policy)\b)/g,t=>mask(t,t))
    if (hints.rust) masked = masked.replace(/\bunsafe\b(?=\s+(?:polic(?:y|ies)|code|blocks?|impl|functions?|traits?))/g,t=>mask(t,t))
    masked = masked.replace(/⟨[\p{L}\d._:-]{1,32}⟩|(?<![\w\[])\d+(?:[.,]\d+)*\s?%|(?<![\w.])\d+(?:[.,]\d+)*\s?(?:[KMGT]i?B|kHz|MHz|GHz|Mbps|Gbps|ms|ns|μs)\b/g,part=>mask(part,part))
    // PDF math alphabets often make short English clauses pass through
    // untranslated. Treat a variable and its immediate subscript as a unit.
    masked = masked.replace(/[\u{1D400}-\u{1D7FF}]+(?:[_^]?[a-zA-Z0-9]+)?/gu,v=>mask(v,v))
    masked = masked.replace(/(?:@[\w.-]+\/)?[\w.-]+@\d+\.\d+(?:\.\d+)?(?:-[\w.-]+)?|(?<![\w.])\d+\.\d+(?!\d|\.\d|\s*(?:million|billion|trillion|thousand)\b)/gi,v=>mask(v,v))
    masked = technicalInput(masked,mask)
  }
  const sentences = new Intl.Segmenter(source, {granularity:'sentence'})
  const blocks = []
  let chunk = ''
  function flush() {
    if (chunk.trim()) blocks.push(chunk.trim())
    chunk = ''
  }
  for (const paragraph of masked.split(/\n\s*\n/)) {
    // ICU can put a sentence boundary directly after the opening '['
    // in member access such as obj.[10001]. Never split an internal marker.
    const spans = []
    for (const {segment} of sentences.segment(paragraph.replace(/\s+/g,' '))) {
      if (/\[\d*$/.test(spans.at(-1)||'') && /^\d*\]/.test(segment)) spans[spans.length-1]+=segment
      else spans.push(segment)
    }
    for (let segment of spans) {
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
  // Only reconstruct a negative relation when the clause is simple and
  // the native result does not distinguish the object from the threat.
  async function guardRoles(english, chinese, engine) {
    if (!useTerms || !/\bnone of\b/i.test(english) || /免受|抵御|防范|防止/.test(chinese)) return chinese
    const m = english.match(/^(?:(Unfortunately|However|Nevertheless), )?none of ((?:[\w-]+ ){1,6})protect ((?:[\w-]+ ){1,5})(?:against|from) ([\w -]{2,110})[.]$/i)
    if (!m || /\b(?:unless|except|not|never|neither)\b/i.test(m[4])) return chinese
    const prefix = {unfortunately:'遗憾的是，',however:'然而，',nevertheless:'尽管如此，'}
    const fields = []
    for (const noun of m.slice(2)) {
      const phrase = noun.trim()
      const value = variants.get(phrase.toLowerCase()) || await engine.translate(phrase)
      if (!value) return chinese
      fields.push(restoreNames(phrase,value.trim().replace(/[。.]+$/,'')))
    }
    return (prefix[m[1]?.toLowerCase()]||'')+fields[0]+'都无法保护'+fields[1]+'免受'+fields[2]+'的影响。'
  }
  return blocks.map(input => ({
    input, original:restore(input, false), notation:useTerms && isDerivation(restore(input,false)),
    async translate(engine) {
      const original = restore(input,false)
      const heading = useTerms && (academicHeading(original) || variants.get(original.toLowerCase()))
      if (heading) return heading
      if (useTerms && isDerivation(original)) return original
      if (!/\p{L}/u.test(input)) return tidy(restore(input))
      // Keep a list of dataset/method identifiers out of the model's
      // prose decoder. Otherwise two identifiers differing by a digit can
      // be collapsed into one, even when other numbers are correct.
      const list = useTerms && original.match(/(?:\s*[:–—]|-)\s*((?:[A-Za-z][\w.+-]*,\s*){2,}(?:and\s+)?[A-Za-z][\w+-]*)([.!?]?)$/)
      if (list && list.index>20 && (list[1].match(/(?:[A-Z]{2,}|\d+)/g)?.length || 0)>=2) {
        const prefix = original.slice(0,list.index).trim()
        const translated=[]
        for (const piece of parts(prefix,limit,true,source,target,technical)) translated.push(await piece.translate(engine))
        return translated.join(' ')+'：'+list[1].replace(/,\s*(?:and\s+)?/g,'、')+(list[2]==='.'?'。':list[2])
      }
      const divider = useTerms && tableDivider(original)
      if (divider) {
        const cells = []
        for (const [i,chunk] of original.split(divider).entries()) {
          if (!chunk.trim()) continue
          if (i%2) { cells.push(chunk); continue }
          const labels = /\b([a-z]+(?:-[a-z]+)*)\s+\1\b/i.test(chunk) && !/[.!?]\s/.test(chunk)
          if (labels) {
            const entries=chunk.trim().split(/\s+/)
            const glossary = {yes:'是',no:'否',none:'无',enabled:'启用',disabled:'禁用',random:'随机',fixed:'固定',cyclic:'循环','round-robin':'轮询',true:'真',false:'假',unknown:'未知',default:'默认'}
            const label = word=>Object.hasOwn(glossary,word.toLowerCase())
            if (entries.filter(label).length >= 3) {
              const groups=[]
              for (const word of entries) {
                if (label(word)) groups.push({value:glossary[word.toLowerCase()]})
                else if (groups.at(-1)?.text) groups.at(-1).text+=' '+word
                else groups.push({text:word})
              }
              const fields=[]
              for (const entry of groups) {
                if (entry.value) fields.push(entry.value)
                else fields.push(await engine.translate(entry.text))
              }
              cells.push(fields.join(' | '))
              continue
            }
          }
          for (const part of parts(chunk.trim(),limit,local,source,target,technical)) {
            cells.push(await part.translate(engine))
          }
        }
        return cells.join(' | ')
      }
      const ids = s => [...s.matchAll(marker)].map(m=>m[1]).sort().join(',')
      const finish = s => tidy(useTerms ? refine(original,restoreNames(original,s),hints) : s)
      // Technical prose competes with marker-heavy input for word order.
      // Never expose TeX, URLs or inline code to the plain-prose pass.
      const hard = /[`$\\]|https?:\/\/|\w+_\w+|@\d+\.\d+|[⟨\u{1D400}-\u{1D7FF}]|\b(?:fail[- ](?:open|closed)|use-after-free|threat model|adversarial examples?|fixed[- ]point|lattice|approval[- ]duty|taint|code coverage|denial of service|cross-site|npm audit|Yarn|grayware|goodware|eyes-free|[a-z]+ware families)\b/iu
      if (useTerms && /[\u{1D400}-\u{1D7FF}]/u.test(original) && !/[`$\\]|https?:\/\//.test(original) && original.length<=900) {
        // Avoid masking every noun in equations embedded in otherwise
        // grammatical prose. Restore just the mathematical symbols.
        const naturalInput = input.replace(marker, (token,i)=>{
          const value=saved[i-10001]?.[0] ?? token
          return /[\u{1D400}-\u{1D7FF}]/u.test(value) ? token : value
        })
        if (naturalInput!==input && /\b[a-z]{3,}/.test(naturalInput)) {
          const attempt = await engine.translate(localInput(naturalInput))
          if (ids(attempt)===ids(naturalInput)) {
            const direct=finish(restore(attempt))
            if (preferNatural(original,direct)) return direct
          }
        }
      }
      if (useTerms && input!==original && original.length>=38 && original.length<=900 && !hard.test(original) && /[a-z]{3,}/.test(original)) {
        const direct = finish(await engine.translate(localInput(original)))
        if (preferNatural(original,direct)) return guardRoles(original,direct.replace(/\[[\d\s、,–-]+\]/g, r=>r.replaceAll('、',', ')),engine)
      }
      const result = await engine.translate(useTerms ? localInput(input) : input)
      if (ids(input) === ids(result) && (!useTerms || !clipped(input,result))) return guardRoles(original,finish(restore(result)),engine)
      if (!local) throw Error('精译中的公式或引用标记不完整，请缩小选区，或使用本机翻译。')
      // Recover on smaller units first. Only fall back to disconnected
      // phrases if no intact sentence or clause can be recovered.
      if (useTerms && original.length > 80 && !/[`$\\]/.test(original)) {
        const pieces = original.split(/(?<=[.!?;:])\s+(?=[A-Za-z0-9“])/)
        if (pieces.length>1 && pieces.length<=12) {
          const translated=[]
          for(const piece of pieces) {
            for(const smaller of parts(piece,limit,local,source,target,technical)) {
              translated.push(await smaller.translate(engine))
            }
          }
          return translated.join(' ')
        }
      }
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
  // Compare magnitudes in base units without rewriting either sentence.
  const powers={thousand:3,million:6,billion:9,trillion:12,千:3,万:4,亿:8,万亿:12}
  const values = s => s.normalize('NFKC')
    .replace(/[–—−]/g,'-').replace(/(?<=\d)-(?=\d)/g,' ')
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g,'')
    .replace(/(\d+(?:\.\d+)?)\s*(thousand\b|million\b|billion\b|trillion\b|万亿|亿|万|千(?!米|克|瓦))/gi,
      (_,n,u)=>String(Number(n+'e'+powers[u.toLowerCase()])))
    .replace(/\s+%/g,'%').match(/-?\d+(?:[.,]\d+)?%?/g)?.map(s=>s.replace(',','.')) || []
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
  if (/\bunsafe (?:policies|policy|block|function|impl|trait)\b/i.test(source) && !/\bunsafe\b/i.test(result)) flags.push('unsafe 的具体含义')
  if (/\b(?:cannot|not|none)\b.*\bprotect\b.+\b(?:from|against)\b/i.test(source) && !/抵御|免受|防止|防范|防御.+(?:对|针对)/.test(result)) flags.push('保护对象与威胁的关系')
  if (/\b(?:supply|provide)\s+\d+(?:\.\d+)?% of\b/i.test(source) && !/\d+(?:\.\d+)?%\s*的?(?:受影响|目标|设备|用户|样本|参与)/.test(result)) flags.push('百分比对应的对象')
  if (clipped(source,result)) flags.push('可能漏译的内容')
  if (/\b(?:no|never|not|cannot|neither|without|unless)\b|n['’]t\b/i.test(source)
      && !/[不无没未非否难免除缺禁拒]/.test(result)) flags.push('否定条件')
  if (/\boutside\b/i.test(source) && /不在[^。；]*之外/.test(result)) flags.push('适用范围')
  return flags
}

if (typeof module !== 'undefined') module.exports = {parts, cleanPDF, review, terms}
