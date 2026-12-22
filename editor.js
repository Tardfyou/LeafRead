// CodeMirror renders only the visible lines. Read its logical selection on demand.
document.addEventListener('leafread:selection', event => {
  const node = event.target
  if (!(node instanceof HTMLElement) || !node.matches('.cm-content')) return
  const view = node.cmTile?.root?.view ?? node.cmView?.rootView?.view
  const state = view?.state
  if (!state) return
  const text = state.selection.ranges.map(r => state.sliceDoc(r.from, r.to)).join('\n\n')
  node.dispatchEvent(new CustomEvent('leafread:result', { detail: text }))
})
