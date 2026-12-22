const input = document.querySelector('input'), info = document.querySelector('output')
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
