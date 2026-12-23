// PDF.js exposes positioned spans and <br> elements, not paragraphs.
function cleanPDF(text) {
  const source = text.normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFFFC]/g,' ')
  return source
    // Bracketed capitalization at the beginning of an academic quotation.
    // Keep numbered citations and programming-language subscripts intact.
    .replace(/(^|[“"「]\s*)\[([A-Za-z])\](?=[a-z]{1,}\b)/g,'$1$2')
    .replace(/\b([A-Z]) ([A-Z]{4,})\b/g, (m,a,b) =>
      Object.hasOwn(headings,(a+b).toLowerCase()) ? a+b : m)
    .replace(/\b(CVE-\d{4}-)[ \t]+(?=\d{4,}\b)/gi,'$1')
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
    .replace(/\[[^\]\n]*\]|\([^()\n]*\)|(?<![\d.,])\d{1,3}(?:,[ \t]?\d{3})+(?= (?:[a-z]+[- ]){0,3}(?:devices?|hosts?|vendors?|servers?|websites?|clients?|accounts?|versions?|libraries|packets?|binaries|networks?|apps?|identifiers?|instructions?|nodes?|edges?|addresses|domains?|crates?|classes|responses?|transactions?|APIs?|permissions?|repositor(?:y|ies)|samples?|projects?|programs?|documents?|lines?|files?|examples?|requests?|cases?|tokens?|users?|entries|records?|instances?|functions?|packages?|systems?|applications?|observations?|trials?|participants?|experiments?|datasets?|models?|tasks?|commits?|vulnerabilities|defects?|agents?|runs?|pages?|queries|pairs?|reports?|rows?|tests?|events?|items?|words?|messages?|images?|points?)\b)/gi,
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

// Use only topic flags from the visible PDF page. No context text is
// retained or attached to a translation request.
function documentTopics(text='') {
  const s=text.slice(0,24000)
  const graph = /\b(?:connected components?|graph learning|graph construction|interaction graphs?|subgraphs?)\b/i.test(s) ||
    (/\b(?:vertices|vertex|edges?|graphs?)\b/i.test(s) && /\b(?:clustering|adjacency|edges? (?:of|in)|connected|vertices|vertex)\b/i.test(s))
  const programming = /\b(?:source code|node pointers?|data structures?|linked[- ]lists?|programming|compiler|bytecode|function calls?|compil\w+|writing code|C\+\+|Rust|memory safety|system calls?|lines? of code)\b/i.test(s)
  const network = /\b(?:TCP|DNS|URL|hostnames?|IP addresses?|proxy networks?|network traffic|cellular network)\b/i.test(s)
  const malware = /\b(?:malware|antivirus|trojans?|goodware|botnets?|ransomware)\b/i.test(s)
  const measurement = /\b(?:traces?|dataset|logs?|measurement)\b/i.test(s) && /\b(?:tracking|clicks?|browsing|privacy|malware|traffic)\b/i.test(s)
  return {graph,programming,network,malware,measurement,...contextSenses(s)}
}
function pdfTopics(layer) {
  if (!layer) return
  return documentTopics([...layer.querySelectorAll('span')].map(span=>span.textContent).join(' '))
}

// A font may expose a relation as an ordinary glyph plus a missing overlay.
// Warn before PDF cleanup drops the overlay. Never infer a negation from it.
function damagedRelation(raw) {
  const unknown='[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ue000-\uf8ff\ufffd]'
  return new RegExp(unknown+'\\s*[=<>≤≥≈∈⊆]|[=<>≤≥≈∈⊆]\\s*'+unknown).test(raw)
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
  return { text: layerText(layer), damagedRelation:damagedRelation(layer.textContent), label: 'PDF · 第 ' + (page.dataset.pageNumber || '?') + ' 页' }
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
  const raw=sel.toString()
  return {text:isPDF ? cleanPDF(raw) : raw.trim(), damagedRelation:isPDF && damagedRelation(raw),
    label:isPDF ? 'PDF 选区' : 'LaTeX 选区', topics:isPDF ? pdfTopics(scope.closest('.textLayer')) : undefined}
}

// Keep math, command arguments that identify references, URLs and citations intact.
const protectedText = /`[^`\n]+`|\\begin\{(align\*?|equation\*?|displaymath|gather\*?)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?![\s$])(?:\\.|[^$\\\n])+?(?<![\s\\])\$(?!\d)|\$\s+(?!\d+\s+[a-z]{2,})(?:\\.|[^$\\\n]){1,500}?\s+\$(?!\d)|\$\s?\d[\d,]*(?:\.\d+)?(?:[KMB]\b)?|\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|begin|end|texttt|input|includegraphics)\*?(?:\[[^\]]*\])*(?:\{[^{}]*\})+|\\(?:[a-zA-Z]+\*?|.)|https?:\/\/[^\s}]+|\[\s*\d+(?:\s*[,–-]\s*\d+)*(?:,\s*(?:App|Sec|Fig|Eq|Ch|pp?)\.?\s+[A-Z\d]+(?:[.–-][A-Z\d]+)*)?\s*\]/g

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

const {terms, variants, acronyms, lookupTerm, termMatches, replaceTerms, repairTerms, glossaryFor, contextSenses} =
  typeof module !== 'undefined' ? require('./terminology.js') : leafTerms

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
const identifiers = /\b(?:[A-Z]\.[a-z]|[A-Z]{2,}-(?!(?:Based|Assisted|Related|Specific|Enabled|Driven|Level|Powered)\b)[A-Z][a-z]+|npm(?: (?:audit|install|test|run|update))?|pip|Yarn|CVE-\d{4}-\d{4,}|[A-Za-z]\w*(?=\(\))|(?:[A-Z][a-zA-Z]{1,}|[a-z]+[A-Z][A-Za-z]*)[-.]?\d+[A-Za-z0-9]*|[A-Za-z0-9]*[a-z][A-Z][A-Za-z0-9]*|[A-Z]{2,}[a-z]+(?:[A-Z][a-z]+)*|Makefile|CMakeLists\.txt|TypeScript|JavaScript|Python|Rust|Golang|Zig|Java|Kotlin|PHP|CodeQL|Semgrep|GitHub|GitLab|Docker|Linux|Unix|Windows|macOS|Node\.js|WebSocket|AutoGPT|PyPI|Claude Code|Codex|ChatGPT|LangChain|LangGraph|OpenAI|PowerShell|React|Bash|YAML|TOML|SQL|NoSQL|Redis|SQLite|PostgreSQL|TensorFlow|PyTorch|[A-Z]{2,}(?:-[A-Z0-9]+)*s?|[A-Za-z_]\w*_\w+)\b(?:\(\))?/g

const versionLabel = /\b(?:(?:Windows|Android|macOS|iOS|Linux|Ubuntu|Debian|Chrome|Firefox|Python|Java|PHP|OpenSSL|Node\.js) \d+(?:\.[\dx]+)*|[A-Z][A-Za-z0-9.]+ \d+(?:\.[\dx]+)+)\b/g
const isVersion = value => !/^(?:Section|Fig\.?|Figure|Table|Chapter|Definition|Equation|Algorithm|Listing|Part|Appendix|Case|Step) /i.test(value)

// Programming language names and identifiers retain their spelling. "Go"
// is ambiguous, so protect it only in code or programming-language context.
function technicalInput(text, mask) {
  const goLanguage = /\b(?:Rust|Python|Zig|Golang|programming languages?|Go (?:program|code|module|package))\b/i.test(text)
  const input = replaceTerms(text, (term,pos,str,key,zh)=>{
    // Keep the noun that a percentage quantifies visible to the parser.
    if (/(?:\d+%|\[\d{5,}\]) of (?:[\w-]+ ){0,6}$/i.test(str.slice(Math.max(0,pos-100),pos))) return term
    if (/^(?:lower bounds?|upper bounds?|app stores?|system services?|automated verification|legacy systems?|application frameworks?|permission mappings?|access control enforcement|phone app stores?|poisoning rat(?:e|io)s?|input samples?|clean input|re-identification risk|trojan triggers?|neural architecture|sample size|test results?)$/.test(key)) return term
    if (!/[ -]/.test(key) && !/^(?:malware|grayware|goodware|fuzzers?|passkeys?|guardrails?|deadlocks?|ransomware|spyware|subagents?|allowlists?|denylists?|blocklists?|botnets?|hyperparameters?|phishing|pseudonymization|deanonymization|testbeds?)$/.test(key)) return term
    if (key==='policy coverage' && /\b(?:insurance|insur\w*|medical|claims?|deductibles?|premiums?|liabilit\w*)\b/i.test(str)) return term
    if (/^snack ?bars?$/.test(key) && !/\b(?:Android|Chrome|apps?|toast|pop-up|screen|UI|browser)\b/i.test(str)) return term
    if (Object.hasOwn(natural,key) || /^unsafe (?:code|blocks?|functions?|operations?|traits?)$/.test(key)) return term
    if (/^(?:client-side|server-side|tracking protection|targeted attacks?|script injection|machine learning|adversarial learning|target labels?|adaptive attacks?|deep neural networks?|risk-based authentication|adaptive authentication|neural networks?|deep learning|virtual reality|user stud(?:y|ies)|web browsers?|training data|test sets?|dataset|classifiers?|account security|online advertising|network traffic|privacy polic(?:y|ies)|software packages?|code coverage|user-facing|feature extraction|static features?|dynamic features?|language models?|third-party|sampling rate|first-party|personal data|data collection|data sharing|sensitive information|sensitive data|random forests?|support vector machines?)$/.test(key)) return term
    if (/(?:policy|policies|rules|requirements|constraints)$/.test(key) && /^ without enforcing them on /.test(str.slice(pos+term.length))) return term
    if (/^fails? (?:open|closed)$/.test(key) && /^ (?:when|if|on|during|upon)\b/i.test(str.slice(pos+term.length))) return term
    return mask(term,zh)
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

function missingNegation(source, result) {
  // Maxima/minima can be affirmative in Chinese ("最多", "至少").
  const other=source
    .replace(/\bnot (?:only|just|merely)\b/gi,s=>/也|而且|同时|还|并且|同样|都|均|更/.test(result)?'':s)
    .replace(/\b(?:no|not) (?:more|greater|higher) than(?=\s+\d)/gi, s=>/最多|至多|上限|不超|不高/.test(result)?'':s)
    .replace(/\b(?:no|not) (?:less|fewer|lower) than(?=\s+\d)/gi, s=>/至少|最少|下限|不低|不少/.test(result)?'':s)
  return /\b(?:no|never|not|cannot|neither|without|unless)\b|n['’]t\b/i.test(other) &&
    !/[不无沒没未非否难免除缺禁拒]/.test(result)
}

const ordinalFraction=/\b(?:a|one)\s+([2-9]\d*|1\d+)(?:nd|rd|th|st) of (?=(?:the |all |our )?(?:[a-z-]+ ){0,2}(?:users|samples|devices|records|clients|visits|requests|entries|cases|population|data|dataset|websites|subjects|participants|traffic|time|applications|observations)\b)/gi
// Keep percentages of a baseline distinct from percentage increases.
function comparisonInput(text) {
  return text.replace(ordinalFraction,'1/$1 of ')
    .replace(/\b([a-z]+)(domain|device|package|address|name) (?=match(?:ing|es)?\b|mapping\b)/gi,(phrase,a,b)=>
      /^(?:vendor|customer|client|supplier|website|company|user|provider)$/i.test(a) ? a+'-'+b+' ' : phrase)
    .replace(/\b(higher|lower|greater|smaller|larger)\s+\((\d+(?:\.\d+)?\s?%)\)\s+((?:[a-z-]+ ){0,3}(?:accuracy|rate|cost|consumption|latency|score|overhead|throughput|memory usage))(?= than\b)/gi,'$1 $3 ($2)')
    .replace(/\bmid(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?= \d{4}\b)/g,'mid-$1')
    .replace(/\b(?:no greater than|no more than|not more than|at most)\s+(\d+(?:\.\d+)?\s?%)\s+(more|higher|greater|less|lower)\s+than\b/gi,
    (_,amount,direction)=>'at most '+amount+(/less|lower/i.test(direction)?' lower':' higher')+' than')
}

// Moving a final "by ...ing" phrase ahead of a passive clause keeps
// "only" with the affected objects. Never change the displayed source.
function focusedInput(text) {
  const s=comparisonInput(text).replace(
    /(^|[.!?]\s+)Only (?!if\b|when\b|by\b|after\b|before\b|then\b|once\b|through\b|in\b|with\b|under\b|during\b|until\b)([\w+ -]{2,75}?) ((?:are|were|was|is) (?:selected|classified|flagged|identified|marked|detected|counted|included|processed|tested|retained)) by ((?:applying|using|comparing|leveraging|checking|filtering|matching|running|examining) [\w+ -]{2,100})(?=[.;!?]|$)/g,
    '$1By $4, only $2 $3')
  // Attach a purpose clause to its explicit agent. Avoid introducing
  // a tense or subject into descriptions of past or hypothetical events.
  if (!/^We (?:use|evaluate|measure|inspect|assess|analyze|study|consider|collect|reduce|check|identify) [\w -]+ (?:used|exploited|leveraged) by /.test(s) ||
      /\b(?:used to|last|could|might|would|never|not|will|were|was|is|are|be|being|been|gets?|got|often|also|\w+ly)\b/i.test(s)) return s
  const present={used:'use',exploited:'exploit',leveraged:'leverage'}
  return s.replace(/\b(used|exploited|leveraged) by (users|developers|adversaries|attackers|auditors|researchers|analysts|participants|maintainers|applications|apps|operators|vendors|clients|servers) to (?=[a-z]+\b)/,
    (_,verb,subject)=>'that '+subject+' '+present[verb]+' to ')
}

function comparisonRisk(source, result) {
  for (const m of source.matchAll(/\b(\d+(?:\.\d+)?)\s*(%|percentage points?)\s+(higher|more|greater|less|lower)\s+than\b/gi)) {
    const n=m[1].replace('.','\\.')
    const magnitude=new RegExp('(?:^|[^0-9.])'+n+'\\s*'+(m[2]==='%'?'[%％]':'个?百分点'))
    const value=magnitude.exec(result)
    if (!value) return true
    const around=result.slice(Math.max(0,value.index-30),value.index+value[0].length+12)
    const direction=/less|lower/i.test(m[3]) ? /低|少|降|减|下调|缩短/ : /高|多|超出|增|上升|提升|上调/
    if (!direction.test(around) || /(?:不超过|不高于|低于|高于)[^，。；]{1,12}的\s*$/.test(result.slice(Math.max(0,value.index-20),value.index+1))) return true
  }
  return false
}

function localInput(s) {
  s=focusedInput(s)
    .replace(/\b(\d+(?:,\d{3})*) updates of (?=(?:[\w-]+ ){0,3}(?:packages?|libraries|modules?|applications?|tools?|services?|systems?|devices?)\b)/gi,'$1 updates to ')
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+) out (?!of\b)(one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?=(?:datasets?|participants?|users?|models?|experiments?|trials?|samples?|studies)\b)/gi,'$1 of the $2 ')
  // Give the browser explicit grammatical roles. Keep the user's source
  // and protected literals intact, including negation and quantifiers.
  s=s.replace(/\b(declaring|defining|specifying) (a|the) ((?:access |security |authorization |approval )?)(policy|rule) does not (guarantee|ensure) enforcement\b/gi,
      '$1 $2 $3$4 does not $5 that the $4 is enforced')
    .replace(/\b(analysers|analyzers|detectors|scanners|rules|trackers|tools|models|classifiers|methods|tests|checks) (often |sometimes |may |can )?miss (?=(?:cross[- ]|skipped |unseen |subtle |new |known |critical |bugs?\b|defects?\b|cases?\b|changes?\b|errors?\b|vulnerabilit|issues?\b))/gi,
      '$1 $2fail to detect ')
    .replace(/\b(grant|grants|granted|granting) ((?:[\w-]+ ){0,4}(?:users?|models?|agents?|developers?|clients?|applications?|apps?|services?|processes?)(?: \([A-Z][A-Za-z0-9-]{1,14}\))?) access to\b/gi,
      (_,verb,who)=>({grant:'allow',grants:'allows',granted:'allowed',granting:'allowing'}[verb.toLowerCase()])+' '+who+' to access')
    .replace(/\b(flags|checks|guards|hooks|handlers) go unwired or run\b/gi,'$1 are not connected, or they run')
    .replace(/\bflags go unwired\b/gi,'flags are left unconnected')
    .replace(/\b(?:uniformly at random|uniformly randomly)\b/gi,'randomly with equal probability')
    .replace(/\b(attacks?) can be mounted\b/gi,'$1 can be launched')
    .replace(/\bfor replication and generalizability\b/gi,'to assess their reproducibility and generalizability')
    .replace(/\bdependents of (the|this|that|each) (package|library|module|component)\b/gi,'downstream packages that depend on $1 $2')
    .replace(/\b(least|most) (?:frequently )?listed (?=(?:[\w-]+ ){0,3}(?:reasons|challenges|barriers|concerns|responses|problems|issues|options|answers)\b)/gi,'$1 frequently mentioned ')
  // Preserve exact additional counts, conditions and quantifier scope.
  s=s.replace(/\b(?:instruments?|instrumenting) (?:the |our )?((?:application|source|byte|compiled|program) code)\b/gi,
      (phrase,code)=>/ing /i.test(phrase)?'adding instrumentation to '+code:'adds instrumentation to '+code)
    .replace(/\bin the dark about\b/gi,'unaware of')
    .replace(/\b(supply|provide) ((?:\d+(?:\.\d+)?%|\[\d{5,}\]) of (?:(?:[\w-]+|\[\d{5,}\]) ){1,6})with ((?:a|an|the) [\w-]+)(?=\s|[.,;]|$)/gi,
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
  // A single upper-case symbol is significant next to mathematical or
  // type notation. Do not recase articles or ordinary letters in prose.
  if (/\b(?:type|variable|node|object|matrix|vector|label)\s+[A-Z]\b/i.test(original)) {
    for (const [,symbol] of original.matchAll(/\b(?:type|variable|node|object|matrix|vector|label)\s+([B-Z])\b/g)) {
      if (!(new RegExp('\\b'+symbol.toLowerCase()+'\\b')).test(original)) names.set(symbol.toLowerCase(),symbol)
    }
  }
  for (let token of original.match(identifiers) || []) {
    token=token.replace(/\(\)$/,'')
    const key = token.toLowerCase()
    if (!names.has(key)) names.set(key,token)
    else if (names.get(key)!==token) names.set(key,null)
  }
  return translated.replace(/[A-Za-z][\w-]*(?:\.[A-Za-z_]\w*)*/g, t=>names.get(t.toLowerCase())||t)
}

// Compare the value together with its unit. "Mb/s" and "Mbps" are
// equivalent, but a capital B denotes bytes, not bits.
const measuredValue = /(?<![\w.])(\d+(?:[.,]\d+)*)\s?((?:[kKMGTPE]i?)[bB](?:\/s|ps)?|[kKMG]?pps|[kKMGT]?Hz|ms|ns|[μµ]s)(?![A-Za-z0-9_])/g
function measurements(text) {
  return [...text.normalize('NFKC').matchAll(measuredValue)].map(([,number,unit])=>
    number.replace(/,(?=\d{3}(?:,|\.|$))/g,'')+unit.replace(/([bB])ps$/,'$1/s').replace(/^K(?=pps)/,'k')
  ).sort().join('|')
}

function anchors(s) {
  const normal = s.normalize('NFKC').replace(/[–—−]/g,'-').replace(/[【】]/g,c=>c==='【'?'[':']')
  const tokens=normal.match(/\[\s*\d+(?:\s*[,\-、]\s*\d+)*\s*\]|\d+(?:[.,]\d+)*\s?%|\d+\.\d+(?!\d|\.\d)|⟨[\p{L}\d._:-]+⟩/gu)||[]
  return tokens.map(t=>t.replace(/\s+/g,'').replace(/、/g,',')).sort().join('|')
}

function preferNatural(source,result) {
  if (!result || !/\p{Script=Han}/u.test(result) || clipped(source,result)) return false
  if (comparisonRisk(source,result) || anchors(source)!==anchors(result) || measurements(source)!==measurements(result)) return false
  if (/\bpasskeys?\b/i.test(source) && !/通行密钥/.test(result)) return false
  if (/\bunsafe (?:policies|policy)\b/.test(source) && !/\bunsafe\b/.test(result)) return false
  for (const match of source.matchAll(versionLabel)) {
    if (!isVersion(match[0])) continue
    if (result.includes(match[0]+' 个') || result.includes(match[0]+'个') || !result.includes(match[0])) return false
  }
  // Detect untranslated stretches without requiring acronyms to turn Chinese.
  if (/\b(?:[a-z]{2,} ){4,}[a-z]{2,}\b/.test(result) && /\p{Script=Han}/u.test(result)) return false
  if (missingNegation(source,result)) return false
  const cited=[...source.matchAll(/\b([A-Z][a-z]{2,}(?:-[A-Z][a-z]+)?) et al\.(?=\s*\[\s*\d)/g)]
  if (cited.length===1 && !result.includes(cited[0][1])) return false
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
    rust:/\b(?:Rust|rustc|borrow checker|cargo build|unsafe (?:impl|keyword|trait)|FFI)\b/.test(text),
    network:/\b(?:DNS|name server|domain name|recursive resolver|CNAME)\b/i.test(text)
  }
}

function refine(source, result, hints) {
  result=repairTerms(source,result,hints.topics)
  if (/\b(?:interviews?|qualitative|inter[- ]coder|researchers?|open coding|coding scheme)\b/i.test(source) &&
      !/\b(?:jobs?|job seekers?|employers?|candidates?|hiring)\b/i.test(source)) {
    if (/\b(?:interview guide|interview coding|semi-structured interview|interview study|interview transcript)\b/i.test(source)) {
      result=result.replace(/面试指南|面试提纲/g,'访谈提纲').replace(/面试(?=编码|研究|记录)/g,'访谈')
    }
    if (/\btranscripts?\b/i.test(source) && !/\b(?:grade|academic|students?|course|school)\b/i.test(source)) result=result.replaceAll('成绩单','转录稿')
  }
  if (/\b(?:package-level|package manager|npm|software packages?|dependency tree|transitive dependenc\w+)\b/i.test(source) && !/\b(?:shipping|postal|mail|delivery|warehouse|physical package)\b/i.test(source)) {
    result=result.replace(/包裹|包装级/g,m=>m==='包裹'?'软件包':'包级')
    if (/\bhops?\b/i.test(source)) result=result.replace(/跳跃/g,'跳数')
  }
  if (/\b(?:\d+|k)[- ]fold cross[- ]validation\b/i.test(source)) result=result.replace(/(\d+|[kK])\s*倍(?:的)?交叉验证/g,'$1 折交叉验证')
  if (/\bone[- ]hot encod\w*/i.test(source)) result=result.replace(/单一热编码|单热(?:点)?编码/g,'独热编码')
  if (/\bcookies? jar\b/i.test(source) && /\b(?:http|web|browser|tracking|session)\b/i.test(source)) result=result.replace(/饼干罐|曲奇罐/g,'Cookie 存储区')
  if (/\bdata controllers?\b/i.test(source) && /\b(?:privacy|personal|consent|protection|GDPR|minimization)\b/i.test(source)) result=result.replaceAll('数据控制器','数据控制者')
  if (/\bprepared statements?\b/i.test(source) && /\b(?:SQL|query|database|injection)\b/i.test(source)) result=result.replaceAll('准备好的语句','预编译语句')
  if (/\bvantage points?\b/i.test(source) && /\b(?:network|DNS|vulnerabilit\w+|updates?|monitoring|observations?|measurement)\b/i.test(source)) result=result.replaceAll('有利位置','观测点')
  if (/\b(?:memory|pointer|alias|mutable|Rust|ownership|lifetime|temporal safety|heap|allocated)\w*\b/i.test(source)) {
    if (/\b(?:multiple|double) drops?\b/i.test(source)) result=result.replace(/多次下降|多个下降/g,'多次释放')
    if (/\b(?:stack memory|stack (?:or|and) heap)\b/i.test(source)) result=result.replace(/堆栈内存/g,'栈内存')
    if (/\b(?:deallocat\w+|freed)\b/i.test(source)) result=result.replace(/解除(?:分配)?后使用/g,'释放后使用')
    if (/\b(?:pointer|dereferenc\w*)\b/i.test(source)) result=result.replace(/指针取消引用/g,'指针解引用')
  }
  if (/\b(?:models?|classification|feature|detection|training|classifier|machine learning)\b/i.test(source)) {
    if (/\bfeatures?\b/i.test(source)) result=result.replace(/要素类/g,'特征类别')
    if (/\bepochs?\b/i.test(source)) result=result.replace(/\bepochs?\b/gi,'训练轮次').replaceAll('纪元','训练轮次')
  }
  for (const [en,[from,to]] of Object.entries(natural)) {
    if (source.toLowerCase().includes(en)) result = result.replaceAll(from,to)
  }
  if (/\bAI agents?\b/i.test(source)) result = result.replace(/AI ?代理/g,'AI 智能体').replace(/人工智能代理/g,'人工智能体')
  if (/\binjection vulnerabilit(?:y|ies)\b/i.test(source)) result=result.replace(/注射漏洞/g,'注入漏洞')
  if (/\bvulnerable\b/i.test(source) && /\b(?:libraries|software|packages?|code|modules?)\b/i.test(source)) {
    result=result.replace(/弱势(?=(?:和恶意|或恶意)?代码)/g,'存在漏洞的')
  }
  if (/\blarge language models?\b/i.test(source)) result=result.replace(/大型语言模型/g,'大语言模型')
  if (/\bshell commands?\b/i.test(source)) result=result.replace(/外壳命令|壳命令/g,'Shell 命令')
  if (/\bhuman[- ]in[- ]the[- ]loop\b/i.test(source)) {
    result=result.replace(/人工循环|人在循环中|人类在环路中/g,'人在回路')
    if (/\bhuman[- ]in[- ]the[- ]loop(?: \(HITL\))? approval\b/i.test(source)) {
      result=result.replace(/人在回路\s*([（(]HITL[）)])?\s*(?:批准|审批)/g,(_,tag)=>'人工审批'+(tag?'（HITL）':''))
    }
  }
  if (/\bgeneralizability\b/i.test(source)) result=result.replace(/普遍性/g,'可推广性')
  if (/\b(?:research|experiment|approaches|study|generalizability)\b/i.test(source) && /\breplication\b/i.test(source) &&
      !/\b(?:database|data|storage|state|server|file) replication\b/i.test(source)) result=result.replace(/可重复性/g,'可复现性')
  if (/\b(?:approvals?|authori[sz]ation|enforcement|access control)\b/i.test(source)) {
    if (/\bapproval (?:flags?|checks?|polic(?:y|ies)|rules?|requests?)\b/i.test(source)) result=result.replace(/批准(?=标志|标记|检查|政策|策略|规则|请求)/g,'审批')
    result=result.replace(/审批政策/g,'审批策略')
    if (/\bflags? (?:go|goes) unwired\b/i.test(source)) {
      result=result.replace(/(标志|标记)(?:保持|仍然)?未连接/g,'$1未接入')
        .replace(/(标志|标记)未接入，或在执行后运行/g,'$1未接入，或在执行后才生效')
    }
  }
  if (/\bsilently allow(?:s)? failed checks?\b/i.test(source)) result=result.replace(/静默允许失败的?检查/g,'在检查失败时仍静默放行')
  if (/\bcross[- ]file\b/i.test(source)) result=result.replace(/(?:Cross[- ]|交叉|跨[- ])文件/gi,'跨文件')
  if (/\b(?:trackers?|analyzers?|detectors?|rules?|scanners?)\b/i.test(source) && /\bmiss(?:es)?\b/i.test(source)) {
    result=result.replace(/(?:错过了?|漏掉了?)跳过的?检查/g,'无法发现被跳过的检查').replace(/\bMiss\s+(?=跨文件)/gi,'无法发现')
  }
  if (/\bmulti[- ]turn\b/i.test(source) && /\b(?:state|approval|agents?|LLMs?|session|dialogue|conversation)\b/i.test(source)) result=result.replace(/多回合/g,'多轮')
  if (/\b(?:updates|downloads|installations|invocations) of\b/i.test(source)) {
    result=result.replace(/(\d+)\s*个(?=更新|下载|安装|调用)/g,'$1 次')
  }
  if (/\bLLMs\b/.test(source)) result = result.replace(/\bLLMS\b/g,'LLMs')
  if (/\bapproval rules?\b/i.test(source)) result = result.replaceAll('批准规则','审批规则')
  if (/\bon every path\b/i.test(source)) result = result.replaceAll('每条道路','每条路径')
  if (/\banaly[sz]er\b/i.test(source)) result = result.replaceAll('分析仪','分析器')
  if (/\bdetector\b/i.test(source)) result = result.replaceAll('探测器','检测器')
  if (/\b(?:access|security|authorization|fallback) polic(?:y|ies)\b/i.test(source)) result = result.replace(/(访问|安全|授权|回退|后备)政策/g,'$1策略')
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
    if (/\bfeatures?\b/i.test(source) && !/\b(?:product|browser|security|usability|application|software|user-facing|app|new) features?\b|\bfunctionality\b/i.test(source)) result = result.replace(/功能|特色/g,'特征')
    if (/\bsamples?\b/i.test(source)) result = result.replaceAll('样品','样本')
    if (/\bclass(?:es)?\b/i.test(source)) result = result.replace(/班级|课程/g,'类别')
    if (/\bfamil(?:y|ies)\b/i.test(source) && /\b(?:malware|malicious|classification|binary|grayware|viruses)\b/i.test(source) && !/\b(?:family members?|households?|relatives|parents?|children|siblings?)\b/i.test(source)) result = result.replace(/家庭|家人/g,'家族')
  }
  if (/\b(?:binary|malware|executable|unpack\w*|packer|obfuscat\w*|feature importance)\b/i.test(source) && !/\b(?:boxes|delivery|shipping|cargo|images?|tensor|compression)\b/i.test(source)) {
    if (/\bpacking\b/i.test(source)) result = result.replaceAll('包装','加壳')
    if (/\bbinary and \w+ classification\b/i.test(source)) result=result.replaceAll('二进制和','二分类和')
  }
  if (/\b(?:docker|container|virtual machine|firmware|disk|OS|boot|operating system) images?\b/i.test(source)) result=result.replace(/(Docker|容器|虚拟机|固件|磁盘|系统|操作系统|启动)\s*图像/gi,'$1镜像')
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
  result=result.replace(/显着(?=性|差异|提高|降低|影响|地)/g,'显著')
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
    result=result.replace(/(?:不安全的?|非安全的?)\s*Rust/g,'unsafe Rust').replace(/不安全(?:的)?关键字/g,'unsafe 关键字')
    if (/\bfunctions?\b/i.test(source)) result=result.replace(/([“"]?(?:unsafe|不安全)[”"]?)\s*功能/g,'$1 函数')
    result=result.replace(/板条箱|木箱/g,'crate')
    if (/\bunsafe\b/.test(source)) result=result.replace(/不安全(?:的)?(?=代码|块|函数|策略|政策|操作)/g,' unsafe ').replace(/unsafe 政策/g,'unsafe 代码使用规范').trim()
  }
  if (/\b(?:instrumentation|instrumented)\b/i.test(source) &&
      /\b(?:API|code|program|runtime|compiler|method|trace|tracing|test pages?|JavaScript|bytecode|binary|kernel|software|hook|browser|execution|library|build|static analysis|dynamic analysis)\b/i.test(source) &&
      !/\b(?:laboratory|scientific instruments?|musical|medical|optical|sensors?|measurement equipment)\b/i.test(source)) {
    result=result.replace(/(?:仪器仪表|仪表化|仪器化|仪器)(?!设备|测量|制造)/g,'插桩')
  }
  if (/\bfunction[-‐‑– ]level\b/i.test(source) && /\b(?:code|library|functions?|static|dynamic|analysis|software|package|call|dependenc\w+|patch|vulnerab\w+)\b/i.test(source)) {
    result=result.replace(/(?:职能|功能)(?:层面|级别|级)/g,'函数级')
  }
  if (/\b(?:malware|backdoor|trojan|poisoning|classifier|antivirus)\b/i.test(source) &&
      /\bfamily[-‐‑– ]targeted\b/i.test(source) && !/\b(?:households?|parents?|children|family members?)\b/i.test(source)) {
    result=result.replace(/(?:家庭|家族)\s*[-‐‑–]?\s*(?:定向|目标)(?=攻击)/g,'家族定向')
      .replace(/家庭目标|针对家庭的/g,'针对特定家族的').replaceAll('家庭攻击','家族定向攻击')
  }
  if (/\bexfiltration\b/i.test(source) && /\b(?:data|dns|detection|network|attack|malware|traffic|information|sensitive|protocol)\b/i.test(source)) {
    result=result.replace(/(?:数据)?渗出/g,'数据外传')
  }
  if (/\bground[-‐‑– ]truth\b/i.test(source) &&
      /\b(?:training|samples?|classification|classifier|labels?|evaluation|benchmarks?|datasets?|detector|annotation|accuracy|validation)\b/i.test(source)) {
    result=result.replace(/地面实况|地面真相|地面真实情况|基本事实/g,'真实标注')
  }
  if (/\b(?:malware|antivirus|classifier|training|labels?|backdoor|neural network|dataset|model accuracy)\b/i.test(source)) {
    if (/\b(?:training|trained)\b/i.test(source) && !/\b(?:user|participant|employee|staff|security awareness) training\b/i.test(source)) {
      result=result.replace(/模型培训|对模型进行培训/g,'模型训练').replace(/培训(?=集|样本|数据|模型|过程|轮次|阶段)/g,'训练')
    }
    if (/\b(?:poisoning|poisoned)\b/i.test(source)) result=result.replace(/(数据|模型)中毒/g,'$1投毒').replace(/中毒(?=率|样本|模型)/g,'投毒')
  }
  if (/\b(?:packages?|dependencies|library|binaries|binary|vulnerabilit\w+|source code|firmware)\b/i.test(source)) {
    if (/\b(?:vulnerable code|vulnerable version|vulnerable package|vulnerable library)\b/i.test(source)) {
      result=result.replace(/(?:易受攻击|脆弱)的(?=代码|版本|软件包|库)/g,'存在漏洞的')
    }
    if (/\b(?:patched|unpatched|patching|patches)\b/i.test(source)) result=result.replace(/修补程序补丁/g,'补丁').replace(/贴片(?=程序|管理|版本)/g,'补丁')
  }
  if (/\b(?:trigger|model|network|training|classifier)\w*\b/i.test(source) && /\bpoisoned\b/i.test(source)) result=result.replace(/因(.{1,18})而投毒/g,'因$1而被投毒')
  if (/\b(?:undetected|unnoticed)\s+until\b/i.test(source)) result=result.replace(/直到([^。；]{1,70})之前才被/g,'直到$1才被')
  // In 'provide N% of X with Y', N% quantifies X, not Y.
  const share=source.match(/\b(?:supply|provide) (\d+(?:\.\d+)?%) of [\w -]+ with (?:a|an|the) \w+/i)
  if (share) {
    result=result.replace(/提供([\u4e00-\u9fff]{2,26})的\s*(\d+(?:\.\d+)?%)\s*的?([\u4e00-\u9fff]{1,8})(?=[。；，]|$)/g,
      (whole,recipient,rate,object)=>rate===share[1] ? '为 '+rate+' 的'+recipient+'提供'+object : whole)
  }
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
const droppedTail = (src,dst) =>
  /[:：]\s*[“‘"']?\s*$/u.test(dst) && /:\s*[“‘"']?[^:]{18,}$/u.test(src.trim())
const clipped = (src,dst) => {
  if (droppedTail(src,dst)) return true
  const words = src.match(/[a-zA-Z]{2,}/g)?.length || 0
  const han = dst.match(/\p{Script=Han}/gu)?.length || 0
  return words >= 12 && han < words*0.55 && dst.length < src.length*0.40
}

const retryFlags=new Set([
  '数字或百分比','数值与单位','否定条件','目的与困难的关系','必要条件','部分与全部的区别',
  '相对增幅、降幅或百分点','否定的适用范围','仅限的对象','不确定性','保护对象与威胁的关系',
  '缺乏证据与证明不存在的区别','统计显著性','能否排除','全称否定与部分否定',
  '相关性与因果关系','起始值与最终值','变化幅度与最终值','上下限方向','百分比与百分点'
])

function parts(text, limit = 650, local = true, source = 'en', target = 'zh', technical = true, topics, wholeSentences = false) {
  const useTerms = local && technical && source === 'en' && target === 'zh'
  const hints = useTerms ? {...subjectHints(text),topics} : null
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
    // A cited surname may also be an ordinary English word.
    masked=masked.replace(/\b([A-Z][a-z]{2,}(?:-[A-Z][a-z]+)?) et al\.(?=\s*\[\d{5,}\])/g,
      (phrase,name)=>mask(phrase,name+' 等人'))
    // Preserve the website in prose even if the same passage also mentions a stack overflow.
    if (/\b(?:on|from|visit\w*|use[ds]?|using|via|to|consult\w*|or|as) Stack Overflow\b|\b(?:participants?|developers?|forums?|posts?|questions?|answers?|documentation|website)\b/i.test(text)) {
      masked=masked.replace(/\bStack Overflow\b/g,name=>mask(name,name))
    }
    // A cited product after a vendor possessive can contain ordinary
    // words. Do not protect prose such as “the vendor's latest [revision]”.
    masked=masked.replace(/\b([A-Z][A-Za-z0-9]+[’']s )([A-Za-z][\w.-]*(?: [\w.-]+){0,2})(?= \[\d{5,}\] (?:runtimes?|SDKs?|frameworks?|compilers?|libraries|library|toolkits?)\b)/g,
      (_,vendor,name)=>vendor+mask(name,name))
    // Lowercase package identifiers are easily read as common nouns.
    if (topics?.ecosystem || /\b(?:npm|PyPI|software packages?)\b/i.test(text)) {
      masked=masked.replace(/\b[a-z][a-z\d]+(?:-[a-z\d]+)+\b(?= (?:incident|(?:has|had) (?:a|an) (?:reach|dependency|version|popularity|vulnerability)|was (?:updated|removed|deprecated|published)|version \d))/g,
        name=>lookupTerm(name) || /^(?:third-party|well-known|open-source|real-world|high-profile|cross-site|supply-chain|security-related|large-scale)$/.test(name) ? name : mask(name,name))
    }
    // Keep labels and multi-part proper names intact through both passes.
    masked=masked.replace(/\b(?:[A-Z][a-z]+-){2,}[A-Z][a-z]+\b|\b[A-Z]\d{2,4}\s*\([A-Z][a-z]+,\s*[A-Z][a-z]+(?: [A-Z][a-z]+)?\)/g,
      token=>lookupTerm(token) ? token : mask(token,token))
  }
  if (useTerms && /\b(?:software|tool|toolkit|library|framework|release|project)\b/i.test(text)) {
    masked=masked.replace(/[“"]([A-Z][\w -]{2,50})[”"](?= \[\d{5,}\])/g,label=>mask(label,label))
  }
  const protectedCount=saved.length
  if (useTerms) {
    if (/\b(?:precision|PRC|ROC|FPR|F1|AUC)\b/.test(text) && !/\brecall (?:that|how|from)\b/i.test(text)) {
      masked=masked.replace(/\bRecall(?= [A-Z])/g,s=>mask(s,'召回率'))
    }
    if (!hints.rust) masked=masked.replace(/\bunsafe(?= (?:policies|policy)\b)/g,t=>mask(t,t))
    if (hints.rust) masked = masked.replace(/\bunsafe\b(?=\s+(?:polic(?:y|ies)|code|blocks?|impl|functions?|traits?))/g,t=>mask(t,t))
    masked = masked.replace(/⟨[\p{L}\d._:-]{1,32}⟩|(?<![\w\[])\d+(?:[.,]\d+)*\s?%/g,part=>mask(part,part))
    masked = masked.replace(measuredValue,part=>mask(part,part))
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
  function sentenceSpans(paragraph) {
    // ICU can put a sentence boundary directly after the opening '['
    // in member access such as obj.[10001]. Never split an internal marker.
    const spans = []
    for (const {segment} of sentences.segment(paragraph.replace(/\s+/g,' '))) {
      const previous=spans.at(-1)||''
      const abbreviation=source==='en' && /\b(?:e\.g|i\.e|Fig|Figs|Sec|Sect|Eq|Eqs|App|Alg|Dr|Prof|vs|cf|No)\.\s*$/i.test(previous)
      if (abbreviation || (/\[\d*$/.test(previous) && /^\d*\]/.test(segment))) spans[spans.length-1]+=segment
      else spans.push(segment)
    }
    return spans
  }
  for (const paragraph of masked.split(/\n\s*\n/)) {
    const spans=sentenceSpans(paragraph)
    for (let segment of spans) {
      if (chunk.length + segment.length > limit) flush()
      // Keep the usual short blocks. Give one unusually long sentence
      // space of its own instead of sending a trailing clause separately.
      if (wholeSentences && segment.length>limit && segment.length<=1200) {
        chunk=segment
        flush()
        continue
      }
      while (segment.length > limit) {
        let n = segment.lastIndexOf(' ', limit)
        if (source==='en') {
          const prefix=segment.slice(0,limit+1)
          const boundary=Math.max(prefix.lastIndexOf('; '),prefix.lastIndexOf(': '),prefix.lastIndexOf(', '))
          if (boundary>=limit/2) n=boundary+1
        }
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
      const value = lookupTerm(phrase) || await engine.translate(phrase)
      if (!value) return chinese
      fields.push(restoreNames(phrase,value.trim().replace(/[。.]+$/,'')))
    }
    return (prefix[m[1]?.toLowerCase()]||'')+fields[0]+'都无法保护'+fields[1]+'免受'+fields[2]+'的影响。'
  }
  return blocks.map(input => ({
    input, original:restore(input, false), notation:useTerms && isDerivation(restore(input,false)),
    async translate(engine) {
      const original = restore(input,false)
      const heading = useTerms && (academicHeading(original) || lookupTerm(original))
      if (heading) return heading
      if (useTerms && isDerivation(original)) return original
      if (!/\p{L}/u.test(input)) return tidy(restore(input))
      const ids = s => [...s.matchAll(marker)].map(m=>m[1]).sort().join(',')
      const units=useTerms && /[.!?]\s/.test(input) ? sentenceSpans(input).map(s=>s.trim()).filter(Boolean) : []
      const canSplit=units.length>1 && units.length<=6 && units.every(s=>/[a-z]{2,}/i.test(s))
      // Totals can balance even when two results trade numbers or a
      // negation moves to a different sentence. Check matched sentences
      // in order. Legitimate joins and splits do not require 1:1 alignment.
      function misplaced(whole) {
        const translated=[...new Intl.Segmenter('zh',{granularity:'sentence'}).segment(whole)]
        if (translated.length!==units.length) {
          return translated.length<units.length && whole.length<input.length*0.23
        }
        return units.some((unit,i)=>{
          const flags=review(restore(unit,false),translated[i].segment)
          return flags.some(flag=>retryFlags.has(flag))
        })
      }
      async function checkedNative(zh) {
        if (canSplit && misplaced(zh)) {
          const lines=[]
          for (const unit of units) {
            const en=restore(unit,false)
            for (const part of parts(en,limit,true,source,target,technical,topics)) {
              lines.push(await part.translate({translate:s=>engine.translate(s)}))
            }
          }
          return lines.join('')
        }
        return guardRoles(original,zh,engine)
      }
      // Give the local translation model natural syntax and a glossary,
      // not the Chrome engine's rewritten prose or its noun placeholders.
      // Retry with protected identifiers only if the first pass lost anchors.
      if (engine.localModel && local && source==='en' && target==='zh' && !tableDivider(original)) {
        let attempted
        for (const strict of [false,true]) {
          const prompt=input.replace(marker,(token,i)=>{
            const index=i-10001
            const pair=saved[index]
            if (!pair || index<protectedCount || (strict && pair[0]===pair[1])) return token
            return pair[0]
          })
          if (!/[a-z]{2,}/i.test(prompt) || prompt.length>2400 || /<\|[^<>]*\|>/.test(prompt)) break
          if (attempted===prompt) break
          attempted=prompt
          const raw=await engine.localModel(comparisonInput(prompt),topics)
          if (!raw) break
          if (ids(prompt)!==ids(raw)) continue
          // Rejoin soft identifiers for word sense checks after a retry.
          // Leave TeX, code, URLs and citations outside all replacements.
          const unpin=s=>s.replace(marker,(token,i)=>i-10001>=protectedCount ? saved[i-10001]?.[0] ?? token : token)
          const prose=unpin(prompt)
          const translated=restoreNames(prose,unpin(raw.trim()))
          const text=useTerms ? repairTerms(prose,translated,topics) : translated
          const result=tidy(restore(text))
          if (!/\p{Script=Han}/u.test(result) || clipped(original,result) || /([^\s]{8,50})\1{3}/u.test(text)) continue
          if (anchors(original)!==anchors(result)) continue
          if (review(original,result).some(flag=>flag==='数字或百分比'||flag==='数值与单位'||flag==='否定条件'||flag==='目的与困难的关系' || flag==='必要条件' || flag==='部分与全部的区别' || flag==='相对增幅、降幅或百分点' || flag==='否定的适用范围')) continue
          if ((original.match(identifiers)||[]).some(name=>
            /[a-z][A-Z]|_\w|\w\(\)|[A-Z]\d/.test(name) && !result.includes(name) &&
            !(name.endsWith('s') && result.includes(name.slice(0,-1))))) continue
          return result
        }
        engine.fallback()
      }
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
      const finish = s => {
        if (!useTerms) return tidy(s)
        let text=tidy(refine(original,restoreNames(original,s),hints))
        if (/;\s*and\b/i.test(original)) text=text.replace(/；和(?=多轮|此外|最后|另一)/g,'；')
        if (/\b(?:argument|caller|user|session) binding\b/i.test(original)) {
          text=text.replace(/(存储|记录)省略(调用者或参数|调用者|参数|用户|会话)绑定/g,'$1未绑定$2')
        }
        return text
      }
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
            if (preferNatural(original,direct)) return checkedNative(direct)
          }
        }
      }
      // Do not let the free-prose pass undo a literal kept for display.
      const named=useTerms && [...input.matchAll(marker)].some(([,i])=>{
        const literal=saved[i-10001]?.[0]||''
        return i-10001<protectedCount && /^(?:Stack Overflow|[a-z][a-z\d]+(?:-[a-z\d]+)+)$/.test(literal)
      })
      if (useTerms && !named && input!==original && original.length>=19 && original.length<=900 && !hard.test(original) && /[a-z]{3,}/.test(original)) {
        const direct = finish(await engine.translate(localInput(original)))
        if (preferNatural(original,direct)) return checkedNative(direct.replace(/\[[\d\s、,–-]+\]/g, r=>r.replaceAll('、',', ')))
      }
      const result = await engine.translate(useTerms ? localInput(input) : input)
      if (ids(input) === ids(result) && (!useTerms || !clipped(input,result))) return checkedNative(finish(restore(result)))
      if (!local) throw Error('精译中的公式或引用标记不完整，请缩小选区，或使用本机翻译。')
      // Recover on smaller units first. Only fall back to disconnected
      // phrases if no intact sentence or clause can be recovered.
      if (useTerms && (original.length > 80 || droppedTail(original,result)) && !/[`$\\]/.test(original)) {
        const pieces = original.split(/(?<=[.!?;:])\s+(?=[A-Za-z0-9“‘"'])/)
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

// Keep grammatical relations separate from the numeric inventory. Seeing
// both values somewhere in a sentence is not evidence that they agree.
function relationRisks(source,result) {
  const flags=[]
  const s=source.normalize('NFKC'),zh=result.normalize('NFKC')
  const simple=!/[.!?]\s+[A-Z]/.test(s)
  if (simple && /\b(?:no evidence (?:that|of|for)|(?:did|do|does) not (?:find|observe) (?:any )?(?:evidence|support))\b/i.test(s) &&
      !/证据|依据|迹象|未见|未发现|未能|尚未|没有发现|(?:无法|不能|不足以|未)(?:证实|证明|支持|断定)/.test(zh)) flags.push('缺乏证据与证明不存在的区别')
  if (simple && /\b(?:was|were|is|are) not (?:statistically )?significant\b|\bno (?:statistically )?significant (?:differences?|effects?|association|change|impact)\b/i.test(s) &&
      !/显著|统计(?:学)?意义/.test(zh)) flags.push('统计显著性')
  if (simple && /\b(?:cannot|could not|can['’]t|couldn['’]t|can not) (?:entirely |completely |yet )?rule out\b/i.test(s) &&
      /(?:可以|能够|足以|完全|已经|已)排除/.test(zh) && !/不|未|无法|难以|没/.test(zh)) flags.push('能否排除')
  if (simple && /\b(?:none of|neither of)\b/i.test(s) &&
      /并非所有|并非都|不全是|不一定都|不是所有/.test(zh)) flags.push('全称否定与部分否定')
  if (simple && /\b(?:correlat\w*|associat\w*)\b/i.test(s) && !/\b(?:caus\w*|lead\w* to|result\w* in|contribut\w* to|due to|induc\w*|attribut\w*|because)\b/i.test(s) &&
      /(?:导致|造成|引起)了/.test(zh) && !/相关|关联/.test(zh)) flags.push('相关性与因果关系')

  // Check an explicit bound only where its value occurs once. A second
  // occurrence may refer to another group with a different threshold.
  const bounds=/\b(at least|(?:no|not) (?:lower|less|fewer) than|at most|(?:no|not) (?:higher|more|greater) than|(?:more|greater|higher|fewer|less|lower) than) (\d+(?:\.\d+)?%?)(?!\d|%|\.\d)/gi
  for (const [,op,n] of s.matchAll(bounds)) {
    const number=n.replace('.','\\.')
    if (zh.match(new RegExp('(?<![\\d.])'+number+'(?!\\d|%|\\.\\d)','g'))?.length!==1) continue
    const m=zh.match(new RegExp('(不低于|不小于|不少于|至少|最少|不高于|不大于|不超过|不多于|最多|至多|低于|少于|小于|超过|高于|大于|[≥≤<>])\\s*'+number+'(?!\\d|%|\\.\\d)'))
    if (!m) continue
    const higher=/^(?:at least|(?:no|not) (?:lower|less|fewer)|more|greater|higher)/i.test(op)
    if (higher!==/^(?:不低于|不小于|不少于|至少|最少|超过|高于|大于|[≥>])$/.test(m[1])) {
      flags.push('上下限方向')
      break
    }
  }
  if (/\bpercentage points?\b/i.test(s) && !/百分点|\bpp\b/i.test(zh)) flags.push('百分比与百分点')


  // Require distinct values and an explicit, local conflict. A correct
  // translation can change the order of clauses or omit “respectively”.
  for (const [,a,b] of s.matchAll(/\bfrom (\d+(?:\.\d+)?%?) to (\d+(?:\.\d+)?%?)(?=$|[^\d%])/gi)) {
    if (a===b || s.match(/\bfrom [\d.]+%? to [\d.]+%?/gi).length>1) continue
    const reversed=new RegExp('(?:从|由)\\s*'+b.replace('.','\\.')+'\\s*(?:升|增|增长|上升|增加|提高|提升|降低|降|下降|减少|减|变|变化|变动|调整)?(?:到|至|为)\\s*'+a.replace('.','\\.')+'(?![\\d.%])')
    if (reversed.test(zh)) flags.push('起始值与最终值')
  }
  for (const [,direction,prep,number] of s.matchAll(/\b(increas\w*|decreas\w*|reduc\w*|rais\w*|rose|fell|drop\w*|declin\w*|grew|improv\w*) (?:\w+ )?(by|to) (\d+(?:\.\d+)?)%/gi)) {
    if (zh.match(new RegExp('(?<![\\d.])'+number.replace('.','\\.')+'\\s*%','g'))?.length!==1) continue
    const level=prep.toLowerCase()==='to'
    const wrong=level?'了|幅度为|幅为':'到|至|为'
    const magnitude='\\s*'+number.replace('.','\\.')+'\\s*%'
    const down=/^(?:decreas|reduc|fell|drop|declin)/i.test(direction)
    const up='增长|上升|增加|提高|提升|升高|升|增', lower='减少|下降|降低|缩减|下跌|降|减'
    const verb=down?lower:up, opposite=down?up:lower
    if (new RegExp('(?:'+verb+')(?:'+wrong+')'+magnitude+'|(?:'+opposite+')(?:至|到|为|了)?'+magnitude).test(zh)) {
      flags.push('变化幅度与最终值')
      break
    }
  }
  return flags
}


// Conservative signals for manual review, never rewrite numbers or polarity.
function review(source, result, from = 'en', to = 'zh') {
  const flags = []
  // Compare magnitudes in base units without rewriting either sentence.
  const powers={thousand:3,million:6,billion:9,trillion:12,千:3,万:4,亿:8,万亿:12}
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const values = s => s.normalize('NFKC')
    .replace(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?(?=\s+(?:(?:[12]?\d|3[01])(?:st|nd|rd|th)?(?:\s+of|,)?\s+)?(?:19|20)\d{2}\b)/g,
      (_,m)=>String(months.indexOf(m.slice(0,3))+1))
    .replace(ordinalFraction,'1/$1 of ').replace(/(\d+)\s*分之\s*[一1]/g,'1/$1')
    .replace(/[–—−]/g,'-').replace(/(?<=[\d%])-(?=\d)/g,' ')
    .replace(/\b(top|bottom|rank|level|phase|type|stage|version|step|case|group|part|figure|table)-(?=\d+\b)/gi,'$1 ')
    .replace(/(?<![零一二三四五六七八九十百千万两])([一二三四五六七八九两])(?=维)/g,
      (s,n)=>/\b\d[- ]?dimensional\b|\b\dD\b/i.test(source) ? String(n==='两'?2:'零一二三四五六七八九'.indexOf(n)) : s)
    .replace(/(\d+(?:\.\d+)?)([KMB])(?=\s+(?:users?|downloads?|records?|samples?|devices?|requests?|visits?|accounts?|entries|participants?|websites?|events?|MAU|DAU|IPs?|packets?|addresses|installations?)\b)/g,
      (_,n,u)=>String(Number(n+'e'+({K:3,M:6,B:9})[u])))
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
  if (measurements(source)!==measurements(result)) flags.push('数值与单位')
  if (from !== 'en' || !to.startsWith('zh')) return flags
  flags.push(...relationRisks(source,result))
  if (/\bbetween\s+and\b|\[\d+\s*,\s*(?:App|Sec|Fig|Eq|Ch|pp?)\.\s*$/i.test(source) ||
      /\b(?:function|maps|problem|vector|set|formula|space)\b/i.test(source) && /,\s*[,)]/.test(source)) flags.push('原文可能缺失的词或符号')
  if (/\bunsafe (?:policies|policy|block|function|impl|trait)\b/i.test(source) && !/\bunsafe\b/i.test(result)) flags.push('unsafe 的具体含义')
  if (/\b(?:cannot|not|none)\b.*\bprotect\b.+\b(?:from|against)\b/i.test(source) && !/抵御|免受|防止|防范|防御.+(?:对|针对)/.test(result)) flags.push('保护对象与威胁的关系')
  if (/\b(?:supply|provide)\s+\d+(?:\.\d+)?% of\b/i.test(source) && !/\d+(?:\.\d+)?%\s*的?(?:受影响|目标|设备|用户|样本|参与)/.test(result)) flags.push('百分比对应的对象')
  if (comparisonRisk(source,result)) flags.push('相对增幅、降幅或百分点')
  if (clipped(source,result)) flags.push('可能漏译的内容')
  if (missingNegation(source,result)) flags.push('否定条件')
  if (/\b(?:may|might|could|possibly|potentially)\b/i.test(source) && /\b(?:always|definitely|certainly)\b/i.test(source)===false &&
      /一定会|肯定会|必然会|必定/.test(result)) flags.push('不确定性')
  if (/\bonly(?:\s+[\w'-]+){0,9}\s+if\b/i.test(source) && !/只有|唯有|仅当|才|仅在|仅限|前提|必须|除非/.test(result)) flags.push('必要条件')
  if (/\bnot (?:all|every)\b/i.test(source) && /(?:都不|全不|均未|均不)/.test(result) && !/并非|不全|不都|未必|不是每/.test(result)) flags.push('部分与全部的区别')
  if (/\b(?:did not|do not|never|failed to) (?:find|observe|show|detect|identify|see)\b.*\b(?:suggest\w*|indicat\w*|show\w*)\b/i.test(source) &&
      /(?:未|没)[^。]{1,45}[，,](?:这)?(?:表明|说明|意味着|显示)(?!不|未|没|并不)/.test(result)) flags.push('否定的适用范围')
  if (/\bonly (?!if\b|by\b|when\b|through\b)[^.,;!?]{1,84}\b(?:are|is|was|were) (?:classified|marked|identified|selected|treated|included|detected|counted|tested|considered|allowed|retained)\b/i.test(source) &&
      /(?:只|仅|只有|仅仅)通过|仅(?:仅)?使用[^。]{0,24}就/.test(result)) flags.push('仅限的对象')
  if (/\bpasskeys?\b/i.test(source) && !/通行密钥|passkey/i.test(result)) flags.push('通行密钥与密码')
  if (/\b(?:gaps?|barriers?|challenges?|obstacles?|difficulties) (?:remain |persist )?(?:to|in) \w+/i.test(source) && /(?:缺口|障碍|困难|挑战)[，,]\s*以(?:便|防|阻|实|达)/.test(result)) flags.push('目的与困难的关系')
  if (/\boutside\b/i.test(source) && /不在[^。；]*之外/.test(result)) flags.push('适用范围')
  return flags
}

if (typeof module !== 'undefined') module.exports = {parts, damagedRelation, documentTopics, cleanPDF, review, terms, lookupTerm, termMatches, acronyms}
