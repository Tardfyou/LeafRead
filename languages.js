// Shared by the reader, extension popup and service worker.
const languageNames = {
  zh:'简体中文','zh-Hant':'繁體中文',en:'英语',ja:'日语',ko:'韩语',fr:'法语',
  de:'德语',es:'西班牙语',pt:'葡萄牙语',it:'意大利语',ru:'俄语',ar:'阿拉伯语',
  nl:'荷兰语',sv:'瑞典语',no:'挪威语',da:'丹麦语',fi:'芬兰语',pl:'波兰语',
  uk:'乌克兰语',cs:'捷克语',sk:'斯洛伐克语',sl:'斯洛文尼亚语',hr:'克罗地亚语',
  bg:'保加利亚语',ro:'罗马尼亚语',hu:'匈牙利语',lt:'立陶宛语',el:'希腊语',
  tr:'土耳其语',he:'希伯来语',hi:'印地语',bn:'孟加拉语',kn:'卡纳达语',
  mr:'马拉地语',ta:'泰米尔语',te:'泰卢固语',vi:'越南语',th:'泰语',id:'印尼语'
}

function languageOptions(select, automatic = false) {
  if (automatic) select.add(new Option('自动识别','auto'))
  for (const [code,name] of Object.entries(languageNames)) select.add(new Option(name, code))
}

function canonical(code) {
  if (!code || typeof code !== 'string') return ''
  if (/^zh[-_](?:hant|tw|hk|mo)\b/i.test(code)) return 'zh-Hant'
  const base = code.toLowerCase().split(/[-_]/)[0]
  if (base === 'nb' || base === 'nn') return 'no'
  if (base === 'iw') return 'he'
  return Object.hasOwn(languageNames,base) ? base : ''
}

let detector, checked = false
async function classify(sample) {
  // Chrome's compact extension detector also works if the separate model
  // hasn't finished downloading or is disabled by the site's policy.
  if (globalThis.LanguageDetector) {
    try {
      if (!checked) {
        checked = true
        if (await LanguageDetector.availability() === 'available') detector = await LanguageDetector.create()
      }
      if (detector) {
        const [first] = await detector.detect(sample)
        if (first?.confidence >= 0.68 && first.detectedLanguage !== 'und') {
          return {code:first.detectedLanguage, strong:first.confidence >= 0.9}
        }
      }
    } catch { detector = null }
  }
  try {
    const r = await chrome.i18n.detectLanguage(sample)
    const top = r.languages[0]
    if (top && top.percentage >= 55) return {code:top.language, strong:r.isReliable}
  } catch { /* Manual choice is available in the panel. */ }
  return {}
}

// Figure glyphs, author lists and numeric tables can dominate the first
// screen of a paper. Detect from running text across the selection instead.
function proseSample(input) {
  const text = input.slice(0,24000).replace(/[\u0000-\u001f\u007f-\u009f]/g,' ')
    .replace(/https?:\/\/\S+|[\w.-]+@[\w.-]+|\\[a-zA-Z]+\*?(?:\{[^{}]*\})?|\$[^$\n]*\$/g,' ')
  const runs = text.match(/[\p{L}\p{M}][\p{L}\p{M}’'-]{1,}(?:[ ,.:;()“”/-]+[\p{L}\p{M}][\p{L}\p{M}’'-]{1,}){2,}/gu)
  const prose = runs?.join(' ') || ''
  const letters=text.match(/\p{L}/gu) || []
  const latin=text.match(/\p{Script=Latin}/gu) || []
  if (latin.length<letters.length*0.75 || prose.length < 45) return text.trim().slice(0,3000)
  if (prose.length <= 3000) return prose
  const mid = Math.floor(prose.length/2)
  return [prose.slice(0,1000),prose.slice(mid-500,mid+500),prose.slice(-1000)].join(' ')
}

function englishEvidence(sample) {
  const words = sample.toLowerCase().match(/\p{L}+/gu) || []
  const anchors = words.filter(w=>/^(?:the|and|with|of|for|we|this|that|from|to|these|using|which|are|our|an|on|was|have|has|their|between|can|not|when|results|in|by|they|is|all|as|it|how|were|than)$/.test(w))
  return new Set(anchors).size>=4 && anchors.length>=words.length*0.09 &&
    words.filter(w=>/^[a-z]+$/.test(w)).length > words.length*0.8
}

// Short English paper titles can be classified as other Latin languages.
// Require English syntax as well as a multi-word term. A borrowed term alone
// (e.g. "machine learning" in a French sentence) is not language evidence.
function technicalEnglish(sample) {
  if (typeof termMatches !== 'function' || /[^\x00-\x7f]/u.test(sample.replace(/[^\p{L}]/gu,''))) return false
  const words=sample.toLowerCase().match(/[a-z]+/g)||[]
  const cues=new Set(words.filter(w=>/^(?:the|a|an|is|are|was|these|this|their|of|with|and|for|through|using|all|example|instance|some|over|between|which|such|from|into|to|have|we|our|in|under|via|that|as|how|without|by)$/.test(w)))
  if (words.length > 95) return false
  if (/^(?:For (?:example|instance)|We (?:have|use|found|report|propose|followed)|(?:Our|This) (?:work|research|study|method)|As (?:shown|illustrated|discussed)|Note that)\b/i.test(sample) && cues.size>=2) return true
  if (/^(?:Use|Apply|Run|Select|Choose|Consider|Let|Assume)\b/.test(sample) && /\b(?:to (?:generate|measure|evaluate|convert|calculate|compute|estimate|identify|determine|classify)|the following|that the)\b/.test(sample)) return true
  if (/\b(?:recall|precision|accuracy|detection)\b/i.test(sample) && /\b(?:DDoS|FPR|TPR|F1|ROC|PRC|AUC|TNR)\b/.test(sample) &&
      /\b(?:detecting|predicted|recall|accuracy|training|testing)\b/i.test(sample)) return true
  if (!cues.size) return false
  if (cues.size>=3 && /\b(?:these|our|the|for instance|we|this|they)\b/i.test(sample) && /\b(?:[a-z]+ed|[a-z]+ing)\b/.test(sample)) return true
  const phrases=[...termMatches(sample)].filter(m=>/[ -]/.test(m.key))
  if (!phrases.length) return false
  if (cues.size>=3 && cues.size>=words.length*0.07) return true
  const vocabulary=phrases.reduce((n,m)=>n+m.key.split(/[ -]/).length,0)
  const verb=words.some(w=>/(?:ing|ied|ates|ized|esses|tion)$/.test(w))
  return vocabulary>=2 && vocabulary>=words.length*0.2 &&
    (cues.size>=2 || (verb && (phrases.length>=2 || /\b(?:the|this|through|for|to|via|with)\b/i.test(sample))))
}

async function identify(text, {hint='',context='',paper=false} = {}) {
  const sample = paper ? proseSample(text) : text.slice(0,3000).replace(/https?:\/\/\S+|\\[a-zA-Z]+\*?(?:\{[^{}]*\})?|\$[^$]*\$/g,' ').trim()
  const language = canonical(hint)
  const letters = sample.match(/\p{L}/gu)?.length || 0
  if (!letters) return {code:language || 'en', uncertain:true}
  if (typeof lookupTerm === 'function' && lookupTerm(sample) && (paper || !language || language==='en')) return {code:'en'}
  const short = letters < 16
  const count = re => sample.match(re)?.length || 0
  const han = count(/\p{Script=Han}/gu)
  const kana = count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)
  if (kana && (han + kana) / letters > 0.25) return {code:'ja'}
  if (count(/\p{Script=Hangul}/gu) / letters > 0.25) return {code:'ko'}
  if (han / letters > 0.36) {
    if (short && language === 'ja') return {code:'ja',uncertain:true}
    if (language === 'zh-Hant') return {code:language}
    const result = await classify(sample)
    return {code:canonical(result.code) === 'zh-Hant' ? 'zh-Hant' : 'zh'}
  }
  if (short && /^[\p{Script=Latin}\d\s\p{P}]+$/u.test(sample) && /[a-z]/i.test(sample)) {
    if (paper) return {code:'en'}
    if (context && context.length > 40) {
      const nearby = await classify(context.slice(0,600))
      const code = canonical(nearby.code)
      if (code && nearby.strong && !['zh','zh-Hant','ja','ko'].includes(code)) return {code,uncertain:true}
    }
    if (language && !['zh','zh-Hant','ja','ko'].includes(language)) return {code:language,uncertain:true}
  }
  // For formula pages, use repeated caption labels rather than guessing
  // the language from single-letter variables and inference rules.
  if (paper && (text.match(/[⇓⇐⇒→∈∪⊢⊔≜∧∀]/g)?.length||0)>=8 &&
      (text.match(/(?:^|\n)\s*(?:Figure|Fig\.|Table|Equation|Lemma|Theorem|Algorithm)\s+[\dIVX]+[.:]/gi)?.length||0)>=2) {
    return {code:'en',uncertain:true}
  }
  const result = await classify(sample)
  // A handful of English words can outweigh a noisy language vote, even
  // with very few letters. Keep explicit page and non-Latin hints intact.
  if (letters<100 && (!language || language==='en') &&
      /^(?:the|this|our|these|my|your|their|we|it)\s/i.test(sample) &&
      /\b(?:this|they|our|these|their|your|the|are|were|has|have|with|from|does|using|which|that|and|without|between|study|results?|participants?|experiments?|includes?|shows?|found|find|test(?:s|ed)?|reports?|analy[sz]ed|present|provides?|propose|introduce|assume|observe|measured)\b/i.test(sample.replace(/^\w+\s/,'')) &&
      /^[a-z\s\d\p{P}%]+$/iu.test(sample)) return {code:'en',uncertain:result.code!=='en'}
  if (paper && result.code!=='en' && (technicalEnglish(sample) || (text.length<550 && technicalEnglish(text)))) return {code:'en',uncertain:true}
  if (paper && !result.strong && /\d/.test(text) && (text.match(/\d/g)?.length || 0)>text.length*0.15) {
    const labels=sample.toLowerCase().match(/\b(?:table|figure|count|total|size|number|mean|median|precision|recall|average|random|algorithm|results?|type|throughput|accuracy|baseline|with|without|time|data|test|order|queries|fixed|based|user|none|server|client|model|features?|requests?|errors?|cost|single|training|network|cache)\b/g) || []
    if (new Set(labels).size >= 4) return {code:'en',uncertain:true}
  }
  if (paper && englishEvidence(sample) && (!result.strong || (text.match(/[0-9]/g)?.length || 0)>text.length*0.12)) {
    return {code:'en',uncertain:!!result.code && result.code!=='en'}
  }
  const code = canonical(result.code)
  if (code && (result.strong || !short)) return {code,uncertain:!result.strong && letters < 25}
  if (short && /^[a-z0-9 -]+$/i.test(sample)) return {code:'en',uncertain:true}
  if (result.strong && !code) return {code:'',unsupported:true}
  return {code:code || language,uncertain:true}
}

if (typeof module !== 'undefined') module.exports = {canonical, identify, languageNames}
