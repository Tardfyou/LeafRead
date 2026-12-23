// One vocabulary for selection lookup, local checks and translation prompts.
// Build once per extension context. Keep all English offsets in the original.
const leafTerms = (() => {
  const terms = typeof module !== 'undefined' ? require('./lexicon.js') : securityLexicon

  // Only inflect count nouns. In particular, do not match partial identifiers.
  const countNouns = new Set([
    'account','activity','actor','address','administrator','adversary','advisory','agent','agreement',
    'alarm','alert','algorithm','alias','alignment','allocator','analysis','analyst','analyzer',
    'annotation','answer','api','app','application','approach','architecture','argument','arm',
    'artifact','assertion','asset','assignment','assistant','assumption','attack','attacker','attempt',
    'attribute','audit','authenticator','author','authority','autoencoder','average','base','batch','bias',
    'binary','block','blocker','blocklist','board','body','botnet','bound','boundary','branch','breach',
    'broker','browser','bucket','budget','buffer','bug','bypass','cache','call','callback','candidate','capability',
    'case','cast','category','certificate','chain','challenge','change','channel','check','checker',
    'checkpoint','chip','class','classifier','client','cluster','codebase','codebook','coder',
    'coefficient','collector','command','comment','commit','committee','compiler','component',
    'compartment','compromise','computation','confounder','concept','concern','condition','configuration','confirmation',
    'connection','constraint','consumer','container','context','contract','contribution','control',
    'controller','cookie','core','corpus','correlation','count','counter','counterexample','crate',
    'credential','criterion','curve','cycle','dashboard','database','dataset','decision','declaration',
    'default','defense','definition','delay','dependency','dependent','deployment','description','descriptor',
    'design','detector','developer','device','diagram','dimension','direction','directory',
    'disassembler','discovery','dispatcher','distance','distribution','document','domain','dominator',
    'downcast','driver','duration','edge','effect','element','email','embedding','endpoint','engine',
    'ensemble','entry','environment','epoch','error','estimate','estimator','evaluation','event',
    'example','exception','execution','experiment','expert','expression','extension','extractor',
    'factor','failure','family','feature','field','file','filter','fingerprint','fix','flag','fork','flaw',
    'flow','form','format','formula','frame','framework','function','gate','gateway','gesture','goal',
    'grant','graph','group','guarantee','guard','guardrail','guide','guideline','handler','handshake',
    'harness','hash','head','header','hook','host','hostname','hyperparameter','hypervisor','hypothesis',
    'id','identifier','identity','image','implementation','implication','incident','index','indicator',
    'initialization','input','inspection','installation','instance','instruction','integer','intent',
    'interaction','interface','interpretation','interval','intervention','interview','interviewee',
    'interviewer','intrusion','invariant','invocation','issue','iteration','key','keyboard','keyword',
    'label','language','lattice','law','layer','leak','level','library','lifecycle','lifetime','limit',
    'limitation','line','link','list','load','location','lock','lockfile','log','login','logout',
    'lookup','loop','machine','manager','manifest','manufacturer','map','mapping','matcher','matrix',
    'measurement','mechanism','memory','message','method','metric','microbenchmark','microcontroller',
    'mismatch','miss','mode','model','moderator','module','monitor','mutex','name','nameserver','namespace',
    'negative','neighbor','network','node','notification','number','object','objective','obligation',
    'observation','observer','operation','operator','opportunity','option','order','outcome','outlet','output',
    'owner','package','page','pair','parameter','parser','participant','party','pass','passkey',
    'passphrase','password','patch','path','pathway','pattern','period','permission','phone','pipeline',
    'plane','platform','point','pointer','policy','pool','population','port','positive','post','postdominator',
    'prediction','predictor','preference','prefix','primitive','principle','privilege','problem',
    'procedure','process','processor','product','profile','program','project','prompt','property',
    'protocol','provider','proxy','publication','purpose','query','question','queue','range','rate','rationale',
    'read','record','recording','reduction','reference','region','register','registration','registry',
    'relation','relationship','release','report','repository','representation','request','requirement',
    'resolver','resource','respondent','response','restriction','result','review','reviewer','risk',
    'route','router','rule','runner','runtime','sample','sanitizer','scenario','schema','scheme','score',
    'screen','script','secret','section','segment','selection','sensor','sequence','server','service',
    'session','set','setting','signal','signature','sink','site','size','slice','snackbar','snapshot',
    'snippet','solution','solver','source','specification','split','stack','standard','state',
    'statement','station','statistic','step','store','strategy','stream','strength','string','study',
    'subagent','subdomain','subgraph','subject','submission','subset','subword','summary','survey',
    'switch','symbol','system','table','target','task','team','technique','term','test','testbed',
    'thread','threat','threshold','timeout','token','tokenizer','tool','trace','tracker','transaction',
    'transcript','transfer','transition','translation','tree','trial','trigger','type','unit','upcast',
    'update','usage','user','username','value','variable','variant','vector','vendor','verdict',
    'verification','version','vertex','violation','visit','visitor','vulnerability','webpage','website',
    'webview','window','worklist','write',
  ])
  const irregularPlurals = new Map(Object.entries({
    analysis:'analyses',automaton:'automata',criterion:'criteria',hypothesis:'hypotheses',
    index:'indices',matrix:'matrices',vertex:'vertices',corpus:'corpora',axis:'axes'
  }))
  const variants = new Map(Object.entries(terms))
  const singularForms = new Map()
  for (const [en,zh] of Object.entries(terms)) {
    const last = en.split(/[ -]/).at(-1)
    if (!countNouns.has(last) && !irregularPlurals.has(last)) continue
    const ending = irregularPlurals.get(last) || (/[^aeiou]y$/.test(last) ? last.slice(0,-1)+'ies' :
      last+(/(?:s|ch|sh|x|z)$/.test(last)?'es':'s'))
    const plural = en.slice(0,-last.length)+ending
    if (!variants.has(plural)) variants.set(plural,zh)
    if (variants.get(plural)===zh) singularForms.set(plural,en)
  }
  // Index by complete words. Hyphens and spaces can change across PDF lines,
  // but punctuation, identifiers and paragraph breaks must stop a phrase.
  const termIndex = new Map()
  const termWords = /\w+(?:['’]\w+)?|[()]/gi
  const wordKey = word => word.toLowerCase().replace('’',"'")
  for (const [key,zh] of variants) {
    let branch = termIndex
    for (const word of key.match(termWords)) {
      const token = wordKey(word)
      if (!branch.has(token)) branch.set(token,new Map())
      branch = branch.get(token)
    }
    branch.term ??= {key,zh}
  }

  function* termMatches(text) {
    const words = text.matchAll(termWords)
    // A phrase can be both a match and the beginning of a longer one.
    const pending = []
    function peek(i) {
      while (i>=pending.length) {
        const next=words.next()
        if (next.done) return
        pending.push(next.value)
      }
      return pending[i]
    }
    while (peek(0)) {
      let best, depth = 1, branch = termIndex, end = pending[0].index
      const start=end
      for (let i=0;branch.size;i++) {
        const m=peek(i)
        if (!m || (i && !/^[ \t‐‑–-]*$/.test(text.slice(end,m.index)))) break
        branch=branch.get(wordKey(m[0]))
        if (!branch) break
        end=m.index+m[0].length
        if (branch.term) {
          best={...branch.term,start,end,term:text.slice(start,end)}
          depth=i+1
        }
      }
      if (best) yield best
      pending.splice(0,depth)
    }
  }

  // Expand isolated, case-sensitive selections only. In running prose the
  // original acronym remains an identifier. Multiple established senses are
  // shown side by side instead of silently choosing one without context.
  const acronyms = Object.freeze({
    MCU:'微控制器',HAL:'硬件抽象层',ISA:'指令集架构',RTOS:'实时操作系统',RTOSes:'实时操作系统（复数）',
    UID:'用户标识符',PID:'进程标识符',SDN:'软件定义网络',PPS:'每秒数据包数 / 脉冲每秒',
    CDF:'累积分布函数',DTMC:'离散时间马尔可夫链',JNI:'Java 本地接口',RTTI:'运行时类型信息',
    TPR:'真阳性率',TNR:'真阴性率',FPR:'误报率（假阳性率）',FNR:'漏报率（假阴性率）',
    TP:'真阳性',FP:'假阳性（误报）',TN:'真阴性',FN:'假阴性（漏报）',
    ROC:'受试者工作特征曲线',AUC:'曲线下面积',AUROC:'ROC 曲线下面积',AUPRC:'精确率–召回率曲线下面积',
    ASR:'攻击成功率 / 自动语音识别',EER:'等错误率',FAR:'错误接受率',FRR:'错误拒绝率',
    NLP:'自然语言处理',LLM:'大语言模型',LLMs:'大语言模型',LMM:'大型多模态模型 / 线性混合模型',
    AI:'人工智能',GenAI:'生成式人工智能',ML:'机器学习',DNN:'深度神经网络',CNN:'卷积神经网络',
    RNN:'循环神经网络',GNN:'图神经网络',LSTM:'长短期记忆网络',SVM:'支持向量机',
    KNN:'K 近邻',GAN:'生成对抗网络',VAE:'变分自编码器',PCA:'主成分分析',
    RAG:'检索增强生成',RLHF:'基于人类反馈的强化学习',SFT:'监督微调',LoRA:'低秩适配',
    HITL:'人在回路',PoC:'概念验证',HCI:'人机交互',IoT:'物联网',IIoT:'工业物联网',
    VR:'虚拟现实',AR:'增强现实 / 自回归',IMU:'惯性测量单元',GPS:'全球定位系统',
    UI:'用户界面',UX:'用户体验',GUI:'图形用户界面',CLI:'命令行界面',SDK:'软件开发工具包',
    API:'应用程序编程接口',ABI:'应用二进制接口',IDE:'集成开发环境',OS:'操作系统',
    CPU:'中央处理器',GPU:'图形处理器',RAM:'随机存取存储器',MMU:'内存管理单元',
    JVM:'Java 虚拟机',JIT:'即时编译',FFI:'外部函数接口',IPC:'进程间通信',
    AST:'抽象语法树',CFG:'控制流图 / 上下文无关文法',DFG:'数据流图',DAG:'有向无环图',
    IR:'中间表示 / 信息检索',SSA:'静态单赋值',SMT:'模理论可满足性 / 同步多线程',
    SAST:'静态应用安全测试',DAST:'动态应用安全测试',SBOM:'软件物料清单',OSS:'开源软件',
    CVE:'通用漏洞与披露',CWE:'通用弱点枚举',CVSS:'通用漏洞评分系统',NVD:'美国国家漏洞数据库',
    CFI:'控制流完整性',ASLR:'地址空间布局随机化',UAF:'释放后使用',OOB:'越界 / 带外',
    RCE:'远程代码执行',XSS:'跨站脚本',CSRF:'跨站请求伪造',SSRF:'服务端请求伪造',
    DoS:'拒绝服务',DDoS:'分布式拒绝服务',IDS:'入侵检测系统',IPS:'入侵防御系统',
    WAF:'Web 应用防火墙',EDR:'终端检测与响应',SIEM:'安全信息与事件管理',
    MFA:'多因素认证','2FA':'双因素认证',SSO:'单点登录',OTP:'一次性密码',PIN:'个人识别码',
    IdP:'身份提供方',IAM:'身份与访问管理',RBAC:'基于角色的访问控制',ABAC:'基于属性的访问控制',
    ACL:'访问控制列表 / 计算语言学协会',PKI:'公钥基础设施',CA:'证书颁发机构',
    TLS:'传输层安全协议',HTTPS:'超文本传输安全协议',HTTP:'超文本传输协议',
    TCP:'传输控制协议',UDP:'用户数据报协议',DNS:'域名系统',BGP:'边界网关协议',
    IP:'互联网协议 / 知识产权',VPN:'虚拟专用网络',CDN:'内容分发网络',TTL:'生存时间',
    RTT:'往返时间',ISP:'互联网服务提供商',URI:'统一资源标识符',URL:'统一资源定位符',
    DOM:'文档对象模型',CORS:'跨源资源共享',CSP:'内容安全策略 / 约束满足问题',
    TEE:'可信执行环境',TCB:'可信计算基',TPM:'可信平台模块',HSM:'硬件安全模块',
    PII:'可识别个人身份的信息',GDPR:'《通用数据保护条例》',IRB:'机构审查委员会',
    DP:'差分隐私 / 动态规划',FL:'联邦学习 / 故障定位',CI:'置信区间 / 持续集成',
    MSE:'均方误差',RMSE:'均方根误差',MAE:'平均绝对误差',OCR:'光学字符识别'
  })

  function lookupTerm(text) {
    if (text==='Stack Overflow') return 'Stack Overflow（开发者问答网站）'
    if (Object.hasOwn(acronyms,text)) return text+' · '+acronyms[text]
    if (text.length > 160) return
    const exact=variants.get(text.toLowerCase())
    if (exact) return exact
    const first=termMatches(text).next().value
    return first?.start===0 && first.end===text.length ? first.zh : undefined
  }

  function replaceTerms(text, replace) {
    let out='', pos=0
    for (const {term,key,zh,start,end} of termMatches(text)) {
      out+=text.slice(pos,start)+replace(term,start,text,key,zh)
      pos=end
    }
    return out+text.slice(pos)
  }

  // Only replace attested mistranslations of the matching English phrase.
  // Correct alternatives (e.g. 隐私浏览 and 无痕浏览) are not failed checks.
  const misread = {
    'shoulder surfing': /肩(?:部|上)?冲浪|肩窥式冲浪/g,
    'shoulder-surfing': /肩(?:部|上)?冲浪/g,
    'shoulder-surfing resistant': /抗肩部冲浪的?|抗冲击(?=\s*(?:PIN|密码))/g,
    'recurrent neural network': /递归神经网络/g,
    'side-channel attack': /侧通道攻击|旁通道攻击/g,
    'side-channel attacks': /侧通道攻击|旁通道攻击/g,
    'true positive rate': /(?:True|真正的?|真)\s*正率|真正的?阳性率/gi,
    'true negative rate': /(?:True|真正的?|真)\s*负率|真正的?阴性率/gi,
    'true negative': /真负数|真正的?负数/g,
    'true positive': /真正的?正数|真正的?阳性/g,
    'false positive': /错误的?正数|错误的?阳性/g,
    'false negative': /错误的?负数|错误的?阴性/g,
    'account compromise': /(?:帐户|账户|账号)妥协/g,
    'clickjacking': /\bclickjacking\b/gi,
    'interface contract': /接口合约/g,
    'package-level': /包装级(?:别)?|包裹级(?:别)?/g,
    'line coverage': /线路覆盖率|线覆盖率/g,
    'runtime behavior': /运行时间行为/g,
    'inter-procedural': /程序间(?=(?:数据流|控制流|分析|调用))/g,
    'intra-procedural': /程序内(?=(?:微基准|数据流|控制流|分析|调用))/g,
    'semi-structured interview': /半结构化面试/g,
    'ecological validity': /生态有效性/g,
    'inter-coder reliability': /编码器间可靠性|编码者之间的可靠性/g,
    'code instrumentation': /代码检测|代码仪表(?:化)?|代码仪器(?:化)?/g,
    'instrumentation overhead': /仪器开销|仪表开销/g,
    'process isolation': /过程隔离/g,
    'ensemble model': /集合模型/g,
    'blocklist': /块列表/g,
    'uninitialized memory': /不初始化的?内存/g,
    'user presence': /用户存在/g,
    'security posture': /安全姿势/g,
    'content delivery network': /内容交付网络/g,
    'vantage point': /Vantage\s*点/gi,
    'data minimization principle': /数据最小化原理/g,
    'native service': /本机服务/g,
    'native app': /本机应用(?:程序)?/g,
    'breaking change': /突破性变化|中断(?:变化|更改|变更)|重大(?:变化|更改)/g,
    'stance detection': /姿态检测|姿势检测/g,
    'formal verification': /正式验证|正式核查/g,
    'joint distribution': /关节分布/g,
    'machine unlearning': /机器的?删除学习|机器取消学习|机器反学习|\bmachine unlearning\b/gi,
    'membership inference attack': /会员(?:推理|推断)攻击/g,
    'property inference attack': /财产(?:推理|推断)攻击/g,
    'saliency map': /显[著着]图|显著地图/g,
    'distributed training': /分布式培训/g,
    'inference risk': /推理风险/g,
    'private computation': /私人计算|私有计算/g,
    'human moderator': /人工调节器|人类调节器/g,
    'private fork': /(?:私人|私有)(?:分叉|分支|叉子)(?!仓库)/g,
    'softmax temperature': /软最大温度/g,
    'privacy resignation': /隐私(?:辞职|顺从|辞呈)/g,
    'artificial intelligence': /人造智能/g,
    'android flavor': /Android\s*风格/gi,
    'ratings count': /评分(?!数量|次数|总数)(?=最高|最多)/g,
    'rating count': /评分(?!数量|次数|总数)(?=最高|最多)/g,
    'multi-pass approach': /多通方法/g,
    'flow interaction graph': /流程交互图/g,
    'critical vertex': /临界顶点/g,
    'graph feature': /图表特征/g,
    'packet rate': /包装率|包裹率/g,
    'stripped binary': /(?:已)?剥离(?:的)?二进制文件/g,
    'vulnerable function': /易受攻击的功能|脆弱(?:的)?函数/g,
    'enclosing function': /封闭功能|封闭函数/g,
    'non-localized patch': /非本地化补丁/g,
    'variability analysis': /变异性分析/g,
    'expression analysis': /表达分析/g,
    'included header': /(?:所)?包含的(?:头部|标头)(?!文件)/g,
    'live-patching': /实时(?:打)?补丁/g,
    'large-spread ensemble': /(?:大传播|大扩展|大范围扩展?的?|大跨度|广泛分布的?|大型扩展|大范围)(?:集成模型|集成体|集合|集成)/g,
    'large-spread condition': /大范围条件|大传播条件|大跨度条件/g,
    'decision tree ensemble': /决策树集合/g,
    'decision stump ensemble': /决策树桩集合/g,
    'confidence margin': /置信余量/g,
    'application binary': /应用程序二进制数/g,
    'embedded crate': /嵌入式(?:木箱|板条箱)|\\bembedded crate[s]?\\b/gi,
    'peripheral crate': /外(?:围|设)板条箱/g,
    'binary classification': /二进制分类/g,
    'binary classifier': /二进制分类器/g,
    'multiclass classification': /多职业分类|多班级分类/g,
    'class label': /班级标签|课程标签/g,
    'decision tree': /决定树/g,
    'random forest': /随意森林/g,
    'false positive rate': /假正率|假阳性率|虚假阳性率|错误的阳性率/g,
    'false negative rate': /假负率|假阴性率|虚假阴性率|错误的阴性率/g,
    'classification accuracy': /分类准确性|分类精度/g,
    'clean sample': /干净的?样品|清洁的?样[品本]/g,
    'poisoned sample': /中毒的?样[品本]/g,
    'poisoned model': /中毒的?模型/g,
    'training sample': /培训样[本品]/g,
    'training set': /培训集/g,
    'training loss': /培训损失/g,
    'training phase': /培训阶段/g,
    'training epoch': /训练纪元|培训时代/g,
    'feature vector': /功能向量/g,
    'feature extraction': /功能提取/g,
    'loss function': /损失功能/g,
    'model inference': /模型推论/g,
    'malware family': /恶意软件(?:系列|家庭)/g,
    'malware sample': /恶意软件样品/g,
    'backdoor attack': /后门袭击/g,
    'adversarial example': /对抗性?示例|敌对例子/g,
    'ground truth label': /(?:地面真相|地面实况|基本事实|地面真实)标签/g,
    'differential privacy': /差异隐私|差别隐私|差异化隐私/g,
    'differentially private': /差异私有的?|差分私有的?|差异私人的?/g,
    'de-identification': /去识别(?!化)|取消识别|去身份识别/g,
    'linkage attack': /链接攻击/g,
    'private browsing': /私人浏览|私有浏览/g,
    'private browsing mode': /私人浏览模式|私有浏览模式/g,
    'filter list': /过滤器列表/g,
    'dns resolution': /DNS\s*分辨率/g,
    'domain name resolution': /域名分辨率/g,
    'cache hit': /缓存击中/g,
    'cache miss': /缓存丢失|缓存未击中/g,
    'load balancing': /负载平衡/g,
    'heavy hitter': /重击者|重量级选手|重磅人物|重拳手/g,
    'data exfiltration': /数据(?:渗出|外渗|抽取)/g,
    'side channel': /旁通道|侧通道/g,
    'attack surface': /攻击表面/g,
    'race condition': /比赛条件|竞争状况/g,
    'function pointer': /功能指针/g,
    'function signature': /功能签名/g,
    'function call': /功能调用|函数呼叫/g,
    'call graph': /呼叫图|通话图/g,
    'call site': /呼叫站点|呼叫地点/g,
    'stack trace': /堆栈痕迹/g,
    'memory leak': /记忆泄漏|记忆泄露/g,
    'memory access': /记忆访问/g,
    'static analysis': /静电分析/g,
    'operating system': /运作系统/g,
    'code coverage': /代码报道率/g,
    'source code': /来源代码/g,
    'code snippet': /代码剪辑/g,
    'software package': /软件包装/g,
    'dependency resolution': /依赖(?:关系|项)?分辨率/g,
    'supply chain': /供给链/g,
    'security patch': /安全贴片/g,
    'permission check': /许可支票/g,
    'confidence interval': /信心区间|信赖间隔/g,
    'sample size': /样品大小|样品尺寸/g,
    'statistical power': /统计力量|统计功率/g,
    'selection bias': /选择偏见/g,
    'sampling bias': /采样偏见|抽样偏见/g
  }

  // A page can disambiguate a short selection. Pass only booleans, and
  // let an explicit local use (e.g. a worker thread) override the topic.
  function contextSenses(s, page={}) {
    const forum = (page.forum || /\b(?:Stack Overflow|Stack Exchange|Q&A|forums?|discussion threads?|replies|upvotes?|subreddits?|tweets?|Reddit|blog posts?)\b/i.test(s) ||
      /\bthreads?\b/i.test(s) && /\b(?:answers?|discuss\w*|participants?|popular|comment\w*)\b/i.test(s)) &&
      !/\b(?:thread[- ](?:local|safe|pool|scheduler)|running threads?|worker threads?|multithread\w*|mutex|concurrency|cores?|spawn\w*|pthread\w*)\b/i.test(s)
    const permissions = page.permissions || /\b(?:permissions?|grant access|access requests?|authori[sz]ation dialog)\b/i.test(s)
    const ecosystem = page.ecosystem || /\b(?:npm|PyPI|package (?:manager|ecosystem|registry)|software packages?)\b/i.test(s) ||
      (/\b(?:packages?|modules?|libraries|library|components?)\b/i.test(s) && /\b(?:dependents?|downstream|dependencies|depends on)\b/i.test(s))
    const learning = page.learning || /\b(?:machine learning|deep learning|neural networks?|training (?:data|sets?|samples?)|federated learning|ML models?|DNNs?|classifiers?|distillation|backpropagation)\b/i.test(s)
    const media = page.media || /\b(?:political|partisan|media bias|ideological|left.{0,12}cent(?:er|re).{0,12}right)\b/i.test(s)
    return {forum,permissions,ecosystem,learning,media}
  }

  const telephony = /\b(?:(?:phone|voice|telephone|video|conference|emergency|incoming|outgoing) calls?|dialer|dialling|dialing|telephony|ACTION_DIAL|CALL_PHONE|phone numbers?)\b/i
  const programmingCall = /\b(?:function|method|system|API|library|procedure) calls?\b/i

  function repairTerms(source, result, topics={}) {
    if (/\b(?:compil(?:e|ed|es|ing)) (?:a |an |the |our |several )?(?:\w+ ){0,3}datasets?\b/i.test(source)) {
      result=result.replace(/编译(?=了?[^，。；]{0,12}数据集)/g,'构建')
    }
    if (/\b(?:type|types|casts?|upcasts?|pointers?|objects?|RTTI|type-system|inheritance|C-style|compiler)\b/i.test(source)) {
      if (/\bupcasts?\b/i.test(source) && !/\bupload\w*/i.test(source)) result=result.replace(/上传|上铸|向上铸造/g,'向上转型')
      if (/\bdowncasts?\b/i.test(source) && !/\bdownload\w*/i.test(source)) result=result.replace(/下载|向下铸造/g,'向下转型')
      if (/\bcasts?\b/i.test(source) && /\b(?:upcasts?|downcasts?|casts? (?:are )?compatible|type casts?|type conversion)\b/i.test(source)) {
        result=result.replace(/(?:类型的?)?(?:铸件|石膏|铸造)/g,'类型转换')
      }
    }
    if (/\b(?:memory|heap|pointers?|runtime|allocator|thread)\b/i.test(source)) {
      if (/\bsanitizers?\b/i.test(source)) result=result.replace(/消毒剂|消毒液/g,'运行时错误检测器')
      if (/\bspatial and type safety\b/i.test(source)) result=result.replace(/空间类型安全(?:性)?和类型安全(?:性)?|空间类型安全与类型安全/g,'空间安全与类型安全')
      if (/\bfat[- ]pointers?\b/i.test(source)) result=result.replace(/脂肪指针|肥胖指针/g,'胖指针')
      if (/\bintra[- ]thread\b/i.test(source)) result=result.replace(/线内(?=\s*CFG)/g,'线程内')
    }
    if (/\bmalware\b/i.test(source) && /\btraces?\b/i.test(source)) result=result.replace(/恶意软件(?:跟踪|痕迹)(?!器|工具)/g,'恶意软件运行轨迹')
    if (/\b(?:malware|binary|executable|detectors?|samples?)\b/i.test(source) && /\binactive samples?\b/i.test(source) && !/\b(?:medical|compound|culture|drug|chemical)\b/i.test(source)) result=result.replace(/非活性样本/g,'非活跃样本')
    if (/\b(?:study|survey|interviews?|researchers?|participants?)\b/i.test(source)) {
      if (/\b(?:visa|passport|immigration|immigrants?|embassy|travel|moving|countries)\b/i.test(source) && /\bUS\b/.test(source)) result=result.replace(/\bUS\b/g,'美国')
      if (/\bvisa interviews?\b/i.test(source)) result=result.replace(/签证面试/g,'签证面谈')
    }
    if (/\b(?:software|Android|CVE|system|program|protocol|security|bug|developer|firmware|code)\b/i.test(source) && /\b(?:vulnerability|vulnerabilities)\b/i.test(source)) {
      result=result.replace(/安全脆弱性/g,'安全漏洞').replace(/脆弱性(?=管理|报告|评估|披露|分析|数据库)/g,'漏洞')
    }
    if (/\b(?:API|UID|Android|permissions?|framework|collector)\b/i.test(source)) {
      if (/\b(?:deputy|deputies)\b/i.test(source)) result=result.replace(/副手|副代理|副(?=\s*API)/g,'代理')
      if (/\bcaller[s]?\b/i.test(source) && !/\b(?:phone|voice|telephony|video call)\b/i.test(source)) result=result.replace(/呼叫者/g,'调用者')
      if (/\bnative and web content\b/i.test(source)) result=result.replace(/原生网页内容/g,'原生内容和网页内容')
    }
    if (/\b(?:PRC|FPR|TPR|AUC|precision|classification|accuracy)\b/i.test(source) && /^Recall [A-Z]/.test(source)) result=result.replace(/^回想一下|^回忆|^召回(?!率)/,'召回率')
    if (/\b(?:website|service|application|account)s?\b/i.test(source) && /\bauthenticate to\b/i.test(source)) {
      result=result.replace(/对(网站|应用程序|服务|账户)进行身份验证/g,'向$1验证自己的身份')
    }
    if (/\b(?:source|system|library|program|code|software|patch\w*|application|compiler|macro|function)\b/i.test(source) && /\bvariability\b/i.test(source)) result=result.replace(/变异性|变异性感知/g,'可变性')
    if (/\b(?:Rust|C\+\+|types?|wrapper|composite)\b/.test(source) && /\bcomplex types?\b/i.test(source)) result=result.replace(/基本复合类型/g,'基本复杂类型')
    if (/\b(?:user|consumer|participants?|applicants?|security|survey|privacy)\b/i.test(source)) {
      if (/\bspam\b/i.test(source) && !/\b(?:email|e-mail|inbox|mailbox|mail)\b/i.test(source)) result=result.replace(/垃圾邮件/g,'垃圾信息')
      if (/\bperceived security and privacy\b/i.test(source)) result=result.replace(/感知安全性和隐私(?=顾虑|风险|担忧)/g,'感知到的安全和隐私')
    }
    if (/\b(?:sample|samples|malware|experiment|data set|dataset)\b/i.test(source)) {
      if (/\binactive\b/i.test(source) && !/\b(?:chemical|biology|clinical|medical|compound)\b/i.test(source)) result=result.replace(/非活性样本/g,'非活跃样本')
      if (/\bcontainment\b/i.test(source)) result=result.replace(/(?:容器|收容措施)(?=的处理|措施)/g,'隔离措施')
      if (/\bmalicious traces?\b/i.test(source)) result=result.replaceAll('恶意痕迹','恶意行为轨迹')
    }
    if (/\bcellular\s+(?:data|(?:proxy\s+)?IPs?|networks?|traffic|connections?|carriers?)\b/i.test(source)) {
      result=result.replace(/细胞(?=\s*(?:IP|代理|网络|数据|流量|连接|运营商))/gi,'蜂窝网络').replaceAll('蜂窝网络网络','蜂窝网络')
    }
    if (/\b(?:web|mobile|proxy|network|website|DNS|IP|hostname|url|seed domain)s?\b/i.test(source)) {
      if (/\bproxy function\b/i.test(source) && /\b(?:traffic|relaying|user consent|browser)\b/i.test(source)) result=result.replaceAll('代理函数','代理功能')
      if (/\bdialogs?\b/i.test(source) && /\b(?:device|app|consent|button|browser|screen|prompt)\b/i.test(source)) result=result.replace(/对话(?!框|内容|历史)/g,'对话框')
      if (/\b(?:high-confidence|seed) domains?\b/i.test(source)) result=result.replaceAll('领域','域名')
    }
    if (/\b(?:survey|user study|subjects?|research|participants?)\b/i.test(source)) {
      if (/\b(?:recruitment|recruiting)\b/i.test(source) && !/\b(?:jobs?|employment|hiring)\b/i.test(source)) result=result.replaceAll('招聘','招募')
      if (/\bpopulation of\b/i.test(source) && /\b(?:differed|distribution|statistical|significant)\b/i.test(source)) result=result.replace(/(所选|选定的)([^，。]{1,8})的数量/g,'$1$2的总体')
      if (/\b(?:demographics|age range|years old)\b/i.test(source)) result=result.replace(/移动设备(?=和|\s*的)/g,'移动端参与者')
    }
    if (/\bcode\b/i.test(source) && /\bprose\b/i.test(source)) result=result.replace(/散文/g,'自然语言文本')
    if (/\b(?:C\+\+|functions?|pointer|parameters?|arguments?|struct|malloc|variable|type)\b/i.test(source) && /\bdouble[- ]pointers?\b/i.test(source)) result=result.replace(/双指针/g,'二级指针')
    if (/\b(?:traces?|browser|tracking|pseudonyms?|database)\b/i.test(source)) {
      if (/\bunicity\b/i.test(source)) result=result.replace(/单一性|统一性|\bunicity\b/gi,'唯一性')
      if (/\bclick traces?\b/i.test(source)) result=result.replace(/(?:单击|点击)(?:跟踪|痕迹)/g,'点击轨迹')
    }
    if (/\b(?:datasets?|tracking|sample|analysis|measurement|data)\b/i.test(source) && /\b(?:clicks?|traces?)\b/i.test(source)) {
      if (/\btiming\b/i.test(source) && !/\btimestamps?\b/i.test(source)) result=result.replaceAll('时间戳','时间信息')
    }
    if (/\bcharacter deletions?\b/i.test(source) && /\b(?:typing|user|character|input|keyboard|password|toggle|masking)\b/i.test(source)) result=result.replaceAll('字符缺失','字符删除')
    if (/\bcellular IPs?\b/i.test(source)) result=result.replace(/移动\s*IPs?\b/g,'蜂窝网络 IP')
    if (/\b(?:Zygote|processes?|threads?)\b/i.test(source) && /\bforked\b/i.test(source)) result=result.replace(/分支而来|分叉而来|分叉的/g,'派生而来')
    if (/\bvariability[- ]aware\b/i.test(source)) result=result.replace(/变异性(?:感知)?方法/g,'可变性感知方法')
    if (/\bvariability\b/i.test(source) && /\bfunctions?\b/i.test(source)) result=result.replaceAll('变异性','可变性')
    if (/\b(?:bugs?|functions?|code|LoCs?|syntax|program)\b/i.test(source) && /\blexically\b/i.test(source)) result=result.replaceAll('词汇层面','词法层面')
    if (/\b(?:heap|objects?|objects? of|memory|attacker|software|attack)\b/i.test(source) && /\bexploits?\b/i.test(source)) result=result.replace(/执行利用|进行利用/g,'实施漏洞利用')
    if (/\b(?:temporal safety|dangling pointer|heap|memory safety)\b/i.test(source) && /\btemporal exploits?\b/i.test(source)) result=result.replaceAll('时间攻击','针对内存生命周期的攻击')
    if (/\b(?:traffic|SDKs?|dynamic analysis)\b/i.test(source) && /\bprofile\b/i.test(source) && !/\bperformance\b/i.test(source)) result=result.replaceAll('性能剖析','行为分析')
    if (topics.programming && /\bfunctions?\b/i.test(source) && !/\b(?:purpose|features?|functionalit\w*|proxy function|main function of|device function|business|math\w*)\b/i.test(source)) result=result.replaceAll('功能','函数')
    if (topics.measurement && /\btiming\b/i.test(source) && /\btraces?\b/i.test(source) && !/\btimestamps?\b/i.test(source)) result=result.replaceAll('时间戳','时间信息')
    if (topics.malware && /\bactivity\b/i.test(source)) result=result.replace(/代表性的?活性/g,'代表性的活动')
    if (topics.network && /\bdomains?\b/i.test(source) && !/\b(?:application|software|research|knowledge|temporal|spatial|frequency|problem) domains?\b/i.test(source)) result=result.replaceAll('领域','域名')
    const graph = topics.graph || /\b(?:vertices|vertex|edges?|adjacency|subgraphs?|graph learning|graph structure|graph construction|graph features?|connected components?)\b/i.test(source)
    if (graph && !/\b(?:edge computing|edge device|photo|pixels?|camera|edge detection|line chart|bar chart|plot)\b/i.test(source)) {
      if (/\bedges?\b/i.test(source)) result=result.replaceAll('边缘','边')
      if (/\bgraphs?\b/i.test(source)) result=result.replace(/图形处理|图表处理/g,'图处理').replace(/图表|图形(?=的|中|上|特征|学习)/g,'图')
      if (/\bcomponents?\b/i.test(source) && !/\b(?:software|hardware|framework|system|application|UI) components?\b/i.test(source)) {
        result=result.replace(/连通组件/g,'连通分量').replace(/组件/g,'连通分量')
      }
    }
    if (/\b(?:machine learning|graph|centroid|cluster centers?|algorithm|DBSCAN|k-means)\b/i.test(source) && /\bcluster(?:ing|s)?\b/i.test(source) && !/\b(?:server|compute|cloud|kubernetes)\b/i.test(source)) {
      result=result.replace(/集群中心/g,'簇中心').replace(/(?:聚合|集群)(?=算法|方法|结果)/g,'聚类')
      if (graph) result=result.replace(/集群/g,'簇')
    }
    if (/\b(?:network|packet|encrypted|dns|malicious|web|detection|flow|internet)\b/i.test(source) && /\btraffic\b/i.test(source) &&
        !/\b(?:roads?|vehicles?|congestion|street|highway|traffic lights?|cars?|driving)\b/i.test(source)) result=result.replace(/交通(?=信息|模式|特征|流|分析|检测|分类)/g,'流量').replaceAll('流量流量','流量')
    const software=/\b(?:compile\w*|source code|libraries|binary|binaries|functions?|OS|APIs?|software|config\w+|patch\w*|kernel|malloc|codebase|CVE|commits?|repository)\b/i.test(source)
    if (software) {
      if (/\b(?:patch\w*|vulnerabilit\w+|code changes?)\b/i.test(source) && /\blocalized\b/i.test(source) &&
          !/\b(?:language|locali[sz]ation|internationali[sz]ation|translation|locale)\b/i.test(source)) result=result.replace(/非本地化(?:的)?补丁/g,'非局部补丁').replace(/(?:是|呈)本地化的/g,'是局部的').replace(/本地化补丁/g,'局部补丁')
      if (/\b(?:revert|roll back) (?:the |a )?patch\b/i.test(source) && /\bexception\b/i.test(source)) result=result.replace(/恢复异常上的修补程序/g,'在异常时回滚补丁')
      if (/\b(?:lexing|lexical analysis)\b/i.test(source)) result=result.replace(/\blexing\b/gi,'词法分析')
      if (/\b(?:native (?:libraries|library|method|services?|code)|native layer)\b/i.test(source)) result=result.replace(/本机(?=库|方法|代码|层|服务)/g,'原生')
      if (/\b(?:code|kernels?|execution|threads?|memory|library|runtime|tracing|daemon)\b/i.test(source) && /\bprocess(?:es)?\b/i.test(source)) result=result.replace(/这些过程(?=中分离)/g,'这些进程')
      if (/\b(?:CVE|vulnerab\w*|binary|code|patching|defenses?)\b/i.test(source) && /\b(?:an|the|recent) exploits?\b/i.test(source)) result=result.replace(/漏洞被(?:阻止|停止)/g,'漏洞利用被阻止')
    }
    if (/\bcrates?\b/i.test(source) && /\b(?:Rust|HAL|MCUs?|FFI|cargo build|compiler|compiled|embedded|borrow|peripherals?|unsafe code|toolchain|SAST|RTOS(?:es)?|type-\d+ systems?)\b/.test(source) &&
        !/\b(?:shipment|delivery|packages? of|shipping|wooden|freight|fruit|cargo ship)\b/i.test(source)) {
      result=result.replace(/(?:板条箱|板条盒|木箱|板条)(?:子)?/g,'crate').replace(/外围\s*crate/g,'外设 crate')
    }
    if (/\bRTOSes\b/.test(source)) result=result.replace(/\bRTOSE(?:s|S)?\b/g,'RTOS')
    if (/\b(?:ML|model|feature|tree|prediction|classifier|training|decision|robustness|perturbation|pruning|algorithm|dataset|learning|test set)\w*\b/i.test(source)) {
      if (/\bensembles?\b/i.test(source)) result=result.replace(/(?:决策树|树)集合/g,m=>m.slice(0,-2)+'集成').replace(/大型集合/g,'大型集成模型')
      if (/\bpruning\b/i.test(source) && !/\b(?:garden|fruit|trees? in (?:the |a )?park)\b/i.test(source)) result=result.replace(/修剪|裁剪树木/g,'剪枝')
      if (/\b(?:global|local) robustness\b/i.test(source)) result=result.replace(/全球(?:鲁棒性|稳健性)/g,'全局鲁棒性')
      if (/\bconfidence margin\b/i.test(source) && !/\bconfidence intervals?\b/i.test(source)) result=result.replace(/置信区间/g,'置信间隔')
    }
    if (/\bnorms?\b/i.test(source) && /\b(?:vectors?|scalars?|metric|distance|perturbation|gradient|matrix|Euclidean|norms? of)\b/i.test(source) &&
        !/\b(?:legal|social|cultural|ethical|community)\b/i.test(source)) {
      result=result.replace(/规范|范例|\bnorms?\b/gi,'范数')
    }
    if (/\bsymbolically\b/i.test(source) && /\b(?:set|symbolic|represent\w*|nodes?|model|functions?|execute\w*)\b/i.test(source)) result=result.replace(/象征性地/g,'以符号形式')
    if (/\b(?:algorithm|training|code|function|caller|pseudo-?code|listing|implementation)\b/i.test(source) && /\bline \d+\b/i.test(source) && !/\b(?:bus|train station|subway|transit)\b/i.test(source)) result=result.replace(/(\d+)\s*号线/g,'第 $1 行')
    if (/\bnon[- ]desk\b/i.test(source) && /\b(?:staff|workers?|employees?|roles?|jobs?)\b/i.test(source)) result=result.replace(/非办公桌|非桌面/g,'非坐班')
    if (/\b(?:temporal|execution|heap|memory|pointer|object)\b/i.test(source) && /\ballocation\b/i.test(source) && /\bcoverage\b/i.test(source)) {
      result=result.replace(/分配(?:的)?(?:完全|全面)覆盖/g,'内存分配的全面覆盖')
    }
    const profileContext=/\b(?:Android|UID|Binder|APIs?|permissions?|app|caller|security exception|calling identity)\b/i.test(source)
    if (profileContext && /\bprofiles?\b/i.test(source) && !/\b(?:browser|user profile picture|social media|configuration file)\b/i.test(source)) {
      result=result.replace(/(?:主|主要)配置文件/g,'主用户资料').replace(/(?:辅助|次要|第二个)配置文件/g,'次级用户资料')
        .replace(/(?:用户)?配置文件/g,'用户资料')
    }
    if (/\b(?:API[s]?|method|function|caller|arguments?|privileged contexts?|invocation|permissions?|system calls?|security exception)\b/i.test(source) &&
        /\bcalls?\b/i.test(source) && !telephony.test(source)) result=result.replace(/呼叫|通话/g,'调用')
    if (/\b(?:policy|policies)\b/i.test(source) && !/\b(?:insur\w*|coverage limits?|deductible|premiums?|liability|medical care|payout|claim settlement)\b/i.test(source)) {
      if (/\b(?:privacy|disclosure|vendors?|device|data collection|policy coverage|policy document|policy analysis)\b/i.test(source)) result=result.replace(/保单/g,'政策').replace(/政策覆盖率/g,'政策覆盖范围')
      if (/\b(?:security|access|permissions?|enforcement|authorization)\b/i.test(source)) result=result.replace(/保单/g,'策略')
      if (/\b(?:privacy|data collection|disclosures?)\b/i.test(source) && /\bclaims?\b/i.test(source)) result=result.replaceAll('索赔','声明')
    }
    if (/\b(?:website|HTTP|web|browser|traffic|data collection|Android|header|network)\b/i.test(source)) {
      if (/\bcollectors?\b/i.test(source)) result=result.replaceAll('收藏家','采集器')
      if (/\bforeground\b/i.test(source) && /\b(?:app|tab|activity)\b/i.test(source)) result=result.replace('在前景中','在前台')
    }
    if (/\b(?:Android|Chrome|app|toast|pop-up|screen|UI|browser)\b/i.test(source) && /\bsnack ?bars?\b/i.test(source)) result=result.replace(/小吃栏|小吃店|零食吧/g,'底部消息提示条')
    if (/\b(?:interview|qualitative|transcript|coding|labeling|survey|inter-rater|annotation|thematic|reliability)\w*\b/i.test(source) && /\bcoders?\b/i.test(source) &&
        !/\b(?:video|codec|encoder|neural|decod\w*)\b/i.test(source)) result=result.replace(/编码器/g,'编码员')
    if (/\bparticipants?\b/i.test(source) && !/\b(?:conference|convention|webinar|meeting|symposium)\b/i.test(source)) result=result.replace(/与会者/g,'参与者')
    if (/\b(?:user|tracking|tracker|advertising|browsing history)\b/i.test(source) && /\bprofile (?:the )?users?\b/i.test(source)) result=result.replace(/配置文件用户/g,'对用户进行画像')
    if (/\bprofiles?\b/i.test(source) && /\b(?:tracking data|ad targeting|advertising)\b/i.test(source) && !/\b(?:browser|device|configuration)\b/i.test(source)) result=result.replace(/配置文件/g,'用户画像')
    if (/\b(?:research|reproducibility|study|paper|results?|repository|datasets?)\b/i.test(source) && /\bartifacts?\b/i.test(source) && !/\b(?:image|archaeolog\w*|noise|visual|compression|medical)\b/i.test(source)) result=result.replace(/人工制品/g,'研究产物')

    if (/\bpasskeys?\b/i.test(source)) {
      result=result.replace(/\bpasskeys?\b/gi,'通行密钥').replace(/通行密钥密钥/g,'通行密钥')
      if (!/\b(?:passwords?|passcodes?|PIN|secrets?|cryptographic|encryption|cryptography)\b/i.test(source) && !/通行密钥/.test(result)) result=result.replace(/密码(?!学|术|箱|锁|管理|本)/g,'通行密钥')
    }
    if (/\b(?:software|api|code|version|platform|browser|library|sdk|support)\b/i.test(source) && /\bbreaking changes?\b/i.test(source)) result=result.replace(/突破性变化|破坏性的?更改/g,'不兼容变更')
    if (/\b(?:software|operating|enterprise|legacy|service|vendors?|deploy\w*|industry|support)\b/i.test(source) && /\bend.of.life systems?\b/i.test(source)) result=result.replace(/报废系统|生命周期终结系统/g,'已停止支持的系统')
    if (/\b(?:permissions?|checks?|API|code|functions?|UID|software)\b/i.test(source) && /\binstruments? (?:the |a |our )?(?:system|process|function|program|kernel)\b/i.test(source)) result=result.replace(/对(系统|进程|函数|程序|内核)进行(?:仪器|配置)/g,'对$1进行插桩')
    if (/\b(?:network|routing|prefixes|ROV|RPKI|BGP|ASes)\b/.test(source) && !/\b(?:law enforcement|police|regulat\w*|governments?)\b/i.test(source)) {
      if (/\benforcement\b/i.test(source)) result=result.replace(/执法/g,'执行')
      if (/\borigin AS(?:es)?\b/.test(source)) result=result.replace(/(?:不同)?起源的\s*AS(?:es)?/g,m=>m.startsWith('不同')?'不同的源 AS':'源 AS')
    }
    if (/\b(?:project|repository|maintainers?|software|GitHub|OSS|commits?)\b/i.test(source)) {
      if (/\bCVE program\b/i.test(source)) result=result.replace(/CVE\s*程序/g,'CVE 项目')
    }
    if (/\b(?:interviews?|survey|participants?|respondents?|qualitative)\b/i.test(source) && !/\b(?:programming|source code|compil\w*)\b/i.test(source)) {
      if (/\b(?:coding disagreements?|axial coding|open coding)\b/i.test(source)) result=result.replace(/代码分歧/g,'编码分歧').replace(/轴向编码/g,'主轴编码')
      if (/\blisting survey\b/i.test(source)) result=result.replace(/(?:列出|列表式?)调查/g,'列举式调查')
    }
    if (/\b(?:psychological|emotional|mental health|personal|social)\b/i.test(source) && !/\b(?:software|code|systems?|CVE|security flaw)\b/i.test(source)) {
      if (/\b(?:emotional|intangible|psychological|personal|social) vulnerabilit(?:y|ies)\b/i.test(source)) result=result.replace(/(无形|情感|情绪|心理|个人|社会)(?:的)?漏洞/g,'$1脆弱性')
    }
    // Lowering a severity rating need not change the underlying issue.
    if (/\bseverity ratings?\b/i.test(source) && !/评级|评分|分级|等级|评定/.test(result)) {
      result=result.replace(/严重程度/,'严重程度评级')
    }
    const sense=contextSenses(source,topics)
    if (sense.forum && /\bthreads?\b/i.test(source) && !/\b(?:CPU|kernel|memory|processes|concurrent\w*|synchronization)\b/i.test(source)) {
      result=result.replace(/线程/g,'讨论串')
    }
    if (telephony.test(source) && !programmingCall.test(source) && /\b(?:initiate|place|make|receive|end) (?:a |the )?calls?\b/i.test(source)) {
      result=result.replace(/(发起|拨打|接听|结束)调用/g,'$1通话')
    }
    if (sense.permissions && /\brationales?\b/i.test(source) && !/\b(?:reasoning|chain of thought|LLMs?|rationale (?:for|behind|of)|principles?|theories)\b/i.test(source)) {
      result=result.replace(/非(?:基本原理|理由)/g,'非权限说明文本').replace(/(?:基本)?原理/g,'权限用途说明')
        .replace(/消除理由/g,'关闭权限用途说明').replace(/基本(?=措辞|信息的内容)/g,'权限说明')
      if (/\buser-related features?\b/i.test(source)) result=result.replace(/用户相关功能/g,'与用户有关的特征')
    }
    if (sense.permissions && /\bpermission[- ]saving\b/i.test(source)) result=result.replace(/权限保存/g,'减少所需权限的')
    if (sense.permissions && /\bspecificity\b/i.test(source) && /\b(?:design|details?|functionalit\w*|wording)\b/i.test(source)) result=result.replace(/特殊性|特异性/g,'具体程度')
    if (sense.ecosystem && !/\b(?:physical|delivery|shipping|postage|telecom|subscription|pricing|meal|holiday|vacation|postal)\b/i.test(source)) {
      if (/\bpackages?\b/i.test(source)) result=result.replace(/包装范围/g,'软件包影响范围').replace(/包裹|套餐|包装(?=数量)/g,'软件包')
      if (/\bcompartments?\b/i.test(source)) result=result.replace(/隔间/g,'隔离区')
      if (/\bvulnerabilities\b/i.test(source) && !/\b(?:personal|emotional|social)\b/i.test(source)) result=result.replace(/脆弱性/g,'漏洞')
      if (/\b(?:a|the|its|their|of) reach\b/i.test(source) && !/\b(?:range|scope|extent|bounds?)\b/i.test(source)) result=result.replace(/(?<!影响)范围(?=为|是|达到)/g,'影响范围')
    }
    if (sense.ecosystem && /\bdependents\b/i.test(source) && !/\b(?:dependencies|dependency|depends? on|insurance|spouse|family)\b/i.test(source)) {
      result=result.replace(/依赖项/g,'依赖方')
    }
    if ((sense.forum || /\b(?:posts?|accounts?|comments?|online|social media)\b/i.test(source)) && /\btrolls?\b/i.test(source)) result=result.replace(/巨魔/g,'网络挑衅者')
    if (/\b(?:experiment|paper|stud(?:y|ies)|results?|researchers?|datasets?|reproducibilit\w*)\b/i.test(source) && /\b(?:reproduc\w*|replicat\w*)\b/i.test(source) &&
        !/\b(?:database|replica|storage|backup|files?|images?|copy|biological)\b/i.test(source)) result=result.replace(/复制(?=研究|了?[^。，；]{0,21}(?:报告|结果))/g,'复现')
    if (/\b(?:models?|training|learning|classifier|datasets?|gradient)\b/i.test(source)) {
      if (/\bmini?[- ]batch\b/i.test(source)) result=result.replace(/最小批量/g,'小批量')
      if (/\bfederated\b/i.test(source)) result=result.replace(/联合设置/g,'联邦学习设置')
      if (/\battribute and property inference\b/i.test(source)) result=result.replace(/属性和属性推理/g,'属性推断和性质推断')
    }
    if (/\b(?:classes?|courses?)\b/i.test(source) && /\b(?:attend\w*|took|taken|students?|programming course)\b/i.test(source)) result=result.replace(/门安全等级/g,'门安全课程')
    if (sense.media && /\bbias (?:classification|labels?)\b/i.test(source) && !/\b(?:algorithmic|gender|racial|sampling|selection) bias\b/i.test(source)) {
      result=result.replace(/(?:偏差|偏置|偏见)(?=分类|标签)/g,'政治倾向')
    }
    if (sense.media && /\bbias\b/i.test(source) && /\bfact[- ]checking\b/i.test(source)) result=result.replace(/偏差(?=和事实检查|与事实)/g,'政治倾向').replace(/事实检查/g,'事实核查')
    if (sense.learning && /\baccurac(?:y|ies)\b/i.test(source) && !/\b(?:precision|measurement|numerical|floating[- ]point|timing|sensor|location|quantization|resolution|clock|GPS)\b/i.test(source)) {
      result=result.replace(/精度/g,'准确率')
    }
    const seen = new Set()
    for (const {key,zh} of termMatches(source)) {
      const pattern = misread[key] || misread[singularForms.get(key)]
      if (pattern && !seen.has(pattern)) {
        result = result.replace(pattern,zh)
        seen.add(pattern)
      }
    }
    return result
  }


  // Add senses that are only safe in the current passage. Never send the
  // surrounding page, saved translations or terms from a different paragraph.
  function glossaryFor(text, topics={}) {
    const glossary = new Map(), spans=[]
    const rust = /\b(?:Rust|rustc|borrow checker|unsafe (?:impl|trait|keyword)|cargo build)\b/.test(text)
    const learning = /\b(?:classifier|feature vectors?|ML|model training|predictions?|datasets?|training data|neural network|training set|classification|regression)\b/i.test(text)
    const network = /\b(?:DNS|resolver|cache|websites?|domain name|IP addresses?)\b/i.test(text)
    for (const {key,term,zh,start,end} of termMatches(text)) {
      // Leave everyday phrases and terms embedded in longer names in context.
      if (/^(?:user data|generated code|input|training data|data collection|data sharing|task execution|code snippet|local variable|test result|experimental result|research question|user study|security requirement|prior work|study participant|external service|hand motion|result|update|web browser)s?$/.test(key)) continue
      if (/^snack ?bars?$/.test(key) && !/\b(?:Android|Chrome|apps?|toast|pop-up|UI|screen|browser)\b/i.test(text)) continue
      if (/^policy coverage$/.test(key) && /\b(?:insurance|insurers?|medical|deductible|premiums?|liability|payout|insurance claim)\b/i.test(text)) continue
      if (/^(?:login|logout|password|identity|cookie|browser|permission|adversary|attacker|profile|participant|threat|security|online|token|defense|defence|websites?|users?|session)s?$/.test(key)) continue
      let value=zh
      if (key==='in the wild' && /\b(?:animal|wildlife|nature|bird|forest)\w*\b/i.test(text)) continue
      if (key==='stack overflow' && (term==='Stack Overflow' || /\b(?:posts?|questions?|answers?|developers?|forums?|surveys?|online|website|threads?)\b/i.test(text))) continue
      if (key==='power analysis' && /\b(?:power consumption|side.channel|hardware|physical)\b/i.test(text)) continue
      if (key==='codebook' && !/\b(?:coding|interview\w*|qualitative|raters?|researchers?)\b/i.test(text)) continue
      if (key==='ground truth' && learning) value='真实标注'
      if (key==='security domain' && /\b(?:expertise|experience|knowledge|research|field)\b/i.test(text)) value='安全领域'
      if (key==='feature set' && !learning) value='功能集'
      if (key==='user profile' && /\b(?:profiling|ads?|advertising|trackers?)\b/i.test(text)) value='用户画像'
      if (key==='interview guide' && /\b(?:job|hiring|recruiter)\b/i.test(text)) continue
      if (key==='control group' && /\b(?:kernel|container|cgroups?|Linux)\b/i.test(text) && !/\b(?:treatment|experiment|participants?)\b/i.test(text)) continue
      if (rust && /^unsafe (?:code|blocks?|functions?|operations?|traits?)$/.test(key)) value=zh.replace(/不安全/,'unsafe ')
      glossary.set(term,value)
      spans.push({start,end,term})
    }
    const include = (pattern,value) => {
      const m=text.match(pattern)
      if (!m) return
      const start=m.index,end=start+m[0].length
      if (spans.some(span=>span.start<=start && span.end>=end && span.end-span.start>m[0].length)) return
      for (const span of spans) {
        if (span.start>=start && span.end<=end && span.term!==m[0]) glossary.delete(span.term)
      }
      glossary.set(m[0],value)
      spans.push({start,end,term:m[0]})
    }
    if (learning || /\b(?:precision|recall|positive|negative)\b/i.test(text)) {
      if (/\b(?:recall|false positives?|true positives?|F1|classifier|classification)\b/i.test(text) && !/\b(?:floating.point|single|double|numerical|decimal) precision\b/i.test(text)) include(/\bprecision\b/i,'精确率')
      if (/\b(?:precision|classifier|F1|retrieval)\b/i.test(text)) include(/\brecall\b(?! (?:that|from|how))/i,'召回率')
      if (/\bbinary and [\w-]+ classification\b/i.test(text)) include(/\bbinary\b/i,'二分类')
      if (/\b(?:training|learning|classifier|model)\b/i.test(text)) include(/\bepochs?\b/i,'训练轮次')
    }
    if (/\b(?:binary|malware|family classification|feature importance|executable|packer)\b/i.test(text) && !/\b(?:shipping|boxes|cargo|image compression)\b/i.test(text)) include(/\bpacking\b/i,'加壳')
    if (/\b(?:malware|classifier|antivirus|trojan|backdoor)\b/i.test(text) && !/\b(?:household|parents|children|family members?)\b/i.test(text)) include(/\bfamil(?:y|ies)\b/i,'家族')
    if (/\b(?:interviews?|qualitative|participants?|open coding)\b/i.test(text) && !/\b(?:grades?|students?|academic records?)\b/i.test(text)) include(/\btranscripts?\b/i,'转录稿')
    if (/\b(?:age|county|sex|race|cities|census|population|residents?)\b/i.test(text)) include(/\bstates? datasets?\b/i,'州级数据集')
    if (network) {
      include(/\bdomains?\b/i,'域名')
      if (!/\b(?:pixel|spatial|temporal|screen|display)\b/i.test(text)) include(/\bresolution\b/i,'解析')
    }
    if (/\b(?:docker|filesystem|container|virtual machine|OS|disk|firmware|operating system)\b/i.test(text) &&
        !/\b(?:pixels?|image classification|vision|image processing|photographs?)\b/i.test(text)) include(/\bimages?\b/i,'镜像')
    if (/\bsafety and security\b/i.test(text) && /\b(?:code|program\w*|software|systems?|Rust)\b/i.test(text)) include(/\bsafety and security\b/i,'运行安全与信息安全')

    if (/\b(?:Android|UID|Binder|permissions?|API|calling identity)\b/i.test(text) && !/\b(?:browser|device management|configuration file|picture)\b/i.test(text)) {
      include(/\bsecondary profiles?\b/i,'次级用户资料')
      include(/\bmain profiles?\b/i,'主用户资料')
      if (/\b(?:permissions?|UID|Binder)\b/.test(text)) include(/\bprofiles?\b/i,'用户资料')
    }
    if (/\b(?:security exception|UID|API[s]?|caller|permission checks?|function|method)\b/i.test(text) && !telephony.test(text)) {
      include(/\bcalls?\b/i,'调用')
      include(/\bcaller[s]?\b/i,'调用者')
      include(/\bdeputy\b/i,'代理')
    }
    if (/\b(?:source code|compiler|software|execution|process|UID|kernel)\b/i.test(text)) include(/\binstruments?(?= (?:the |a |our )?(?:system|program|process|kernel|function|code))/i,'进行插桩')
    if (/\b(?:interviews?|qualitative|labeling|survey|inter-rater|annotation|thematic|reproducibility)\b/i.test(text)) include(/\bcoders?\b/i,'编码员')
    if (/\b(?:data|device|information) collection\b|\b(?:disclosure|privacy|consumers?|vendors?)\b/i.test(text)) {
      if (!/\b(?:claims? process|insurance|compensation|liability|loss|damages)\b/i.test(text)) include(/\bclaims?\b/i,'声明')
      if (!/\b(?:authorization|access control|security|permissions?|network|firewall)\b/i.test(text)) include(/\bpolic(?:y|ies)\b/i,'政策')
    }
    if (/\b(?:graph|vertices|vertex|edges?|adjacency|subgraph|clustering|connected component)\b/i.test(text) &&
        !/\b(?:edge computing|photo|pixels?|camera|edge detection|line chart|bar chart|plot)\b/i.test(text)) {
      include(/\bgraphs?\b/i,'图')
      include(/\bedges?\b/i,'边')
      include(/\b(?:vertex|vertices)\b/i,'顶点')
      if (!/\b(?:software|hardware|framework|system|application|UI) components?\b/i.test(text)) include(/\bcomponents?\b/i,'连通分量')
      if (/\b(?:clustering|centroids?|DBSCAN|k-means)\b/i.test(text)) include(/\bclusters?\b/i,'簇')
    }
    if (/\b(?:packets?|network|encrypted|DNS|web|malicious|flows?|Internet|detection)\b/i.test(text) && !/\b(?:roads?|cars?|vehic\w*|driv\w*|traffic lights?)\b/i.test(text)) include(/\btraffic\b/i,'流量')
    if (/\b(?:software|source code|code|library|binary|function|patch\w*|binaries|framework|OS|API|Android|CVE)\b/i.test(text)) {
      include(/\b(?:library|libraries)\b/i,'库')
      if (/\b(?:source code|code|function call|invocation|function signature|functions? in|binaries|compiler|class|arguments?|variables?|programming|linked.list|memory|pointer|compile|kernel|syntax)\b/i.test(text)) include(/\bfunctions?\b/i,'函数')
      if (/\b(?:compil\w+|code|source|preprocessor|C\+\+|file[s]?)\b/i.test(text) && !/\b(?:HTTP|HTML|packet|protocol|web|email|message)\b/i.test(text)) include(/\bheaders?\b/i,'头文件')
      if (/\b(?:process\w*|Zygote|kernel)\b/i.test(text)) include(/\bfork(?:ed|ing)?\b/i,'派生子进程')
      if (!/\b(?:localization|translation|locale|languages?)\b/i.test(text)) include(/\blocalized\b/i,'局部的')
      if (/\b(?:code|execution|threads?|kernel|memory|daemon|forked|allocat\w+|pid)\b/i.test(text) && !/\b(?:development|learning|training|compilation) process\b/i.test(text)) include(/\bprocesses\b/i,'进程')
    }
    if (/\b(?:models?|classifiers?|trees?|pruning|learning|train\w*|dataset|validation|robustness|perturbations?)\b/i.test(text)) {
      include(/\bensembles?\b/i,'集成模型')
      if (!/\b(?:garden|plants?|orchard)\b/i.test(text)) include(/\bpruning\b/i,'剪枝')
      include(/\binstances?\b/i,'实例')
      if (/\b(?:norms?|vectors?)\b/i.test(text) && !/\b(?:social|community|cultural|legal)\b/i.test(text)) include(/\bnorms?\b/i,'范数')
    }
    if (/\b(?:Rust|rustc|HAL|MCUs?|FFI|compiler|embedded|unsafe|peripheral|SAST|RTOS(?:es)?|trait|toolchain)\b/.test(text)) {
      if (!/\b(?:wooden|freight|shipping|delivery)\b/i.test(text)) include(/\bcrates?\b/i,'crate')
      include(/\bRTOSes\b/,'RTOS')
      include(/\btraits?\b/i,'trait')
    }
    if (/\b(?:heap|pointer|alias|thread|memory|lifetime|dereference|Rust)\w*\b/i.test(text)) {
      include(/\balias(?:es)?\b/i,'别名')
      include(/\bmultiple drops\b/i,'多次释放')
      include(/\bheap\b/i,'堆')
      include(/\bstack\b/i,'栈')
    }
    if (/\b(?:type|types|upcasts?|downcasts?|compatible types?|pointer|class hierarchy|RTTI)\b/i.test(text)) {
      include(/\bcasts?\b/i,'类型转换')
      include(/\bupcasts?\b/i,'向上转型')
      include(/\bdowncasts?\b/i,'向下转型')
    }
    if (/\b(?:memory|heap|runtime|allocator|thread)\b/i.test(text)) {
      include(/\bsanitizers?\b/i,'运行时错误检测器')
      include(/\bspatial and type safety\b/i,'空间安全与类型安全')
    }
    if (/\bmalware\b/i.test(text)) {
      include(/\btraces?\b/i,'执行轨迹')
      include(/\bcontainment\b/i,'隔离')
    }
    if (/\b(?:data|devices?|research|domains?|software|program|systems?|apps?|source|applications?)\b/i.test(text)) {
      include(/\bfinancial software\b/i,'金融软件')
      include(/\bvariability\b/i,'可变性')
      include(/\bcollection and sharing\b/i,'收集与共享')
    }
    if (/\b(?:malware|samples?|datasets?|experiments?)\b/i.test(text)) {
      include(/\bsinkholed\b/i,'已被引流至受控接收端的')
      include(/\binactive samples?\b/i,'非活跃样本')
      if (!/\b(?:physical|medical|chemistry)\b/i.test(text)) include(/\bcontainment\b/i,'隔离措施')
    }
    if (/\b(?:security|permissions?|Android|mobile|API)\b/i.test(text)) {
      include(/\bnative and web content\b/i,'原生内容与网页内容')
      include(/\bpermissions? and profiles\b/i,'权限与用户资料')
      include(/\bauthenticate to (?:(?:the|a) )?websites?\b/i,'向网站验证自己的身份')
    }
    if (/\b(?:recall|precision)\b/i.test(text) && /\b(?:PRC|FPR|TPR|AUC|ROC|precision|recall|classification)\b/.test(text)) include(/\bRecall(?=\s+[A-Z])/,'召回率')
    if (/\bonly if\b/i.test(text)) include(/\bonly if\b/i,'仅当')
    if (/\b(?:survey|participants?|interviews?|research team|questionnaire|researchers?|qualitative)\b/i.test(text)) {
      include(/\bparticipants?\b/i,'参与者')
      if (!/\b(?:job|applicant|visa|work|hiring) interviews?\b/i.test(text)) include(/\binterviews?\b/i,'访谈')
    }
    if (/\b(?:apps?|Android|proxy|IP|network|WiFi|mobile)\b/i.test(text)) {
      include(/\bcellular IPs?\b/i,'蜂窝网络 IP')
      if (/\b(?:device|browser|consent|button|app|screen)\b/i.test(text)) include(/\bdialogs?\b/i,'对话框')
      if (/\b(?:traffic|relaying|consent|provider)\b/i.test(text)) include(/\bproxy function\b/i,'代理功能')
    }
    if (/\b(?:algorithm|privacy|data|tracking|identifiability|database|pseudonym)\w*\b/i.test(text) && /\bclicks?\b/i.test(text)) include(/\btraces?\b/i,'轨迹')
    if (/\b(?:source|programming|programmer|code|function|language)\b/i.test(text)) {
      include(/\blexically\b/i,'在词法层面')
      include(/\bprose\b/i,'自然语言文本')
      include(/\bdouble[- ]pointer\b/i,'二级指针')
    }
    if (/\b(?:group|survey|participants?|demographic|age range)\b/i.test(text) && /\bPC\b/.test(text)) include(/\bmobile\b/i,'移动端')
    if (/\b(?:program|functions?|data structure|assignment)\b/i.test(text) && /\b(?:indexed|algorithm|implementation|code|linked.list|arrays?)\b/i.test(text)) include(/\bfunctions?\b/i,'函数')
    if (topics.graph && !/\b(?:hardware|software|system|app|UI) components?\b/i.test(text)) include(/\bcomponents?\b/i,'连通分量')
    if (topics.programming && !/\b(?:medical|business|proxy function|core function|mathematical|features?|functionalit\w*)\b/i.test(text)) {
      include(/\bfunctions?\b/i,'函数')
      include(/\blexically\b/i,'在词法层面')
      include(/\bforked from\b/i,'派生自')
    }
    if (topics.network && !/\b(?:application|research|frequency|problem|software|security) domains?\b/i.test(text)) include(/\bdomains?\b/i,'域名')
    if (topics.measurement && /\btraces?\b/i.test(text)) include(/\btiming\b/i,'时间信息')
    if (topics.malware) {
      include(/\bactivity\b/i,'运行活动')
      include(/\bcontainment\b/i,'隔离措施')
      if (/\b(?:traces?|experiments?|environments?)\b/i.test(text)) include(/\bartifacts?\b/i,'实验环境造成的干扰')
    }
    if (/\b(?:staff|workers?|employees?|roles?|jobs?)\b/i.test(text)) include(/\bnon[- ]desk\b/i,'非坐班')
    if (/\b(?:memory|allocator|heap|object|pointer)\b/i.test(text)) include(/\ballocation\b/i,'内存分配')
    if (/\b(?:sample|population|dataset|network|devices?|users?|components?|records?|data)\b/i.test(text)) include(/\ba (?:high|large) (?:fraction|proportion|ratio) of\b/i,'很大一部分')
    const sense=contextSenses(text,topics)
    if (sense.forum && !/\b(?:CPU|kernel|processes|synchronization|simultaneously|concurrent\w*|memory)\b/i.test(text)) {
      include(/\bthreads?\b/i,'讨论串')
      if (!/\b(?:HTTP|server|request|form|send|endpoint|GET)\b/i.test(text)) include(/\bposts\b(?! (?:the|its|a)\b)/,'帖子')
    }
    if (sense.media && !/\b(?:selection|measurement|sampling|gender|cognitive|algorithmic|racial|training|response|publication) bias\b/i.test(text)) {
      if (/\b(?:political|bias (?:classification|labels?|prediction)|left.{0,20}right|media bias|fact[- ]checking)\b/i.test(text)) {
        include(/\bbias\b/i,'政治倾向')
        include(/\bbias classification\b/i,'政治倾向分类')
      }
    }
    if (sense.forum || /\b(?:accounts?|social media|tweets?|forums?)\b/i.test(text)) {
      include(/\btrolls?\b/i,'网络挑衅者')
      include(/\btroll accounts?\b/i,'网络挑衅账号')
    }
    if (sense.permissions) {
      if (/\b(?:apps?|Android|request\w*|grant\w*|access|den(?:ied|y)|revoke\w*|information|dialog|system|user|API)\b/i.test(text)) include(/\bpermissions?\b/i,'权限')
      if (!/\b(?:chain of thought|chain-of-thought|reasoning|model-generated|LLMs?|rationale (?:for|behind|of))\b/i.test(text)) {
        include(/\brationales?\b/i,'权限用途说明')
        include(/\bnon-rationales?\b/i,'非权限说明文本')
        include(/\bdismiss(?:es|ing|ed)?(?= (?:the |a |this )?(?:dialog|rationale|prompt|window|notification)\b)/i,'关闭')
      }
      include(/\bpermission[- ]saving\b/i,'减少权限需求的')
      if (/\b(?:functionalit\w+|explanation|message|detail|rationale)\b/i.test(text)) include(/\bspecificity\b/i,'具体程度')
    }
    if (telephony.test(text) && !programmingCall.test(text)) include(/\bcalls?\b/i,'通话')
    if (sense.ecosystem && !/\b(?:delivery|shipping|insurance|family|spouse|mailing|statistically dependent)\b/i.test(text)) {
      include(/\bpackages?\b/i,'软件包')
      include(/\bdependents\b/i,'依赖方')
      include(/\bdirect dependents\b/i,'直接依赖方')
      include(/\bdependencies\b/i,'依赖项')
      include(/\b(?:is|are|was|were) depended (?:on|upon)\b/i,'被其他软件包依赖')
      if (/\b(?:their|its|our|a|the|of|package|total|maximum|measuring|measure|average) reach\b/i.test(text)) include(/\breach\b/i,'影响范围')
      include(/\bcompartments?\b/i,'隔离区')
    }
    if (sense.learning || learning) {
      if (!/\b(?:measurement|clock|location|numerical|timing|sensor) accuracy\b/i.test(text)) include(/\baccurac(?:y|ies)\b/i,'准确率')
      include(/\bmaxpooling\b/i,'最大池化')
      if (/\b(?:pooling|maxpooling|convolut\w+)\b/i.test(text)) include(/\bkernel size\b/i,'核大小')
      if (!/\b(?:grades?|scor\w+|exams?|homework|feedback)\b/i.test(text)) include(/\bmarking\b/i,'标记')
      if (/\b(?:model|training|learning|aggregation|federated)\b/i.test(text)) include(/\bclient[- ]specific\b/i,'客户端特有的')
      if (/\b(?:property inference|attribute inference)\b/i.test(text)) include(/\bdistributional inference\b/i,'分布推断')
    }
    if (sense.learning && /\b(?:models?|DNNs?|neural networks?|classification|distillation)\b/i.test(text) && !/\b(?:device|processor|CPU|room|sensor|ambient|power)\b/i.test(text)) include(/\btemperature\b/i,'温度参数')
    if (/\b(?:processor|ISA|privilege|enclave|CPU|operating system|hardware|interrupt|trusted runtime|OS|SGX)\b/i.test(text)) {
      include(/\benclaves?\b/i,'飞地')
      include(/\b(?:raise|raising|raises|raised) (?:a )?traps?\b/i,'触发陷阱')
    }
    if (/\b(?:paper|study|experiment|generalizability|results?|scientific|reproducibilit\w*)\b/i.test(text) &&
        !/\b(?:data|database|server|file|storage|state|VM) replication\b/i.test(text)) include(/\breplication\b/i,'复现')
    include(/\bbenchmarking(?= (?:[\w-]+ ){0,3}performance\b)/i,'基准测试')
    include(/\b(?:paper|article) coding\b/i,'文献编码')
    if (/\b(?:research|study|approaches|methods|experiment\w*)\b/i.test(text)) include(/\bfor (?:replication|reproducibility) and generalizability\b/i,'以评估其可复现性与可推广性')
    if (/\b(?:interrupts?|processor|emulator|instruction set)\b/i.test(text) && !/\b(?:memory|area|size|power|storage|carbon|energy)\b/i.test(text)) include(/\bfootprint\b/i,'执行足迹')
    if (/\b(?:training|classifier|neural network|data augmentation)\b/i.test(text)) include(/\bmin-batch\b/i,'小批量')
    if (/\b(?:data|samples?|records?|files?) upon (?:the )?request of their owners\b/i.test(text)) include(/\btheir owners\b/i,'这些数据的所有者')
    if (/\b(?:hypothesis test|privacy|differential privacy)\b/i.test(text)) include(/\boperational interpretation\b/i,'操作层面的解释')
    if (/\b(?:app|participant|permission|click|button|UI|setting|notification|user|survey|participants|users)\b/i.test(text) &&
        !/\b(?:conversation|chat|dialogue|spoken|language|speech|agent)\b/i.test(text)) include(/\bdialogs?\b/i,'对话框')
    if (/\b(?:machine learning|study|survey|participants?|research)\b/i.test(text)) include(/\busefulness\b/i,'实用性')
    // Attach the number to the event, not to its object: a hundred
    // invocations of a function need not imply a hundred functions.
    const events = /(?<![\w.,-])(\d+(?:,\d{3})*) (updates|releases|downloads|installations|runs|executions|invocations|occurrences|measurements|observations|visits|uses|accesses|instances|versions|copies) of\b/gi
    for (const event of text.matchAll(events)) {
      const classifiers={updates:'次更新',releases:'次发布',downloads:'次下载',installations:'次安装',runs:'次运行',executions:'次执行',invocations:'次调用',occurrences:'次出现',measurements:'次测量',observations:'次观测',visits:'次访问',uses:'次使用',accesses:'次访问',instances:'个实例',versions:'个版本',copies:'份副本'}
      include(new RegExp('\\b'+event[1]+' '+event[2]+'\\b'),event[1]+classifiers[event[2].toLowerCase()])
    }

    return glossary
  }

  return {terms, variants, acronyms, lookupTerm, termMatches, replaceTerms, repairTerms, glossaryFor, contextSenses}
})()

if (typeof module !== 'undefined') module.exports = leafTerms
