# LeafRead 2.3 英译简中质量测试

**整句和术语两项均未达到低于 0.2% 的目标。** 本页先列默认快译的回归结果，再列 2.3.0 及更早版本的盲测。两种测试的目的、样本使用方式不同。

## 2.3.1 的 Chrome 快译回归

同一批 10 篇论文各 50 句，沿用下文 2.3.0 独立验收的原句、当页主题线索和 1,285 处术语标注。在隔离的 Chrome for Testing 153.0.8010.12 里分别加载两个版本，使用同一份英中语言包。开始和结束时检查本地与会话存储为空，强制校订查询返回空值，未启用外接模型。两版都返回了 500 句结果。

| 版本 | 可直接阅读 | 需要润色 | 整句不准确 | 术语错误 |
| --- | ---: | ---: | ---: | ---: |
| 2.3.0 | 87 | 192 | 221 / 500（44.20%） | 115 / 1,285（8.95%） |
| 2.3.1 | 100 | 232 | 168 / 500（33.60%） | 49 / 1,285（3.81%） |

旧版重新运行的 500 句与存档逐字相同。新版有 87 句变化。对这些句子重新评阅，剩余 413 句沿用原评分。得到 53 个从错误恢复为语义正确的句子，未观察到从语义正确降为错误的句子。术语改对后，涉及多重从句、施事者或逻辑范围的整句仍可能判错。

样本已参与调试，差异由开发助手对照英文评阅，知道版本，未经独立译者复核。另一批不同来源的 500 句只做了输出差异和功能检查，未完成全量语义评分。没有把两组样本合并计算，也未把中止的外接模型试验计入上表。

### 本次修复覆盖的场景

- **计数与方向。** 区分依赖方和依赖项，检查数值的起点、终点、上下限和变化幅度。对可能把两个句子的数字或否定词调换位置的译文，尝试按原句重译。
- **上下文。** 论坛里的 thread 可以是讨论串，程序里的 thread 是线程。拨号与程序调用分别处理。对 PDF 比较符号、引用或句子成分疑似缺失的情况保留原文并提醒核实。
- **等待与恢复。** 长选区分段展示。浏览器启动时若创建翻译器失败，会短暂重新检查可用性，只在 Chrome 确认语言包已就绪后重试创建。

## 2.3.0 与此前版本的评分方法

- 对照使用 [LeafRead 2.2.0](https://github.com/Tardfyou/LeafRead/tree/v2.2.0)，与各轮冻结的 Chrome 版本和本机精译版本比较。每轮三组译文来自相同的原句。每句单独翻译，自动识别原文，目标为简中。没有开启 DeepSeek。
- 整句有任何实质错译、漏译、增译，或主体、指代、数值、否定、限定条件和比较范围出错，即计为不准确。正确但生硬的句子单列为需润色。无法识别或未译的样本留在分母，所有已标注术语均计错。有些 PDF 表格和残句也被抽中。
- 先只读原文，按出现顺序每句最多标出 3 个不同的技术或研究概念，优先完整词组。不限于词库已有的词。没有专门概念的句子可不标。按标注出现次数计分，接受上下文适用的同义译名、原始缩写和标识符。术语之外的错误仍可能使整句不合格。
- 逐句随机隐藏版本标签，相同译文忽略空格及部分标点后合并。每轮先锁定全部评分，再揭盲。从一个版本独有的用词风格仍可能猜出来源。由同一开发助手对照英文评阅，未经独立译者复核，存在主观判断。遇到歧义时可回看论文上下文、排版或术语资料。

## 2.3.0 独立验收

[提交 486ea2d](https://github.com/Tardfyou/LeafRead/commit/486ea2d371b62b714aa1f6ea5355366d653e1611) 的翻译代码在抽样前已冻结。最后一轮使用此前未参与开发的 10 篇主会论文，合计 173 页 PDF，每篇抽取 50 句。与已有开发和评估样本无整句重合。按原文预标了 1,285 处技术或研究概念。严格要求低于 1/500，则本次至多允许 0 个错误句和 2 处术语错误。

| 在同一批 500 句上比较 | 可直接阅读 | 语义正确但需润色 | 整句错误 | 术语错误 |
| --- | ---: | ---: | ---: | ---: |
| 2.2.0 | 88 | 188 | 224 / 500（44.80%） | 121 / 1,285（9.42%） |
| 2.3.0 Chrome | 87 | 192 | 221 / 500（44.20%） | 115 / 1,285（8.95%） |
| 2.3.0 本机精译 | 324 | 112 | 64 / 500（12.80%） | 31 / 1,285（2.41%） |

相对 2.2.0，本机精译有 299 句更好、180 句同档、21 句更差。每句从自动识别到返回结果的耗时中位数为 2.74 秒，第 95 百分位数为 5.44 秒。全部 500 句都识别为英语。3 句自动回退到 Chrome，仍计入本机精译路径。

最后一轮三组统一使用 2.3.0 提取原文，以 `lr-release-500-v1|` 作为抽样前缀。新版根据当页文字计算主题开关，旧版接收同一句，校订始终关闭。仅对独立单句进行评价，未验证整篇译文的一致性。本轮未按结果调整译文。揭盲后只加了 PDF 字形风险提示，不改变原文、模型输入或译文。

| 会议 | 论文（短标题） | 本机精译整句错 / 50 | 本机精译术语错 / 标注 |
| --- | --- | ---: | ---: |
| USENIX Security 2025 | [Machine Learning for Misinformation Detection](https://www.usenix.org/system/files/usenixsecurity25-xiao-madelyne.pdf) | 8 / 50 | 9 / 128 |
| USENIX Security 2025 | [Save What Must Be Saved](https://www.usenix.org/system/files/usenixsecurity25-kalani.pdf) | 5 / 50 | 1 / 133 |
| USENIX Security 2024 | [Large Language Models for Code Analysis](https://www.usenix.org/system/files/usenixsecurity24-fang.pdf) | 2 / 50 | 0 / 129 |
| USENIX Security 2019 | [Small World with High Risks](https://www.usenix.org/system/files/sec19-zimmermann.pdf) | 8 / 50 | 4 / 127 |
| NDSS 2025 | [The Power of Words](https://www.ndss-symposium.org/wp-content/uploads/2025-544-paper.pdf) | 7 / 50 | 5 / 120 |
| CCS 2024 | [A General Framework for Data-Use Auditing of ML Models](https://reitermk.github.io/papers/2024/CCS3.pdf) | 8 / 50 | 4 / 131 |
| CCS 2023 | [Comprehension from Chaos](https://www.blaseur.com/papers/ccs23-chaos.pdf) | 3 / 50 | 0 / 105 |
| CCS 2024 | [Analyzing Inference Privacy Risks Through Gradients in Machine Learning](https://merl.com/publications/docs/TR2024-141.pdf) | 5 / 50 | 1 / 142 |
| IEEE S&P 2016 | [You Get Where You’re Looking For](https://teamusec.de/pdf/conf-sp-AcarBFKMS16.pdf) | 12 / 50 | 6 / 132 |
| IEEE S&P 2016 | [Distillation as a Defense to Adversarial Perturbations against Deep Neural Networks](https://people.cs.vt.edu/~gangwang/class/cs6604/papers/sp16.pdf) | 6 / 50 | 1 / 138 |

### 容易误读的地方

- **数量对应的对象。** [npm 研究，第 14 页](https://www.usenix.org/system/files/sec19-zimmermann.pdf#page=14)中的 167 指更新次数。模型保留了数字，却把它挂在了软件包数量上。只检查数字是否出现在译文中，会漏掉这种错误。
- **网站名和专业名词。** [开发者研究，第 4 页](https://teamusec.de/pdf/conf-sp-AcarBFKMS16.pdf#page=4)里，模型把 Stack Overflow 网站译成了“栈溢出”。[第 12 页](https://teamusec.de/pdf/conf-sp-AcarBFKMS16.pdf#page=12)讨论的是问答帖，thread 被译成了程序“线程”。
- **图表、脚注和公式。** [数据审计研究，第 4 页](https://reitermk.github.io/papers/2024/CCS3.pdf#page=4)的分数在文字层被拆成两个数字，模型正确还原为 1/2。但在[另一份 PDF 第 11 页](https://people.cs.vt.edu/~gangwang/class/cs6604/papers/sp16.pdf#page=11)，原图中的 ≠ 被提取为无法识别的控制字符和 =。三组都未能正确还原，按整句错误计分。新提示在 173 页中标出 7 页可疑输入，包含这一页，复核前后逐页提取的文字一致。7 页是触发次数，不代表检测到了所有问题。
- **语境中的反例。** 在 [LLM 代码分析](https://www.usenix.org/system/files/usenixsecurity24-fang.pdf)和[知情同意研究](https://www.blaseur.com/papers/ccs23-chaos.pdf)的标注术语中，本机精译各有零处错译，整句却仍有 2 句和 3 句不准确。术语正确也要检查句法和否定。

## 前两轮候选盲测

第一轮用 12 篇新论文。第二轮换用 4 篇此前未参与调试的论文。两轮未混合计算总错误率。表格中“本机精译”包括该路径实际发生的回退，以及语种识别失败。

| 轮次 | 引擎 | 可直接读 | 需润色 | 不准确句数 | 整句错误率 | 错译术语 / 标注处数 | 术语错误率 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2.2.0 | 103 | 202 | 295 / 600 | 49.17% | 177 / 1431 | 12.37% |
| 1 | 候选版 Chrome | 101 | 202 | 297 / 600 | 49.50% | 177 / 1431 | 12.37% |
| 1 | 候选版本机精译 | 391 | 132 | 77 / 600 | 12.83% | 63 / 1431 | 4.40% |
| 2 | 2.2.0 | 29 | 76 | 95 / 200 | 47.50% | 58 / 522 | 11.11% |
| 2 | 候选版 Chrome | 29 | 79 | 92 / 200 | 46.00% | 56 / 522 | 10.73% |
| 2 | 候选版本机精译 | 129 | 45 | 26 / 200 | 13.00% | 10 / 522 | 1.92% |

**揭盲后的统一勘误。** 第二轮原始术语错误数依次为 59、57 和 11。复查 [Lost at C 第 5 页](https://www.usenix.org/system/files/usenixsecurity23-sandoval.pdf#page=5) 后发现，前文描述购物清单程序，单句中的 list 译为“列表”也可接受。原评分错误地要求“链表”。三组统一减去这一次误判，保留该处在分母中。该句把 functions 译成了“功能”，仍算整句不准确。上表及下方分篇数字使用勘误后口径。

第 1 轮本机精译相对 2.2.0 有 378 句更好，192 句同档，30 句更差。6 句回退到 Chrome，4 句语种识别未得到英语。每句处理耗时中位数 2.67 秒，第 95 百分位数 5.28 秒。

第 2 轮本机精译相对 2.2.0 有 125 句更好，69 句同档，6 句更差。4 句回退到 Chrome，没有语种误判。每句处理耗时中位数 2.39 秒，第 95 百分位数 4.62 秒。

## 前两轮论文来源与分布

每篇 50 句。右侧两列为该轮本机精译的整句错误数和术语错误数，标题链接到实际使用的公开版本。

| 轮次 | 会议 | 论文（短标题） | 整句错 / 50 | 术语错 / 标注 |
| --- | --- | --- | ---: | ---: |
| 1 | USENIX Security 2022 | [Smart Home Privacy Policies Demystified](https://www.usenix.org/system/files/sec22-manandhar.pdf) | 4 / 50 | 2 / 115 |
| 1 | USENIX Security 2025 | [HyTrack](https://www.usenix.org/system/files/usenixsecurity25-wessels.pdf) | 6 / 50 | 1 / 118 |
| 1 | USENIX Security 2024 | [Why Aren’t We Using Passkeys?](https://www.usenix.org/system/files/usenixsecurity24-lassak.pdf) | 3 / 50 | 1 / 115 |
| 1 | NDSS 2021 | [Bringing Balance to the Force](https://www.ndss-symposium.org/wp-content/uploads/ndss2021_2B-1_23106_paper.pdf) | 7 / 50 | 5 / 122 |
| 1 | NDSS 2023 | [Detecting Unknown Encrypted Malicious Traffic in Real Time](https://www.ndss-symposium.org/wp-content/uploads/2023-80-paper.pdf) | 10 / 50 | 13 / 135 |
| 1 | NDSS 2019 | [Automating Patching of Vulnerable Open-Source Software Versions](https://www.ndss-symposium.org/wp-content/uploads/2019/02/ndss2019_05A-3_Duan_paper.pdf) | 7 / 50 | 8 / 134 |
| 1 | CCS 2023 | [Verifiable Learning for Robust Tree Ensembles](https://jermp.github.io/assets/pdf/papers/CCS2023.pdf) | 15 / 50 | 12 / 131 |
| 1 | CCS 2024 | [Rust for Embedded Systems](https://machiry.github.io/files/rustembedccs.pdf) | 4 / 50 | 5 / 118 |
| 1 | CCS 2024 | [Top of the Heap](https://www.cs.ucr.edu/~zhiyunq/pub/ccs24_safe_heap.pdf) | 5 / 50 | 4 / 135 |
| 1 | IEEE S&P 2012 | [Prudent Practices for Designing Malware Experiments](https://imchris.org/pubs/rossow_sp2012.pdf) | 9 / 50 | 9 / 102 |
| 1 | IEEE S&P 2024 | [Security, Privacy, and Data-sharing Trade-offs When Moving to the United States](https://softalpaca.github.io/assets/pdf/tran-2024-international.pdf) | 6 / 50 | 3 / 93 |
| 1 | IEEE S&P 2024 | [A Picture is Worth 500 Labels](https://par.nsf.gov/servlets/purl/10584562) | 1 / 50 | 0 / 113 |
| 2 | USENIX Security 2023 | [Lost at C](https://www.usenix.org/system/files/usenixsecurity23-sandoval.pdf) | 11 / 50 | 5 / 124 |
| 2 | NDSS 2021 | [Your Phone is My Proxy](https://www.ndss-symposium.org/wp-content/uploads/ndss2021_3B-2_24008_paper.pdf) | 8 / 50 | 4 / 134 |
| 2 | CCS 2024 | [Unmasking the Security and Usability of Password Masking](https://faculty.cc.gatech.edu/~frankli/papers/PasswordMasking_CCS24.pdf) | 2 / 50 | 0 / 133 |
| 2 | IEEE S&P 2020 | [Browsing Unicity](https://ps.tm.kit.edu/downloads/publications/deusser20browsing.pdf) | 5 / 50 | 1 / 131 |

## 前两轮的已知错误回放

两轮本机精译共出现 103 个错误句，包含勘误后确认的 73 处术语错误。修复时保留原文和引文，调整分词、英文学术短句识别、词义选择、数字校验和回退。选读 PDF 时，扩展从当前页文字层提取 5 项布尔提示，分别判断是否涉及图、编程、网络、恶意软件与测量，不把相邻原文送入模型。

对上述 103 句重新运行本机精译，按原标准复核，78 句恢复准确（包含还需润色的译文），25 句仍不准确。73 处已知术语错误均已消除。另从每篇按固定种子各取原来可直接读的 1 句和需润色的 1 句，32 句未新增语义错误。回放使用存档的当页提取文本计算主题，同样禁用校订。千分位处理改变了 1 句的输入空格。

这些样本已参与修复。回放只衡量已知问题和小规模回归风险，不能由此得到新版对新论文的错误率。尚未解决的问题包括转述时改变观点归属、把事实写成目的、图表与正文混排时语序错乱。

## 测试环境与抽样

1. 使用 Chrome for Testing 153.0.8010.12 和 PDF.js 5.4.624 的本机测试页。测试前验证扩展本地及会话存储为空，并让校订查询固定返回空值。提供 Chrome 英中语言包。精译测试副本在隔离配置中额外允许访问本机回环地址，并只写入启用标志。发布版默认不授予此权限。
2. 前两轮用 2.2.0 提取原文，最后一轮用 2.3.0。去掉 USENIX 封面和可识别的参考文献尾部。按英文 Intl.Segmenter 分句。候选以大写英文单词开头，长度 65–400 字符，至少 10 个英文词，以句末标点结尾。过滤明显的图表标题、部分出版信息、网址、邮件地址及特殊符号过密的行。每篇去重，按固定前缀与原句拼接后的 SHA-256 字典序取前 50 句。第一轮前缀为 `lr-lex-500-v1|`，第二轮为 `lr-lex-500-v2|`。每轮源文标注都在查看候选译文前锁定。
3. 使用 [腾讯 Hy-MT3 7B Q4_K_M](https://huggingface.co/tencent/Hy-MT3-7B-GGUF/tree/4447cb3fa166b0a9b7219fe942a7fa979ac46423)，Ollama 0.32.4，Apple M5，32 GB 统一内存。温度 0，上下文 4,096 个词元。耗时包括识别和本机调用，其他测试也可能占用同一设备。不同设备、模型版本及文档结构均会影响结果。
4. 这些结果评价相应冻结候选。后续根据已知失败进行的修复只作回归测试。仓库保留通用词条和自拟单元测试，不分发论文、整篇译文、个人校订或模型权重。

抽样来自少量论文，同一篇内语义和用词相关。即使某篇的术语错误为零，也不能外推到别的论文。若假设误差独立且样本有代表性，零错误时单侧 95% 二项分布上界为 `1 − 0.05^(1/n)`，至少需要 1,497 个这样的样本，上界才低于 0.2%。各轮的实测错误率均高于目标。
