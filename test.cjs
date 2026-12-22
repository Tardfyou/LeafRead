const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {parts,cleanPDF,review} = new Function(fs.readFileSync(__dirname+'/text.js','utf8')+';return {parts,cleanPDF,review}')()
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
