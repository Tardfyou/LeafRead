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

test('数字表格与嵌入字形不应压过英语正文',async()=>{
  const noise='X-272-147 1,999 99.4% \u0000\u0001 '.repeat(220)
  const paper='The test covers all of the items that we use in our experiment. The results are consistent with earlier work.'
  assert.equal((await identify(noise+paper,{paper:true})).code,'en')
  assert.equal(cleanPDF('word\u0000\u0003\u0007another\nline'),'word another line')
})
test('英文引用不覆盖非拉丁文论文的语言',async()=>{
  const mixed='この研究はデータの品質を測定する方法を紹介します。'.repeat(8)+' We compare all the results of this study with a baseline.'
  assert.equal((await identify(mixed,{paper:true})).code,'ja')
  assert.equal((await identify('这是对其中一个问题的说明。'.repeat(8)+' We present the results of the work.',{paper:true})).code,'zh')
})
test('全大写论文章节与拆散的小型大写字母',async()=>{
  assert.equal(await parts(cleanPDF('III. I NTRODUCTION'))[0].translate(echo),'III. 引言')
  assert.equal(cleanPDF('A NETWORK DEVICE'), 'A NETWORK DEVICE')
})
test('访谈转录稿与学业成绩单分开处理',async()=>{
  const engine={translate:async()=> '研究者查看了成绩单。'}
  assert.match(await parts('The researchers reviewed the transcripts of qualitative interviews.')[0].translate(engine),/转录稿/)
  assert.match(await parts('The researchers requested the students’ academic transcripts for a qualitative study.')[0].translate(engine),/成绩单/)
})
test('区分同形词的技术语义和日常语义',async()=>{
  const run=(en,zh)=>parts(en)[0].translate({translate:async()=>zh})
  assert.match(await run('The study measures the crystal lattice in the sample.','实验测定了样品的晶格。'),/晶格/)
  assert.match(await run('The signal has a short duty cycle.','信号的占空比很小。'),/占空比/)
  assert.match(await run('The study examines the importance of resolution for a digital display.','研究考察了显示器分辨率的重要性。'),/分辨率/)
  assert.match(await run('The study uses sensor data to track the movement of audio headsets.','研究考虑了音频耳机。'),/耳机/)
  assert.match(await run('The sample includes families with children.','样品中包括有孩子的家庭。'),/家庭/)
})
test('引用、百分比或标识符丢失时退回受保护的翻译',async()=>{
  const s='The classifier reports a success rate of 41.2% for ClientProbe [8, 19].'
  let calls=0
  const out=await parts(s)[0].translate({translate:async t=>{
    calls++
    return calls===1?'分类器报告成功率。':t.replace('reports','报告')
  }})
  assert.ok(calls>=2)
  assert.ok(out.includes('41.2%')&&out.includes('ClientProbe')&&out.includes('[8, 19]'))
})
test('技术名称按原文还原大小写',async()=>{
  const out=await parts('Use NodeBox and SimpleXML together to parse the document.')[0].translate({translate:async t=>t.includes('[100')?t:'使用 Nodebox 和 Simplexml 一起解析文档。'})
  assert.ok(out.includes('NodeBox') && out.includes('SimpleXML'))
})
test('连续缺失的表格单元格不会吞掉行尾',async()=>{
  const out=await parts('Settings N/A Login events N/A Device alerts')[0].translate(echo)
  assert.equal(out,'Settings | N/A | Login events | N/A | Device alerts')
})
test('不会重复替换嵌套数字标记，完整保留研究问题标签',async()=>{
  const out=await parts('⟨Q7⟩ What changed in 21.8% of requests [3]?')[0].translate(echo)
  assert.equal(out,'⟨Q7⟩ What changed in 21.8% of requests [3]?')
})
test('只修改对应语境下的数字区间校验，不混淆负号和负数',()=>{
  assert.deepEqual(review('Pages 18–25.','第 18-25 页。'),[])
  assert.deepEqual(review('The gain is -2.3%.','增益为2.3%。'),['数字或百分比'])
})
test('过短的异常输出明确提示对照复核',()=>{
  assert.ok(review('The method evaluates a range of programs from a diverse group of projects with many contributors.','评估。').includes('可能漏译的内容'))
})


test('度量单位换算与数量级混淆分开检查',()=>{
  assert.deepEqual(review('2.36 billion records.','23.6 亿条记录。'),[])
  assert.deepEqual(review('1.5 million samples.','150 万个样本。'),[])
  assert.ok(review('1.5 billion samples.','150 万个样本。').includes('数字或百分比'))
})
test('保护函数、版本号和仅后缀不同的数据集名',async()=>{
  const engine={translate:async t=>t.replace('Compare','比较').replace('on','在').replaceAll('Probe502','Probe50').replaceAll('TraceAPI','Traceapi').replace('Windows 8','Windows 8 个')}
  const s='Compare the results of call_next() on Windows 8 for TraceAPI, Probe50 and Probe502.'
  const [b]=parts(s)
  assert.equal(b.original,s)
  const result=await b.translate(engine)
  assert.match(result,/TraceAPI/)
  assert.ok(result.includes('Probe502'))
  assert.ok(result.includes('Windows 8')&&!result.includes('Windows 8 个'))
  assert.match(result,/call_next\(\)/)
})
test('相同单词只在对应技术语境下改变译法',async()=>{
  const run=(en,zh)=>parts(en)[0].translate({translate:async()=>zh})
  assert.match(await run('We measured the latency of DNS resolution across organizations.','我们测量了 DNS 分辨率的延迟。'),/解析/)
  assert.match(await run('The packet order differed between the servers.','两台服务器的订单不同。'),/顺序/)
  assert.match(await run('The customer confirmed an order on our server.','客户在服务器上确认了订单。'),/订单/)
  assert.match(await run('In our classifier the true positive rate is high.','分类器具有很高的真正的阳性率。'),/真阳性率/)
})
test('表格内连续数字与重复分类标签都保留',async()=>{
  const source='Phase 100 200 300 400 500 600 700 Latency low low enabled enabled disabled'
  const [b]=parts(source)
  const translation=await b.translate(echo)
  assert.equal(b.original,source)
  assert.ok(translation.includes('100 200 300 400 500 600 700'))
  assert.equal(translation.match(/启用/g)?.length,2)
  assert.match(translation,/禁用/)
})
test('引用编号不能因整句翻译而丢失或倍增',async()=>{
  const source='The primary evaluation reports a 23.5% improvement in latency [7, 8].'
  const result = await parts(source)[0].translate({translate:async s=>s.includes('[100') ? s : '主要评估报告延迟改善了 23.5% [7]。'})
  assert.match(result,/\[7, 8\]/)
  assert.equal(result.match(/23\.5%/g)?.length,1)
})


test('公式为主的页面按图注选择语种，推导式不喂给翻译器',async()=>{
  const rule='Γ ⊢ (a, b) ⇒ c ∧ Γ ⊢ (x, y) ⇒ z ∧ x = y'
  const paper=rule.repeat(20)+'\n\nFigure 1: First step.\n\nFigure 2: Second step.'
  assert.equal((await identify(paper,{paper:true})).code,'en')
  const [block]=parts(rule)
  assert.equal(block.notation,true)
  assert.equal(await block.translate({translate:async()=>{throw Error('formula entered the model')}}),rule)
  assert.equal(parts('We compare a ≤ b and b ≥ c under the following five conditions.')[0].notation,false)
})
test('追加轮次保留精确值，不把比较关系改成追加',async()=>{
  const a=await parts('Train the network for 32 more epochs.')[0].translate(echo)
  assert.match(a,/additional 32 training cycles/)
  const b=await parts('We ran for 3 more rounds than they did.')[0].translate(echo)
  assert.match(b,/more rounds than/)
})
test('数据集列表中的相近编号不能合并',async()=>{
  const label='We compare the following data sets: Set100, Set10, and Set2024.'
  const out=await parts(label)[0].translate({translate:async t=>t.replace('Set100','Set10')})
  for(const key of ['Set100','Set10','Set2024'])assert.ok(out.includes(key))
})
test('否定关系缺少保护对象时用独立词组回退，并提示含义歧义',async()=>{
  const input='None of the policies protect clients against tracking.'
  const out=await parts(input)[0].translate({translate:async t=>({'the policies':'这些策略',clients:'客户端',tracking:'跟踪'})[t]||'没有保护跟踪的客户。'})
  assert.equal(out,'这些策略都无法保护客户端免受跟踪的影响。')
  assert.ok(review('We reviewed the unsafe policies.','我们审阅了不安全的政策。').includes('unsafe 的具体含义'))
})
test('本机专用纠错不发送到云端，非中文目标不改写原意',async()=>{
  const text='The question asks for 25 more trials.'
  assert.equal(await parts(text,650,false)[0].translate(echo),text)
  assert.equal(await parts(text,650,true,'en','de')[0].translate(echo),text)
})
test('选择含有重复标点和数字的语句，原文不随术语处理被改写',async()=>{
  const text='On Windows 11, CleanKit reports 2.5% [3], [9] and uses 5 GB of RAM.'
  const [block]=parts(text)
  assert.equal(block.original,text)
  const translated=await block.translate({translate:async t=>t.includes('Windows')?'数字被丢弃':t.replace('reports','报告')})
  for (const v of ['Windows 11','2.5%','[3]','[9]','5 GB','CleanKit']) assert.ok(translated.includes(v),v)
})

test('句子切分不截断成员访问后紧接的受保护标识符',()=>{
  const src=('This is an access. '.repeat(3)+'x?.config?.userID + host.RuntimeID. ').repeat(18)
  for (const limit of [45,64,70,101,128,255,650]) {
    const restored=parts(src,limit).map(b=>b.original).join('').replace(/\s/g,'')
    assert.equal(restored,src.replace(/\s/g,''))
  }
})
test('小数、脚注、版本号及软件包标识在分块后可无损还原',async()=>{
  const src='Run @scope/demo@2.1.7-beta42.1 with RuntimeMode 3.1.2 (see Section 2.3). Rates went from 0.04 to 0.2.'
  const [b]=parts(src)
  assert.equal(b.original,src)
  assert.ok(!b.input.includes('@scope'))
  assert.ok(b.input.includes('Section'))
  assert.equal(await b.translate(echo),src)
  assert.match(parts('The formal model3 is evaluated.')[0].input,/model3/)
})
test('定量叙述的百分比修饰对象必须保留',async()=>{
  const [b]=parts('The vendors provide 45% of devices with a patch.')
  const out=await b.translate({translate:async t=>t.includes('45%')?'供应商提供设备的 45% 的补丁。':t})
  assert.match(out,/为 45% 的设备提供补丁/)
})
test('抽样、数据重识别与代码插桩使用对应学术语义',async()=>{
  const run=(src,output)=>parts(src)[0].translate({translate:async()=>output})
  assert.match(await run('Aggregated survey data were re-identified.','汇总调查数据被重新确定。'),/重新识别/)
  assert.match(await run('The framework instruments the source code for the analysis.','框架为源码添加了检测。'),/插桩/)
  assert.match(await run('We derived ground truth from training data.','我们从训练数据得出了地面实况。'),/真实标注/)
})
test('普通英文和其他领域不会被套用实验室、统计或操作系统含义',async()=>{
  const run=(src,output)=>parts(src)[0].translate({translate:async()=>output})
  assert.equal(await run('We measured the sound of the instrument.','我们测量了乐器的声音。'),'我们测量了乐器的声音。')
  assert.equal(await run('The state of the project is unclear.','项目的状态不明确。'),'项目的状态不明确。')
  assert.equal(await run('The research covered the packaging of a product.','研究涵盖产品的包装。'),'研究涵盖产品的包装。')
  assert.equal(await run('These are the features of a product.','这些是产品的功能。'),'这些是产品的功能。')
})
