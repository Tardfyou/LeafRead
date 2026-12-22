const { test } = require('node:test')
const assert = require('node:assert/strict')
const {parts,cleanPDF,review}=require('./text.js')
const echo = {translate: async s=>s}

test('PDF 行末断词、连字符与连字',()=>{
  assert.equal(cleanPDF('An experi-\nment on use-\nafter-free and cross-\nsite scripting.\n\nA ﬁle.'),'An experiment on use-after-free and cross-site scripting.\n\nA file.')
})
test('安全术语仅替换完整匹配，保留对照原文',async()=>{
  const text='The adversarial example is outside our threat model.'
  const [b]=parts(text)
  assert.equal(b.original,text)
  assert.equal(await b.translate(echo),'The 对抗样本 is outside our 威胁模型.')
  assert.equal(await parts('use-after-free')[0].translate(echo),'释放后使用')
  assert.equal(parts('mycontrol flow')[0].input,'mycontrol flow')
})
test('符号、公式、交叉引用在模型破坏占位符时仍保留',async()=>{
  const text=String.raw`See $a_1 = 2$ and \ref{fig:example} with \cite{abc} [3, 7] and \(a+b\).`
  const broken={translate:async s=>s.replace(/\[\d+\]/g,'')}
  assert.equal(await parts(text)[0].translate(broken),text)
  await assert.rejects(parts(text,3200,false)[0].translate(broken),/引用/)
})
test('长选区按句切分，超长连续字符、引用与末尾不丢失',()=>{
  const text='The experiment was repeated three times. '.repeat(400)+'x'.repeat(2700)+' [10001] $k$ END.'
  const blocks=parts(text)
  assert.ok(blocks.every(b=>b.input.length<=650))
  assert.equal(blocks.map(b=>b.original).join('').replaceAll(' ',''),text.replaceAll(' ',''))
})
test('标记疑似反义、数值或百分号错误',()=>{
  assert.deepEqual(review('Recall is 94.7%.','召回率为 94.7％。'),[])
  assert.deepEqual(review('It cannot exceed 2.4%.','可超过 2.4。'),['数字或百分比','否定条件'])
  assert.deepEqual(review('It is outside our threat model.','它不在我们的威胁模型之外。'),['适用范围'])
})
test('允许和拒绝在故障条件下仍能区分，原文不改写',async()=>{
  const sentence='The system fails open when the service times out.'
  const [b]=parts(sentence)
  assert.equal(b.original,sentence)
  assert.equal(await b.translate(echo),'The system allows access by default when the service times out.')
  assert.equal(await parts('It fails closed if the token expires.')[0].translate(echo),'It denies access by default if the token expires.')
  assert.equal(await parts(sentence,3200,false)[0].translate(echo),sentence)
})
test('术语保留句法上下文，精确率与召回率不混淆',async()=>{
  const [b]=parts('We evaluate precision and recall.')
  assert.equal(b.input,b.original)
  assert.equal(await b.translate({translate:async()=> '我们评估精度和召回率。'}),'我们评估精确率和召回率。')
})
test('保护中文公式内空格，保留带连字符的跨行术语',async()=>{
  const text=String.raw`For $x = \text{变量 名称}$, see \cite{demo}.`
  assert.equal(await parts(text)[0].translate(echo),text)
  assert.equal(cleanPDF('Human-\nin-the-loop approval'),'Human-in-the-loop approval')
})

const {canonical, identify, languageNames} = require('./languages.js')
test('语言代码与中文书写体系',()=>{
  assert.equal(Object.keys(languageNames).length,39)
  assert.equal(canonical('en-US'),'en')
  assert.equal(canonical('zh-Hans-CN'),'zh')
  assert.equal(canonical('zh-TW'),'zh-Hant')
  assert.equal(canonical('nb-NO'),'no')
  assert.equal(canonical('und'),'')
})

test('无检测模型时，可区分日语、韩语、简繁中文和科研短词',async()=>{
  assert.equal((await identify('この文を翻訳します。')).code,'ja')
  assert.equal((await identify('안녕하세요')).code,'ko')
  assert.equal((await identify('这是一句话。')).code,'zh')
  assert.equal((await identify('閱讀文章。',{hint:'zh-Hant'})).code,'zh-Hant')
  assert.equal((await identify('HITL',{paper:true})).code,'en')
  assert.equal((await identify('Bonjour',{hint:'fr'})).code,'fr')
})

test('非英语也调用翻译引擎，非中文目标不会插入中文术语',async()=>{
  let calls = 0
  const ja=parts('これは例文です。',650,true,'ja','zh')[0]
  assert.equal(await ja.translate({translate:async()=>{calls++;return '这是例句。'}}),'这是例句。')
  assert.equal(calls,1)
  const fr=parts('A use-after-free vulnerability.',650,true,'en','fr')[0]
  assert.equal(await fr.translate(echo),'A use-after-free vulnerability.')
})

test('校对保留负号与百分号，避免三次和 3 次的误报',()=>{
  assert.deepEqual(review('Repeated three times.','重复了3次。'),[])
  assert.deepEqual(review('The gain is −3.7%.','增益为3.7%。'),['数字或百分比'])
  assert.deepEqual(review('The results were 7% and 7%.','结果为7%。'),['数字或百分比'])
  assert.deepEqual(review('No changes.','Aucun changement.','en','fr'),[])
})

test('词法标记失效时仍能恢复内联代码',async()=>{
  const text='Read '+String.fromCharCode(96)+'functionName()'+String.fromCharCode(96)+' first.'
  const block=parts(text)[0]
  assert.ok(!block.input.includes('functionName'))
  assert.equal(await block.translate(echo),text)
})

// Run the same classic scripts in an isolated context, with a deterministic
// detector. This never calls a translation provider or downloads a model.
function testWorld() {
  const fs = require('node:fs'), vm = require('node:vm')
  const chrome = {i18n:{detectLanguage:async s=>({
    isReliable:true,languages:[{language:s.startsWith('Bonjour')?'fr':s.startsWith('Unknown')?'xx':'en',percentage:100}]
  })}}
  const world = vm.createContext({chrome,AbortController,setTimeout,clearTimeout})
  for (const name of ['lexicon','text','languages','memory','translate']) {
    vm.runInContext(fs.readFileSync(__dirname+'/'+name+'.js','utf8'),world,{filename:name+'.js'})
  }
  return world
}
test('短词优先参考同段语言，混合正文逐段判断',async()=>{
  const world=testWorld()
  assert.equal((await world.identify('preuve',{context:'Bonjour, voici la preuve complète que nous avons vérifiée.'})).code,'fr')
  const plan=await world.planTranslation({text:'Bonjour, voici une démonstration complète.\n\nこの文は日本語です。\n\nA detailed description of the experiment.'},'auto','zh',false,new AbortController().signal)
  assert.equal(plan.mixed,true)
  assert.equal(plan.blocks.map(b=>b.from).join(','),'fr,ja,en')
})
test('全中文选区自动换向，手动选择目标后保持方向',async()=>{
  const w=testWorld(), signal=new AbortController().signal
  const item={text:'在本地翻译文字。',reverse:true}
  assert.equal((await w.planTranslation(item,'auto','zh',false,signal)).target,'en')
  assert.equal((await w.planTranslation({...item,reverse:false},'zh','fr',false,signal)).target,'fr')
})
test('未知语言只影响本段，不让其他段消失',async()=>{
  const w=testWorld()
  const item={text:'The first paragraph contains an English sentence.\n\nUnknown language here.\n\nこの段落は翻訳されます。'}
  const plan=await w.planTranslation(item,'auto','zh',false,new AbortController().signal)
  assert.equal(plan.blocks.map(b=>b.from).join(','),'en,,ja')
  assert.equal(plan.blocks[1].original,'Unknown language here.')
})
test('改选会取消旧请求，但不使已加载的翻译引擎失效',async()=>{
  const w=testWorld()
  let created=0
  w.Translator={availability:async()=>'available',create:async({signal})=>{
    created++
    return {translate:async text=>{signal.throwIfAborted();return text},destroy(){}}
  }}
  const first=new AbortController()
  const old=w.engineFor('en','zh',false,false,first.signal,()=>{})
  assert.equal(await old.translate('A'),'A')
  first.abort()
  await assert.rejects(old.translate('discarded'),{name:'AbortError'})
  const next=w.engineFor('en','zh',false,false,new AbortController().signal,()=>{})
  assert.equal(await next.translate('B'),'B')
  assert.equal(created,1)
})

test('论文标题仅在学术英译中使用固定译名',async()=>{
  assert.equal(await parts('Abstract')[0].translate(echo),'摘要')
  assert.equal(await parts('1 Introduction')[0].translate(echo),'1 引言')
  assert.equal(await parts('2.4 Related Work')[0].translate(echo),'2.4 相关工作')
  assert.equal(await parts('Abstract',650,true,'en','zh',false)[0].translate(echo),'Abstract')
  assert.equal(await parts('An abstract concept.')[0].translate(echo),'An abstract concept.')
})
test('断开的千分位仅在计数语境合并，不改文献编号或坐标',()=>{
  assert.equal(cleanPDF('We evaluated 2, 134 open-source projects and 4, 123, 456 lines of code.'),
    'We evaluated 2,134 open-source projects and 4,123,456 lines of code.')
  assert.equal(cleanPDF('See [4, 125] and (2, 111). Groups 1, 2, 123.'),'See [4, 125] and (2, 111). Groups 1, 2, 123.')
})
test('声明与执行是两个条件，主句含否定时保持原意',async()=>{
  const positive='Systems define policies without enforcing them on all paths.'
  const negative='Systems do not define policies without enforcing them on all paths.'
  assert.equal(await parts(positive)[0].translate(echo),'Systems define policies, but these policies are not enforced on all paths.')
  assert.equal(await parts(negative)[0].translate(echo),negative)
})

const {parseReview,reviewIndex,alignReviewed}=require('./memory.js')
const glossary=require('./lexicon.js')
test('专业词库可单独查询，每个词条保留原文和中译',async()=>{
  assert.ok(Object.keys(glossary).length>=700)
  for (const [en,zh] of Object.entries(glossary)) {
    assert.equal(en,en.toLowerCase())
    const group=parts(en)
    assert.equal(group.length,1,en)
    assert.equal(group[0].original,en)
    assert.equal(await group[0].translate(echo),zh,en)
  }
})
test('优先匹配长术语和词形变化，不破坏标识符',async()=>{
  const sample='Two fixed-point solvers and three product lattices use policy_check().'
  const got=await parts(sample)[0].translate(echo)
  assert.match(got,/不动点求解器/)
  assert.match(got,/乘积格/)
  assert.match(got,/policy_check\(\)/)
  assert.equal(await parts('The policy_checker runs on control_flow_edges.')[0].translate(echo),'The policy_checker runs on control_flow_edges.')
})
test('多个美元金额之间的普通句子仍可翻译，数学环境保持完整',async()=>{
  const s='It costs $0. More detail follows. Total cost is $0.04. Given $x + 2 = y$, see [1, 20].'
  const block=parts(s)[0]
  assert.ok(block.input.includes('More detail follows.'))
  assert.ok(!block.input.includes('x + 2'))
  const result=await block.translate({translate:async v=>v.replace('More detail follows.','详见下文。')})
  assert.ok(result.includes('$0.04')&&result.includes('$x + 2 = y$')&&result.includes('详见下文。'))
})
test('编程语言、工具名及缩写原样保留',async()=>{
  const s='Use Python, TypeScript, Rust, Go, Zig and AST.'
  const out=await parts(s)[0].translate({translate:async s=>s.toLowerCase()})
  for(const name of ['Python','TypeScript','Rust','Go','Zig','AST']) assert.ok(out.includes(name),name)
})
test('没有撕裂复合词或普通换行词',()=>{
  assert.equal(cleanPDF('control-\nplane fixed-\npoint inter-\nnal com-\nmit commit-\npinned pre-\nvious text.'),'control-plane fixed-point internal commit commit-pinned previous text.')
  assert.equal(cleanPDF('The median is 12, 345⋆. Read [12, 345].'),'The median is 12,345⋆. Read [12, 345].')
})
test('导入只解析校订 JSON，忽略普通脚本并拒绝越界索引',()=>{
  const html=obj=>'<script>badCode()</script><script type="application/json" id="leafread-review">'+JSON.stringify(obj)+'</script>'
  const doc={format:'en-zh/1',pairs:[['A passage.','一段文字。']],groups:[['A passage.',[0]]]}
  assert.deepEqual(parseReview(html(doc)),doc)
  assert.throws(()=>parseReview('<script>badCode()</script>'))
  assert.throws(()=>parseReview(html({...doc,groups:[['A',[5]]]})))
  assert.throws(()=>parseReview(html({...doc,pairs:[['','坏记录']]})))
})
test('只复用相同的原文，大小写、否定词、数量或符号变化不命中',()=>{
  const source='Rate is 2.7%.',translation='比率为 2.7%。'
  const hit=reviewIndex({pairs:[[source,translation],['Read only.','只读。']],groups:[['Full text.',[0,1]]]})
  assert.equal(hit('Rate is\n2.7%.')[0].corrected,translation)
  for(const variant of ['Rate is not 2.7%.','Rate is 2.8%.','Rate is −2.7%.','Rate is 2.7.','rate is 2.7%.']) assert.equal(hit(variant),null)
  assert.equal(hit('Full text.').length,2)
  const mixed=alignReviewed('Rate is 2.7%. The text changed.',hit)
  assert.equal(mixed[0].corrected,translation)
  assert.equal(mixed[1].corrected,undefined)
  assert.equal(mixed[1].original,'The text changed.')
})
test('同一原文有多条相互矛盾的校订时不替换',()=>{
  const hit=reviewIndex({pairs:[['Same','甲'],['Same','乙'],['Same','甲']],groups:[]})
  assert.equal(hit('Same'),null)
})
test('本机校订不会影响云端、其他语言或清除后的翻译',async()=>{
  const world=testWorld()
  const memo={pairs:[['Original sentence.','校订译文。']],groups:[]}
  let saved=memo
  world.chrome.storage={local:{get:async()=>({reviewMemory:saved})}}
  const query=(target,cloud)=>world.planTranslation({text:'Original sentence.'},'en',target,cloud,new AbortController().signal)
  assert.equal((await query('zh',false)).blocks[0].corrected,'校订译文。')
  assert.equal((await query('zh',true)).blocks[0].corrected,undefined)
  assert.equal((await query('fr',false)).blocks[0].corrected,undefined)
  saved=undefined
  assert.equal((await query('zh',false)).blocks[0].corrected,undefined)
})
