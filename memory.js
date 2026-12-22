// Only a user-imported bilingual file can populate this local memory.
// No browsing history, model output or user selection is appended to it.
function reviewKey(text) {
  return text.normalize('NFC')
    .replace(/[ﬀﬁﬂﬃﬄ]/g, c=>c.normalize('NFKC'))
    .replace(/\s+/g,' ').trim()
}

function parseReview(content) {
  // Read a single inert JSON element. Do not load HTML, scripts or URLs.
  const payload = /<script type="application\/json" id="leafread-review">([^<]*)<\/script>/.exec(content)
  if (!payload || payload[1].length > 3800000) throw Error('没有找到可用的 LeafRead 校订数据。')
  const {format,pairs,groups} = JSON.parse(payload[1])
  const valid = s => typeof s === 'string' && s.length <= 80000 && s.trim().length
  if (format !== 'en-zh/1' || !Array.isArray(pairs) || !pairs.length || pairs.length>12000 ||
      !pairs.every(p=>Array.isArray(p) && p.length===2 && p.every(valid)) ||
      !Array.isArray(groups) || groups.length>12000 ||
      !groups.every(g=>Array.isArray(g) && g.length===2 && valid(g[0]) &&
        Array.isArray(g[1]) && g[1].length && g[1].length<=800 &&
        g[1].every(i=>Number.isInteger(i) && i>=0 && i<pairs.length))) {
    throw Error('校订文件格式不正确。')
  }
  return {format,pairs,groups}
}

function reviewIndex({pairs,groups}) {
  const index = new Map()
  function insert(text,refs) {
    const key = reviewKey(text)
    const previous = index.get(key)
    if (!previous) {
      if (!index.has(key)) index.set(key,refs)
    } else if (previous.map(i=>pairs[i][1]).join('') !== refs.map(i=>pairs[i][1]).join('')) {
      // Conflicting translations of the same source need fresh translation.
      index.set(key,null)
    }
  }
  pairs.forEach(([text],i)=>insert(text,[i]))
  for (const [text,refs] of groups) insert(text,refs)
  return text => {
    const key = reviewKey(text)
    const refs = index.get(key)
    if (!refs) return null
    return refs.map(i=>({original:pairs[i][0],corrected:pairs[i][1],from:'en'}))
  }
}

async function localReview(text, source, target, cloud) {
  if (cloud || target !== 'zh' || (source!=='auto' && source!=='en') ||
      !globalThis.chrome?.storage?.local) return null
  const {reviewMemory} = await chrome.storage.local.get('reviewMemory')
  if (!reviewMemory) return null
  const lookup = reviewIndex(reviewMemory)
  const exact = lookup(text)
  if (exact) return {exact}
  // Never use partial or fuzzy matches as a replacement for an entire input.
  return {lookup}
}

function alignReviewed(text,lookup) {
  const whole = lookup(text)
  if (whole) return whole
  const units = []
  for (const {segment} of new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)) {
    const hit = lookup(segment)
    if (hit) units.push(...hit)
    else if (segment.trim()) units.push({original:segment})
  }
  return units.some(unit=>unit.corrected) ? units : [{original:text}]
}

if (typeof module !== 'undefined') module.exports = {reviewKey,parseReview,reviewIndex,alignReviewed,localReview}
