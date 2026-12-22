const $ = id => document.getElementById(id)
const web = ['https://*/*','http://*/*']
const definition = chrome.runtime.getManifest().content_scripts[1]
const always = definition.matches
let tab, pattern, project, matches = []

const info = msg => { $('info').textContent = msg }
$('settings').onclick = () => chrome.runtime.openOptionsPage()
$('desk').onclick = () => chrome.tabs.create({url:chrome.runtime.getURL('desk.html')})
languageOptions($('target'))

async function send(action) {
  try {
    await chrome.tabs.sendMessage(tab.id,{action:'ping'},{frameId:0})
  } catch {
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:definition.js})
  }
  return chrome.tabs.sendMessage(tab.id,{action},{frameId:0})
}

async function activate(action) {
  try {
    const shown = await send(action)
    if (shown) window.close()
    else info('当前页已启用。划选文字即可翻译，也可按 ⌥ T 或 Alt + T。')
  } catch {
    info('此页面限制扩展运行。可使用下方「粘贴文字翻译」。')
  }
}

function render() {
  const all = matches.includes(web[0])
  $('everywhere').checked = all
  $('remember').checked = all || matches.includes(pattern)
  $('remember').disabled = all
  $('siteRow').hidden = !pattern || project
  $('once').disabled = $('article').disabled = !pattern
  $('article').textContent = project ? '翻译 PDF 本页' : '翻译正文'
}

// Keep only deliberately approved host patterns. Do not inspect tab history.
async function changeScope(all, on) {
  const origins = all ? web : [pattern]
  const wasAll = matches.includes(web[0])
  let next = on ? [...new Set([...matches,...origins])] : matches.filter(p=>!origins.includes(p))
  try {
    if (on && !await chrome.permissions.request({origins})) {
      info('网站权限未授予。仍可只对本页使用。')
      return
    }
    const previous = await chrome.scripting.getRegisteredContentScripts({ids:['web']})
    if (!next.length) {
      if (previous.length) await chrome.scripting.unregisterContentScripts({ids:['web']})
    } else {
      const script = {id:'web',js:definition.js,matches:next,excludeMatches:always,persistAcrossSessions:true}
      if (previous.length) await chrome.scripting.updateContentScripts([script])
      else await chrome.scripting.registerContentScripts([script])
    }
    matches = next
    let revoked = true
    if (!on) {
      // A required host grant (e.g. Overleaf) cannot be removed at runtime.
      // Disabling dynamic readers must still take effect immediately.
      revoked = await chrome.permissions.remove({origins}).catch(()=>false)
      if (wasAll) {
        // Chrome may revoke nested grants when removing an all-sites grant.
        const valid = []
        for (const origin of matches) {
          if (await chrome.permissions.contains({origins:[origin]})) valid.push(origin)
        }
        if (valid.length !== matches.length) {
          matches = valid
          if (valid.length) await chrome.scripting.updateContentScripts([{id:'web',matches:valid}])
          else if (next.length) await chrome.scripting.unregisterContentScripts({ids:['web']})
        }
      }
    }
    await chrome.storage.local.set({sites:matches})
    if (pattern && !project) {
      if (on) await send('enable')
      else if (!matches.includes(pattern)) {
        await chrome.tabs.sendMessage(tab.id,{action:'disable'},{frameId:0}).catch(()=>{})
      }
    }
    info(on ? '已启用。其他已打开的网页刷新后生效。' :
      revoked ? '已更新启用范围。' : '已停止自动启用。要核对网站权限，请打开 Chrome 的扩展详情。')
  } catch {
    info('未能完成网站设置。请检查 Chrome 的扩展权限，或使用粘贴翻译。')
  } finally { render() }
}

async function init() {
  const settings = await chrome.storage.local.get({target:'zh',auto:true})
  $('target').value = settings.target
  $('auto').checked = settings.auto
  const [active] = await chrome.tabs.query({active:true,currentWindow:true})
  tab = active
  const url = new URL(active?.url || 'about:blank')
  project = /^https:\/\/(www\.)?overleaf\.com\/project\//.test(url.href)
  pattern = /^https?:$/.test(url.protocol) && url.hostname !== 'chromewebstore.google.com'
    ? url.protocol+'//'+url.hostname+'/*' : ''
  $('site').textContent = project ? 'Overleaf · 项目已启用' : url.hostname || '浏览器受限页面'
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ids:['web']})
  matches = registered?.matches || []
  render()
  const allowed = project || matches.includes(web[0]) || matches.includes(pattern)
  info(!pattern ? '当前页面限制扩展运行，请使用「粘贴文字翻译」。'
    : allowed ? '划选文字，或指向段落按 ⌥ T / Alt + T。'
    : '点上方按钮仅对本页生效。下方开关可为常用网站保持启用。')
  $('once').onclick = () => activate('selected')
  $('article').onclick = () => activate('article')
  $('target').onchange = () => chrome.storage.local.set({target:$('target').value})
  $('auto').onchange = () => chrome.storage.local.set({auto:$('auto').checked})
  $('remember').onchange = e => changeScope(false,e.target.checked)
  $('everywhere').onchange = e => changeScope(true,e.target.checked)
}
init().catch(()=>info('无法识别当前标签页，仍可粘贴翻译。'))
