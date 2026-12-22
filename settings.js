const input = document.querySelector('#key'), info = document.querySelector('#api')
chrome.storage.session.get('key').then(({key})=>{
  info.textContent = key ? '已配置。可返回 Overleaf 使用精译。' : '当前仅使用本机翻译。'
})
document.querySelector('#save').onclick = async () => {
  const key = input.value.trim()
  if (!/^sk-[a-zA-Z0-9_-]{10,}$/.test(key)) {
    info.textContent = '请填写有效的 DeepSeek API 密钥。'
    return
  }
  try {
    const ok = await chrome.permissions.request({origins:['https://api.deepseek.com/*']})
    if (!ok) { info.textContent = '未授权访问 DeepSeek，本机翻译仍可使用。'; return }
    await chrome.storage.session.set({key})
    input.value = ''
    info.textContent = '已保存。请回到 Overleaf 再点「AI 精译」。'
  } catch { info.textContent = '保存失败，请检查扩展权限。' }
}
document.querySelector('#clear').onclick = async () => {
  await chrome.storage.session.remove('key')
  await chrome.permissions.remove({origins:['https://api.deepseek.com/*']})
  input.value = ''
  info.textContent = '已清除密钥。'
}

const file = document.getElementById('file')
const count = document.getElementById('count')
const forget = document.getElementById('forget')
function showMemory(memory) {
  forget.disabled = !memory
  count.textContent = memory ? '已保存 '+memory.pairs.length+' 条中英对照记录。' : '尚未导入校订记录。'
}
chrome.storage.local.get('reviewMemory').then(({reviewMemory})=>showMemory(reviewMemory))
document.getElementById('load').onclick = ()=>file.click()
file.onchange = async () => {
  const source = file.files[0]
  file.value = ''
  if (!source) return
  try {
    if (source.size > 40000000) throw Error('校订文件超过 40 MB。')
    const memory = parseReview(await source.text())
    if (!forget.disabled && !confirm('导入会替换本机现有校订记录，是否继续？')) return
    await chrome.storage.local.set({reviewMemory:memory})
    showMemory(memory)
  } catch {
    count.textContent = '未能导入。请选择含 LeafRead 校订数据的 HTML 文件（不超过 40 MB）。'
  }
}
forget.onclick = async () => {
  if (!confirm('清除本机全部校订记忆？保留原对照稿即可重新导入。')) return
  await chrome.storage.local.remove('reviewMemory')
  showMemory(null)
}

const enableLocal=document.getElementById('enableLocal')
const disableLocal=document.getElementById('disableLocal')
const localState=document.getElementById('localState')
const localPermission='http://127.0.0.1/*'
document.getElementById('launchLocal').textContent =
  'OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_ORIGINS=chrome-extension://'+chrome.runtime.id+' ollama serve'
function showLocal(active) {
  enableLocal.disabled=active
  disableLocal.disabled=!active
  localState.textContent=active?'已启用。划选英文即可使用。':'未启用。使用 Chrome 本机翻译。'
}
async function dropModelPermission() {
  const {sites=[]}=await chrome.storage.local.get('sites')
  if (!sites.includes(localPermission) && !sites.includes('http://*/*')) {
    await chrome.permissions.remove({origins:[localPermission]})
  }
}
chrome.storage.local.get('hyMt').then(({hyMt})=>showLocal(!!hyMt))
enableLocal.onclick=async ()=>{
  enableLocal.disabled=true
  localState.textContent='正在检查本机模型…'
  try {
    if (!await chrome.permissions.request({origins:[localPermission]})) throw Error('未授权访问本机 Ollama。')
    const reply=await askLocalModel({action:'check'},new AbortController().signal)
    if (!reply.ready) throw Error('模型未就绪。')
    await chrome.storage.local.set({hyMt:true})
    showLocal(true)
  } catch (e) {
    await dropModelPermission().catch(()=>{})
    showLocal(false)
    localState.textContent=e.message+' 仍使用 Chrome 本机翻译。'
  }
}
disableLocal.onclick=async ()=>{
  await chrome.storage.local.remove('hyMt')
  showLocal(false)
  await dropModelPermission().catch(()=>{localState.textContent='本机精译已关闭，可在扩展详情检查本机访问权限。'})
}
