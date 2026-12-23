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
  for (const name of ['lexicon','terminology','text','languages','memory','translate']) {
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
  assert.ok(Object.keys(glossary).length>=5000)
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

const {lookupTerm,termMatches,acronyms,repairTerms,glossaryFor}=require('./terminology.js')
test('词库全部可检索，不能让短语或自动复数遮住更长的词条',()=>{
  for (const [en,zh] of Object.entries(glossary)) {
    const hits=[...termMatches(en)]
    assert.equal(hits.length,1,en)
    assert.equal(hits[0].term,en)
    assert.equal(hits[0].zh,zh,en)
    assert.equal(lookupTerm(en),zh,en)
  }
  for (const [key,zh] of Object.entries(acronyms)) {
    assert.equal(lookupTerm(key),key+' · '+zh)
  }
  assert.equal(lookupTerm('asr'),undefined)
  assert.match(lookupTerm('ASR'),/攻击成功率.*自动语音识别/)
})

test('多种 PDF 连字符、复数和边界，保留原始 UTF-16 位置',()=>{
  const text='İ β 🔎 False‑positive  rates; decision–tree ensembles, confusion matrices, security analyses, critical vertices.'
  const hits=[...termMatches(text)]
  assert.deepEqual(hits.map(m=>m.zh),['误报率','决策树集成','混淆矩阵','安全分析','关键顶点'])
  for (const m of hits) assert.equal(text.slice(m.start,m.end),m.term)
  for (const word of ['passkeys','PASSKEYS','Passkey']) assert.equal(lookupTerm(word),'通行密钥')
  for (const word of ['my_passkeys','passkey123','tallPasskey','decisionTreeEnsemble','security\nanalysis','x.false_positive_rate']) assert.deepEqual([...termMatches(word)],[])
  assert.equal(lookupTerm("Fisher’s exact test"),lookupTerm("Fisher's exact test"))
  assert.equal(lookupTerm('Cohen’s kappa'),lookupTerm("Cohen's kappa"))
})

test('根据语境区分图的分量与组件、网络流量与道路交通、代码调用与电话',()=>{
  const pairs=[
    ['Each connected component has two edges.','每个连通组件有两条边缘。','每个连通分量有两条边。'],
    ['The software components communicate.','这些软件组件相互通信。','这些软件组件相互通信。'],
    ['Images from the edge device show the edges.','边缘设备显示边缘。','边缘设备显示边缘。'],
    ['An analysis of encrypted network traffic patterns.','加密网络交通模式分析。','加密网络流量模式分析。'],
    ['The camera network captures road traffic.','相机网络记录道路交通。','相机网络记录道路交通。'],
    ['The Android API accepts calls from secondary profiles.','Android API 接受次要配置文件的呼叫。','Android API 接受次级用户资料的调用。'],
    ['Two phone calls used this network service.','两个电话呼叫使用了本服务。','两个电话呼叫使用了本服务。'],
    ['The classifier handles binary classification.','这个分类器处理二进制分类。','这个分类器处理二分类。'],
    ['The binary code is packed.','二进制代码已加壳。','二进制代码已加壳。'],
    ['Our tool examines policy coverage across vendors.','工具比较各厂商的保单覆盖率。','工具比较各厂商的政策覆盖范围。'],
    ['The insurance policy covers dental care.','保单涵盖牙科护理。','保单涵盖牙科护理。'],
    ['The developer imports several Rust crates.','开发者导入多个板条箱。','开发者导入多个crate。'],
    ['We shipped wooden crates by sea.','我们通过海运运送木箱。','我们通过海运运送木箱。'],
    ['We compile the dataset.','我们编译数据集。','我们构建数据集。'],
    ['We compile the compiler.','我们编译编译器。','我们编译编译器。']
  ]
  for (const [en,actual,expected] of pairs) assert.equal(repairTerms(en,actual),expected,en)
})

test('局部语境决定精译术语，不给含义不同的句子强加译名',()=>{
  const first=glossaryFor('The container image includes two files.')
  assert.equal(first.get('container image'),'容器镜像')
  assert.notEqual(glossaryFor('Our image classifier analyzes pixels.').get('image'),'镜像')
  assert.equal(glossaryFor('We read the transcripts of interviews.').get('transcripts'),'转录稿')
  assert.equal(glossaryFor('Students compared their school transcripts.').get('transcripts'),undefined)
  assert.ok(!glossaryFor('The insurance policy coverage includes theft.').has('policy coverage'))
  assert.ok(!glossaryFor('The study surveyed questions on Stack Overflow.').has('Stack Overflow'))
  assert.equal(glossaryFor('A graph consists of edges and vertices.').get('edges'),'边')
})

test('单位大小写、比率、相对增幅及百分点分别核对',async()=>{
  assert.deepEqual(review('Data rate of 75 Mbps.','数据速率为 75 Mb/s。'),[])
  assert.ok(review('We saw 19.5 Gb.','我们观测到 19.5 GB。').includes('数值与单位'))
  assert.deepEqual(review('Rates ranged from 2%– 5%.','占比为2%–5%。'),[])
  assert.deepEqual(review('At least 10M downloads.','至少 1,000 万次下载。'),[])
  const sentence='Our measured rate was no more than 12% higher than the baseline.'
  assert.deepEqual(review(sentence,'测得的比率最多比基线高 12%。'),[])
  for (const out of ['比率不超过基线的 12%。','比基线低12%。','比基线高12个百分点。']) assert.ok(review(sentence,out).includes('相对增幅、降幅或百分点'))
  assert.ok(review('The difference was 12 percentage points lower than expected.','比预期低12%。').includes('相对增幅、降幅或百分点'))
  assert.ok(review('Only if two users agree can it proceed.','两名用户同意就可以继续。').includes('必要条件'))
  assert.deepEqual(review('Only if two users agree can it proceed.','只有两名用户同意才可以继续。'),[])
  assert.ok(review('Not all requests fail.','请求全部都不成功。').includes('部分与全部的区别'))
  assert.equal(cleanPDF('We counted 3, 214 servers [3, 214].'),'We counted 3,214 servers [3, 214].')
  assert.equal(cleanPDF('Two coordinates (3, 214) and (7, 999).'),'Two coordinates (3, 214) and (7, 999).')
})

test('引语截断时分开恢复，不能只留下引号前的内容',async()=>{
  const sentence='One participant in our survey explained: “The system did not send a notification.”'
  assert.ok(review(sentence,'一位参与者解释说：').includes('可能漏译的内容'))
  const model={translate:async text=>text.startsWith('One')?'一位参与者解释说：':'“系统没有发送通知。”'}
  const b=parts(sentence)[0]
  assert.equal(b.original,sentence)
  assert.match(await b.translate(model),/解释说：\s*“系统没有发送通知。”/)
})

test('短论文句子的英语线索不会覆盖其他语言正文',async()=>{
  const world=testWorld()
  world.chrome.i18n.detectLanguage=async()=>({isReliable:true,languages:[{language:'fr',percentage:100}]})
  for (const text of ['Use the library to generate C header files.', 'We followed the same procedure for all modules.', 'Our study includes 54 participants.']) {
    assert.equal((await world.identify(text,{paper:true})).code,'en',text)
  }
  assert.equal((await world.identify('Nous utilisons le machine learning pour analyser ces documents.',{paper:true})).code,'fr')
  assert.equal((await world.identify('この実験では新しい結果が得られました。',{paper:true})).code,'ja')
})

test('本地模型接收完整句法，保护公式、标签、代码与原文',async()=>{
  const original='We study binary classification with $x_i$ and `measure()` [9].'
  let prompt
  const model={
    localModel:async s=>{ prompt=s;return s.replace('We study binary classification with','我们研究二进制分类，使用').replace(' and ',' 和 ') },
    fallback:()=>assert.fail('意外回退'),translate:()=>assert.fail('意外调用 Chrome')
  }
  const [block]=parts(original)
  const translated=await block.translate(model)
  assert.ok(prompt.includes('binary classification') && !prompt.includes('measure') && !prompt.includes('x_i'))
  assert.equal(block.original,original)
  assert.match(translated,/二分类/)
  for(const token of ['$x_i$','`measure()`','[9]']) assert.ok(translated.includes(token))
})

test('本机模型丢失数值则重试或明确回退，不接受错误单位和缺失的标记',async()=>{
  for(const [input,bad] of [
    ['The measured volume is 21 Gb.','观测到的流量为21 GB。'],
    ['Approval was not granted for this request.','请求已获批。'],
    ['The change affected 5% of samples [9].','变动影响了5%的样本。']
  ]) {
    let rejected=0
    const result=await parts(input)[0].translate({localModel:async()=>bad,fallback:()=>{rejected++},translate:async s=>s})
    assert.equal(rejected,1)
    assert.notEqual(result,bad)
    for(const token of input.match(/21 Gb|5%|\[9\]/g)||[]) assert.ok(result.includes(token),token)
  }
})

test('本机模型收到的是相对比较，不改变对照原文或把占比改成增幅',async()=>{
  const orig='The cost is no greater than 12% more than the baseline.'
  const [block]=parts(orig)
  const output=await block.translate({
    localModel:async s=>{
      assert.match(s,/at most 12% higher than/i)
      return '成本最多比基线高 12%。'
    },fallback:()=>assert.fail('比较关系误判')
  })
  assert.equal(block.original,orig)
  assert.deepEqual(review(orig,output),[])
  const ratio='The cost is no more than 12% of the original amount.'
  await parts(ratio)[0].translate({localModel:async s=>{ assert.equal(s,ratio);return '成本不超过原来的 12%。' },fallback:()=>assert.fail('不应回退')})
})

test('英语以外及云端精译不会触发 Ollama 请求',()=>{
  const w=testWorld(),signal=new AbortController().signal
  for (const [from,to,cloud,model] of [['en','zh',false,null],['en','zh',true,{}],['en','fr',false,{}],['ja','zh',false,{}]]) {
    const engine=w.engineFor(from,to,true,cloud,signal,()=>{},model)
    assert.equal(engine.localModel,undefined)
  }
})

test('本机模型连接中断只尝试一次，不重试云端，取消操作继续生效',async()=>{
  const world=testWorld(), abort=new AbortController(), model={offline:false,fallbacks:0}
  let attempts=0
  world.chrome.runtime={connect(){attempts++;throw Error('连接失败')}}
  const engine=world.engineFor('en','zh',true,false,abort.signal,()=>{},model)
  assert.equal(await engine.localModel('Example A'),null)
  assert.equal(await engine.localModel('Example B'),null)
  assert.equal(attempts,1)
  assert.ok(model.offline)
  abort.abort()
  await assert.rejects(engine.localModel('Example C'),{name:'AbortError'})
})


test('同一词在代码、硬件和普通上下文中的不同含义',()=>{
  assert.equal(repairTerms('We read cellular IPs.','我们读取细胞 IP。'),'我们读取蜂窝网络 IP。')
  assert.equal(repairTerms('The application form describes a plant cell.','表格描述一个植物细胞。'),'表格描述一个植物细胞。')
  assert.equal(repairTerms('A typed function takes a double pointer.','函数接收双指针。'),'函数接收二级指针。')
  assert.equal(repairTerms('A cast between these types is an upcast.','铸件属于上传。'),'类型转换属于向上转型。')
  assert.equal(repairTerms('We upload a cast photo.','我们上传演员照片。'),'我们上传演员照片。')
  assert.equal(repairTerms('The runtime sanitizer is disabled.','消毒剂已关闭。'),'运行时错误检测器已关闭。')
  assert.equal(repairTerms('We bought a bottle of hand sanitizer.','我们买了消毒剂。'),'我们买了消毒剂。')
  assert.equal(repairTerms('We use a container image.','我们使用容器镜像。'),'我们使用容器镜像。')
  assert.equal(repairTerms('These static analysis tools support RTOSes.','这些静态分析工具支持 RTOSE。'),'这些静态分析工具支持 RTOS。')
  assert.deepEqual(review('We selected a 16th of the samples.','我们选了样本的 1/16。'),[])
  assert.deepEqual(review('We selected a 16th of the samples.','我们选了样本的 16 分之一。'),[])
  assert.ok(review('We selected a 16th of the samples.','我们选了16个样本。').includes('数字或百分比'))
  assert.ok(review('No more than 8 users.','8 名用户。').includes('否定条件'))
  assert.deepEqual(review('No fewer than 8 users.','至少 8 名用户。'),[])
  assert.ok(review('The team did not see a pattern suggesting a significant change.','未发现一致模式，表明存在明显改变。').includes('否定的适用范围'))
})

// The worker has no access to an actual browser, network, key or local model.
function fakeService(send) {
  const fs=require('node:fs'),vm=require('node:vm')
  const chrome={
    runtime:{onConnect:{addListener(){}},onMessage:{addListener(){}},id:'fixture',getURL:k=>'chrome-extension://fixture/'+k},
    permissions:{contains:async p=>p.origins[0]==='http://127.0.0.1/*'},
    storage:{local:{get:async()=>({hyMt:true})}}
  }
  const world=vm.createContext({chrome,fetch:send,TextDecoderStream,AbortController,DOMException,setTimeout,clearTimeout})
  function read(name) {vm.runInContext(fs.readFileSync(__dirname+'/'+name,'utf8'),world,{filename:name})}
  world.importScripts=(...files)=>files.forEach(read)
  read('service.js')
  return world
}
test('精译仅访问固定本机端口，分片合并中文，拒绝改地址和模型',async()=>{
  const calls=[]
  const world=fakeService(async(url,opts)=>{
    calls.push([url,opts])
    const bytes=new TextEncoder().encode('{"response":"你好","done":false}\n{"response":"。","done":true,"done_reason":"stop"}')
    return new Response(new ReadableStream({start(controller){
      controller.enqueue(bytes.slice(0,15));controller.enqueue(bytes.slice(15));controller.close()
    }}))
  })
  const answer=await world.localRequest({},{
    action:'translate',text:'We measured binary classification accuracy.',technical:true,
    url:'https://example.org/',model:'other'
  },new AbortController())
  assert.equal(answer.result,'你好。')
  const [[url,opts]]=calls
  assert.equal(url,'http://127.0.0.1:11434/api/generate')
  assert.equal(opts.redirect,'error')
  assert.equal(opts.credentials,'omit')
  const body=JSON.parse(opts.body)
  assert.equal(body.model,'leafread-hymt3:7b')
  assert.ok(!Object.hasOwn(opts.headers,'Authorization'))
  assert.match(body.prompt,/二分类/)
  assert.ok(!body.prompt.includes('example.org'))
  assert.ok(!world.validSender({id:'other',frameId:0,url:'https://www.overleaf.com/project/example'}))
  assert.ok(!world.validSender({id:'fixture',frameId:1,url:'https://www.overleaf.com/project/example'}))
})
test('服务未授权、功能关闭、保留符号和截断响应均不得冒充完整译文',async()=>{
  let count=0
  const w=fakeService(async()=>{ count++;return new Response('{"done":true,"done_reason":"length","response":"不完整"}\n') })
  const translate=text=>w.localRequest({}, {action:'translate',text},new AbortController())
  await assert.rejects(translate('<|eos|>'),/未启用|格式/)
  w.chrome.storage.local.get=async()=>({})
  await assert.rejects(translate('Test'),/未启用/)
  w.chrome.storage.local.get=async()=>({hyMt:true})
  assert.equal(count,0)
  await assert.rejects(translate('Test'),/完整/)
  w.chrome.permissions.contains=async()=>false
  await assert.rejects(translate('Test'),/授权/)
  assert.equal(count,1)
})


test('PDF 上下文只导出主题开关，不转交相邻文本，不影响云端',async()=>{
  const w=testWorld()
  const context='Private context phrase. The C compiler builds the source code. The graph has vertices and edges.'
  const topics=w.documentTopics(context)
  assert.deepEqual(Object.keys(topics).sort(),['ecosystem','forum','graph','learning','malware','measurement','media','network','permissions','programming'])
  assert.ok(topics.graph && topics.programming)
  assert.ok(Object.values(topics).every(v=>typeof v==='boolean'))
  const source='The team evaluated these functions on Tuesday.'
  const item={text:source,paper:true,topics}
  const plan=await w.planTranslation(item,'en','zh',false,new AbortController().signal)
  let captured
  const translated=await plan.blocks[0].translate({
    localModel:async (text,hints)=>{captured={text,hints};return '团队在周二评估了这些功能。'},
    fallback:()=>assert.fail('意外回退')
  })
  assert.match(translated,/函数/)
  assert.equal(captured.text,source)
  assert.equal(captured.hints.programming,true)
  assert.ok(!JSON.stringify(captured).includes('Private'))
  const cloud=await w.planTranslation(item,'en','zh',true,new AbortController().signal)
  assert.equal(await cloud.blocks[0].translate(echo),source)
  assert.equal(repairTerms('The hardware components are isolated.','硬件组件相互隔离。',topics),'硬件组件相互隔离。')
  assert.equal(repairTerms('These components contain many edges.','这些组件有许多边缘。',topics),'这些连通分量有许多边。')
  assert.equal(repairTerms('A proxy function handles traffic.','代理功能处理流量。',topics),'代理功能处理流量。')
  assert.equal(repairTerms('The user recorded character deletions.','用户记录了字符缺失。'),'用户记录了字符删除。')
  assert.equal(repairTerms('Cellular IPs were logged.','已记录移动 IP。'),'已记录蜂窝网络 IP。')
})

test('模型保留带引文的软件名，拒绝把错误响应写回原文',async()=>{
  const item='We evaluated the release of “Simple Sample Suite” [12] in the laboratory.'
  const block=parts(item)[0]
  const result=await block.translate({
    localModel:async prompt=>{
      assert.ok(!prompt.includes('Simple Sample Suite'))
      return '我们评估了'+prompt.match(/\[\d+\]/g).join(' ')+'。'
    },
    fallback:()=>assert.fail('保护标记未恢复')
  })
  assert.equal(block.original,item)
  assert.ok(result.includes('“Simple Sample Suite”')&&result.includes('[12]'))
})


test('月份、十进制数量级与并列强调不会被误认为新增数字或否定',()=>{
  assert.deepEqual(review('The public data is from July 1st of 2024.','公开数据来自2024年7月1日。'),[])
  assert.deepEqual(review('In June 2020 we counted 1M MAU.','2020年6月统计为100万月活跃用户。'),[])
  assert.ok(review('The data is from July 1st of 2024.','数据来自2024年8月1日。').includes('数字或百分比'))
  assert.deepEqual(review('Not only developers but also users agreed.','开发者和用户都表示同意。'),[])
  assert.ok(review('Not only was it slow, it did not finish.','运行缓慢，也顺利完成。').includes('否定条件'))
  assert.equal(repairTerms('Only mobile devices have cellular IPs.','仅移动设备拥有移动 IP。'),'仅移动设备拥有蜂窝网络 IP。')
})

test('遇到缩写重试时只恢复软标记，不触碰行内代码中的中文',async()=>{
  const orig='We checked cellular IPs with `format("细胞 IP")` [7].'
  let calls=0
  const actual=await parts(orig)[0].translate({
    localModel:async text=>{
      calls++
      if(calls===1) return '遗漏了引文。'
      return text.replace('We checked cellular','我们检查了移动').replace(' with ','，使用')
    },
    fallback:()=>assert.fail('本机重试应成功')
  })
  assert.equal(calls,2)
  assert.ok(actual.includes('蜂窝网络 IP'))
  assert.ok(actual.includes('`format("细胞 IP")`'))
  assert.ok(actual.includes('[7]'))
})

test('PDF 比较符附近编码损坏时提示核对，不从未知字形推断等式',()=>{
  const {damagedRelation}=require('./text.js')
  for (const raw of ['x \u0003 = y','a \uE007< b','α \ufffd ≥ β','a =\u0002 b']) {
    assert.ok(damagedRelation(raw))
  }
  for (const raw of ['x ≠ y', 'a = b','a \n= b','x < 7', 'x \u0003 y']) assert.ok(!damagedRelation(raw))
})

test('区分问答网站与内存错误，区分论坛讨论串与工作线程',async()=>{
  const src='A developer on Stack Overflow described a stack overflow in the service.'
  let seen
  const [block]=parts(src)
  const zh=await block.translate({localModel:async s=>{
    seen=s
    return '一位开发者在'+s.match(/\[\d+\]/)[0]+'上描述了服务中的栈溢出。'
  },fallback:()=>assert.fail('不应回退')})
  assert.equal(block.original,src)
  assert.ok(seen.includes('a stack overflow')&&!seen.includes('Stack Overflow'))
  assert.equal(zh,'一位开发者在Stack Overflow上描述了服务中的栈溢出。')
  assert.equal(lookupTerm('stack overflow'),'栈溢出')
  assert.match(lookupTerm('Stack Overflow'),/问答网站/)
  assert.equal(glossaryFor('The process terminated due to a stack overflow.').get('stack overflow'),'栈溢出')
  assert.equal(repairTerms('A thread with two answers.','一个有两条回答的线程。'),'一个有两条回答的讨论串。')
  assert.equal(repairTerms('The worker thread waited for replies.','工作线程等待回复。',{forum:true}),'工作线程等待回复。')
  assert.ok(!glossaryFor('These threads acquire a mutex.',{forum:true}).has('threads'))
})

test('拨号与程序调用并存时不覆盖已有正确译文',()=>{
  for (const [s,t] of [
    ['The dialer requests permission before placing a call.','拨号器在发起通话前请求权限。'],
    ['The API call initiates a phone call.','API 调用发起通话。'],
    ['The mobile app requests permission to make a voice call.','移动应用申请语音通话权限。']
  ]) assert.equal(repairTerms(s,t),t)
  assert.equal(repairTerms('The system call requires a permission.','系统呼叫需要权限。'),'系统调用需要权限。')
  assert.equal(glossaryFor('The app opens a dialer to initiate a call.').get('call'),'通话')
  assert.equal(glossaryFor('The API call requires a permission.').get('API call'),'API 调用')
})

test('同一短词按学科和邻近搭配消歧，保留技术反例',()=>{
  const {documentTopics}=require('./text.js')
  const ui=documentTopics('The app displays a permission dialog and explains location access.')
  const p=glossaryFor('This button dismisses the rationale.',ui)
  assert.match(p.get('rationale'),/权限/)
  assert.equal(p.get('dismisses'),'关闭')
  assert.ok(!glossaryFor('The rationale behind the decision.',ui).has('rationale'))
  assert.ok(!glossaryFor('We asked the model for a rationale.').has('rationale'))
  assert.equal(glossaryFor('This package has many dependents.',{ecosystem:true}).get('dependents').includes('依赖'),true)
  assert.ok(!glossaryFor('The insurance covers dependents.',{ecosystem:true}).has('dependents'))
  assert.equal(glossaryFor('The sampling bias was small.',{media:true}).get('bias'),undefined)
  assert.equal(repairTerms('Evaluation accuracy increased.','评估精度提高。',{learning:true}),'评估准确率提高。')
  assert.equal(repairTerms('We report sensor accuracy.','我们报告传感器精度。',{learning:true}),'我们报告传感器精度。')
  assert.equal(glossaryFor('We counted 52 downloads of just two packages.').get('52 downloads'),'52次下载')
})

test('数词、负号和维数的核对保留真错误，合法汉语数量不回退',async()=>{
  for(const [en,zh] of [
    ['We keep the top-6 entries.','我们保留前6项。'],
    ['We use a 2-dimensional projection.','我们使用二维投影。'],
    ['The layer is 1-dimensional.','该层是一维的。']
  ]) {
    assert.deepEqual(review(en,zh),[])
    assert.equal(await parts(en)[0].translate({localModel:async()=>zh,fallback:()=>assert.fail('不应回退')}),zh)
  }
  for (const [en,zh] of [
    ['The layer is 3-dimensional.','该层是二维的。'],
    ['The gain was −4%.','增益为4%。'],
    ['Keep the top-7 entries.','保留前6项。']
  ]) assert.ok(review(en,zh).includes('数字或百分比'))
})

test('数字相同也要核对起点终点及变化幅度',()=>{
  const cases=[
    ['The rate fell from 42% to 21%.','比例从21%降至42%。','比例从42%降至21%。'],
    ['Latency decreased by 11%.','延迟降至11%。','延迟下降了11%。'],
    ['Accuracy increased to 94%.','准确率提高了94%。','准确率提高至94%。'],
    ['The rate fell by 2.1%.','比例增加了2.1%。','比例下降了2.1%。']
  ]
  for (const [en,wrong,right] of cases) {
    assert.ok(review(en,wrong).some(x=>/起始值|变化幅度/.test(x)),en)
    assert.deepEqual(review(en,right),[],en)
  }
})

test('统计不显著、证据不足和部分否定不可译成断言',()=>{
  for(const [en,wrong,right] of [
    ['We found no evidence that the cost increased.','我们证明了成本没有上升。','我们没有找到表明成本上升的证据。'],
    ['We found no significant difference.','我们没有发现差异。','我们未发现显著差异。'],
    ['We cannot rule out a delay.','我们可以排除延迟。','我们不能排除延迟。'],
    ['None of the controls were enabled.','并非所有控件都已启用。','所有控件均未启用。'],
    ['The event was associated with longer delays.','该事件导致了更长的延迟。','这一事件与延迟更长有关。']
  ]) {
    assert.ok(review(en,wrong).length,en)
    assert.deepEqual(review(en,right),[],en)
  }
})

test('长句优先完整提交，正常短句和其他语种保留原分块方式',async()=>{
  const w=testWorld(),signal=new AbortController().signal
  const s='We evaluated the performance of '+('different models, '.repeat(38))+'and their variants under identical conditions.'
  assert.ok(s.length>650 && s.length<1200)
  const plan=async (wholeSentences,from='en')=>w.planTranslation({text:s,paper:true,wholeSentences},from,'zh',false,signal)
  const full=await plan(true)
  assert.equal(full.blocks.length,1)
  assert.equal(full.blocks[0].original,s)
  assert.ok((await plan(false)).blocks.length>1)
  assert.ok((await plan(true,'fr')).blocks.length>1)
  const long='An example with several clauses, '+s.repeat(2)
  assert.equal(parts(long).map(b=>b.original).join('').replace(/\s/g,''),long.replace(/\s/g,''))
})


test('only 限定对象，排除 only if、not only 和方法本身',async()=>{
  const compare=async (en,zh)=>{
    let seen
    const [block]=parts(en)
    await block.translate({translate:async s=>{seen=s;return zh}})
    assert.equal(block.original,en)
    return seen
  }
  const en='Only complete entries were retained by checking the timestamps.'
  const zh='通过检查时间戳，仅保留了完整的条目。'
  assert.equal(await compare(en,zh),'By checking the timestamps, only complete entries were retained.')
  assert.ok(review(en,'仅通过检查时间戳，才保留了完整条目。').includes('仅限的对象'))
  for (const [s,t] of [
    ['Only if the user agrees are records selected by applying this rule.','只有用户同意，才会通过应用该规则选择记录。'],
    ['Only by checking the timestamps were entries retained.','只有通过检查时间戳才能保留条目。'],
    ['Not only records were selected by applying this rule.','通过应用该规则选中的不只是记录。']
  ]) assert.equal(await compare(s,t),s)
})

test('分清动作执行者，保留过去时和不确定性',()=>{
  const w=testWorld()
  const en='We check the information used by clients to select a server.'
  assert.equal(w.focusedInput(en),'We check the information that clients use to select a server.')
  for(const s of [
    'We checked the information used by clients to select a server.',
    'We check the information previously used by clients to select a server.',
    'The data might be used by clients to select a server.',
    'We identify which server is used by clients to process the request.'
  ]) assert.equal(w.focusedInput(s),s)
})

test('上下限与百分点的正反例，包括同一数字指代不同组',()=>{
  for(const [en,correct,opposite] of [
    ['at least','至少','至多'],['at most','最多','不少于'],
    ['no fewer than','不少于','低于'],['no more than','不超过','至少'],
    ['not more than','不超过','超过'],['not less than','不低于','少于'],
    ['more than','超过','小于'],['less than','低于','高于']
  ]) for (const n of ['6','10.5%','21%']) {
    const s='We recorded '+en+' '+n+'.'
    assert.ok(!review(s,'我们记录了'+correct+n+'。').includes('上下限方向'),s)
    assert.ok(review(s,'我们记录了'+opposite+n+'。').includes('上下限方向'),s)
  }
  assert.deepEqual(review('We selected at least 6 sites and at most 6 hosts.','我们选择了至少6个站点和至多6台主机。'),[])
  assert.deepEqual(review('Latency fell by 12% and rose by 12%.','延迟下降了12%，又上升了12%。'),[])
  assert.deepEqual(review('The difference was 4 percentage points.','相差4个百分点。'),[])
  assert.ok(review('The difference was 4 percentage points.','相差4。').includes('百分比与百分点'))
})

test('保留带定位信息的引用，提醒抽取缺字，绝不猜测缺失的符号',async()=>{
  const src='The results appear in [13, App. D] and [24, Sec. 2.3].'
  const [block]=parts(src)
  assert.equal(block.original,src)
  const t=await block.translate({localModel:async s=>{
    assert.doesNotMatch(s,/App\.|Sec\./)
    return '结果见[10001]和[10002]。'
  },fallback:()=>assert.fail('引文不应回退')})
  assert.equal(t,'结果见[13, App. D]和[24, Sec. 2.3]。')
  for (const broken of ['We report the difference between and the other condition.', 'See [8, App.', 'The space is (U, V, ).']) {
    assert.ok(review(broken,broken).includes('原文可能缺失的词或符号'))
  }
  assert.ok(!review('The space is (U, V, W).','空间为(U, V, W)。').length)
})

test('多个事件的计量单位不能落到实体上，提示中不留待补的省略号',()=>{
  const g=glossaryFor('We compared 37 updates of three tools with 42 downloads of two libraries.')
  assert.equal(g.get('37 updates'),'37次更新')
  assert.equal(g.get('42 downloads'),'42次下载')
  for(const [en,topics] of [['It works only if the user agrees.',{}],['A project forked from the original repository.',{programming:true}],['We measure sensitivity to changes during training.',{learning:true}]]) {
    assert.ok([...glossaryFor(en,topics).values()].every(t=>!t.includes('…')))
  }
})

test('对照多义词和依赖方向，不把统计或日常用词替换为软件术语',()=>{
  const d=glossaryFor('We counted ten dependents of this library and only two direct dependencies.')
  assert.equal(d.get('dependents'),'依赖方')
  assert.equal(d.get('direct dependencies'),'直接依赖')
  assert.ok(!glossaryFor('We asked participants about dependents covered by their family insurance.',{ecosystem:true}).has('dependents'))
  assert.ok(!glossaryFor('Sensor accuracy dropped as ambient temperature rose.',{learning:true}).has('temperature'))
  assert.ok(!glossaryFor('Our database replication experiment succeeded.').has('replication'))
  assert.equal(repairTerms('The paper considers gender bias classification.','论文讨论性别偏差分类。',{media:true}),'论文讨论性别偏差分类。')
  assert.equal(repairTerms('We measured numerical precision as well as model accuracy.','我们测量了数值精度和模型准确率。',{learning:true}),'我们测量了数值精度和模型准确率。')
})


test('Chrome 启动时只在确认语言包已就绪后自动恢复，不重复触发下载',async()=>{
  const w=testWorld()
  w.navigator={userActivation:{isActive:true}}
  const events=[]
  let count=0
  w.Translator={
    availability:async()=>{events.push('check');return events.length<4?'downloadable':'available'},
    create:async()=>{
      events.push('create')
      if (++count===1) throw new DOMException('Cold start','NotSupportedError')
      return {destroy(){},translate:async()=> '成功'}
    }
  }
  const engine=w.engineFor('en','zh',false,false,new AbortController().signal,()=>{})
  assert.equal(await engine.translate('Example'),'成功')
  assert.deepEqual(events,['check','create','check','check','create'])
})

test('等待语言包时取消请求，或语言包仍未就绪，不创建第二个引擎',async()=>{
  for(const stop of [true,false]){
    const w=testWorld(),controller=new AbortController()
    w.navigator={userActivation:{isActive:true}}
    let created=0
    w.Translator={
      availability:async()=>'downloadable',
      create:async()=>{
        created++
        if (stop) setTimeout(()=>controller.abort(),10)
        throw new DOMException('Unavailable','NotSupportedError')
      }
    }
    const e=w.engineFor('en','zh',false,false,controller.signal,()=>{})
    await assert.rejects(e.translate('Example'),stop ? {name:'AbortError'} : /语言包未就绪/)
    assert.equal(created,1)
  }
})

test('Chrome 快译先核对每句中的数量与否定，再决定是否分句重译',async()=>{
  const source='The committee read 28 proposals. It rejected 6 submissions.'
  const calls=[]
  const zh=await parts(source)[0].translate({translate:async s=>{
    calls.push(s)
    return s===source ? '委员会阅读了6份提案。委员会否决了28份申请。' :
      s.includes('28') ? '委员会阅读了28份提案。':'委员会否决了6份申请。'
  }})
  assert.equal(calls.length,3)
  assert.equal(zh,'委员会阅读了28份提案。委员会否决了6份申请。')
  let n=0
  await parts(source)[0].translate({translate:async s=>{n++;return '委员会阅读了28份提案。委员会否决了6份申请。'}})
  assert.equal(n,1)
})

test('浏览器直译区分能访问与是否授权，不改动原文或受保护代码',async()=>{
  const w=testWorld()
  assert.equal(w.localInput('The system grants users access to files.'),'The system allows users to access files.')
  assert.equal(w.localInput('They did not grant clients access to content.'),'They did not allow clients to access content.')
  assert.equal(w.localInput('The grant program continues.'),'The grant program continues.')
  assert.match(w.localInput('Defining a rule does not ensure enforcement.'),/does not ensure that the rule is enforced/)
  assert.match(w.localInput('Existing scanners may miss new errors.'),/may fail to detect new errors/)
  assert.equal(w.localInput('We miss working with our old tools.'),'We miss working with our old tools.')
  const input='An auditor uses shell commands with `run_check()`.'
  const [block]=parts(input)
  const result=await block.translate({translate:async s=>s.replace('An auditor uses','审计员使用').replace('shell commands','外壳命令')})
  assert.equal(block.original,input)
  assert.match(result,/Shell 命令/)
  assert.match(result,/`run_check\(\)`/)
})

test('快译按上下文区分人的脆弱性、程序漏洞及网络规则执行',()=>{
  assert.equal(repairTerms('Personal vulnerability is related to emotional stress.','个人漏洞与情绪压力相关。'),'个人脆弱性与情绪压力相关。')
  assert.equal(repairTerms('A software vulnerability exposed personal data.','软件漏洞暴露了个人数据。'),'软件漏洞暴露了个人数据。')
  assert.equal(repairTerms('The routing policy requires enforcement.','路由政策要求执法。'),'路由政策要求执行。')
  assert.equal(repairTerms('The police rely on law enforcement networks.','警方依靠执法网络。'),'警方依靠执法网络。')
})

test('快译修复术语时保护研究语境和标识符',async()=>{
  const w=testWorld()
  assert.equal(w.refine('Human-in-the-loop (HITL) approval is required.','需要人工循环 (HITL) 批准。',{}),'需要人工审批（HITL）。')
  assert.equal(w.refine('We measure the accuracy of large language models.','测量大型语言模型的准确率。',{}),'测量大语言模型的准确率。')
  assert.equal(w.refine('The commands calculate the size of a shell.','这些命令计算外壳的尺寸。',{}),'这些命令计算外壳的尺寸。')
  assert.equal(w.localInput('We count all dependents of this module.'),'We count all downstream packages that depend on this module.')
})


test('浏览器快译按技术语境校正计数对象、课程和行政语境',()=>{
  const w=testWorld()
  assert.equal(w.localInput('We observed 24 updates of packages.'),'We observed 24 updates to packages.')
  assert.equal(w.localInput('We observed two out six trials.'),'We observed two of the six trials.')
  assert.equal(w.localInput('Applications grew out of research.'),'Applications grew out of research.')
  assert.equal(repairTerms('A joint distribution.','关节分布。'),'联合分布。')
  assert.equal(repairTerms('A stance detection model.','姿态检测模型。'),'立场检测模型。')
  assert.equal(repairTerms('We studied a robotic arm.','机器人的关节分布。'),'机器人的关节分布。')
  assert.equal(repairTerms('The library has new packages.','这个库有新包裹。',{ecosystem:true}),'这个库有新软件包。')
  assert.equal(repairTerms('The delivery included two packages.','快递包含两个包裹。',{ecosystem:true}),'快递包含两个包裹。')
})

test('不将代码中的注入误译为医疗注射，保留非技术语境',()=>{
  const w=testWorld()
  assert.equal(w.refine('The audit identified an injection vulnerability.','审计识别了注射漏洞。',{}),'审计识别了注入漏洞。')
  assert.equal(w.refine('The trial included an injection.','试验包含一次注射。',{}),'试验包含一次注射。')
})

test('调整严重性评级不等于实际降低严重程度',()=>{
  const source='Reviewers revised the severity ratings of these issues.'
  assert.equal(repairTerms(source,'评审员修改了问题的严重程度。'),'评审员修改了问题的严重程度评级。')
  assert.equal(repairTerms(source,'评审员更改了严重程度评分。'),'评审员更改了严重程度评分。')
  assert.equal(repairTerms('The impact decreased in severity.','影响的严重程度降低了。'),'影响的严重程度降低了。')
})
