// Only read visibly selected prose. Never inspect form values or live editors.
const blocked = 'input,textarea,select,option,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="searchbox"],[aria-hidden="true"],[hidden],script,style,noscript,leaf-read'
function webSelection(scope) {
  const sel = getSelection()
  if (!sel?.rangeCount || sel.isCollapsed || scope?.closest(blocked)) return null
  const range = sel.getRangeAt(0)
  const start = range.startContainer.parentElement
  const end = range.endContainer.parentElement
  if (!start || !end || start.closest(blocked) || end.closest(blocked)) return null
  if (range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE &&
      range.cloneContents().querySelector(blocked)) return null
  const text = sel.toString().trim()
  if (!text) return null
  const context = text.length < 35 ? start.closest('p,li,blockquote,figcaption,td')?.innerText?.slice(0,600) : ''
  return {
    text, label:'网页选区', rect:range.getBoundingClientRect(), context,
    hint:start.closest('[lang]')?.lang
  }
}

function articleText() {
  const main = document.querySelector('main, [role="main"]') || document.body
  const articles = [...main.querySelectorAll('article')].filter(el=>el.getClientRects().length)
  const region = articles.length === 1 && articles[0].querySelector('p') ? articles[0] : main
  const lines = [], hints = []
  const skip = blocked + ',nav,header nav,footer,aside,form,pre,[role="navigation"],[role="dialog"],[inert]'
  for (const el of region.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,dt,dd')) {
    if (el.closest(skip) || el.querySelector(blocked) || el.querySelector('p,li,blockquote')) continue
    if (!el.checkVisibility({visibilityProperty:true,opacityProperty:true})) continue
    const text = el.innerText.trim().replace(/\s+/g,' ')
    if (!text || !/\p{L}/u.test(text) || (el.closest('a') && text.length < 25)) continue
    lines.push(text)
    hints.push(el.closest('[lang]')?.lang)
  }
  return {text:lines.join('\n\n'),label:'网页正文',hints,hint:region.closest('[lang]')?.lang,article:true}
}
