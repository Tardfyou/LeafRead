# LeafRead 2.2 英译中跨论文测试

**整页翻译中断减少，单句语义仍须核对。** 对 20 篇安全论文的 348 个 PDF 页面进行离线回放，2.1.0 完成 336 页，修复后完成 348 页。末次冻结候选版对 48 句中的 19 句给出了可以直接阅读的译文，仍有 7 句关键错误。原生 Chrome 的对应数字为 17 和 6。

## 怎样避免使用已有译稿

- 对照版本为 [v2.1.0](https://github.com/Tardfyou/LeafRead/tree/v2.1.0)。每次用全新配置启动 Chrome for Testing 153.0.8010.12，仅带入 TranslateKit 组件与英中语言包。先断言扩展的本地及会话存储都为空，再让校订查询固定返回空，禁用页面网络。测试未配置 API 密钥。
- 用 PDF.js 5.4.624 在本地测试页加载真实 PDF 文字层，逐页点击扩展的「翻译本页」，读取语言、状态、原文和译文。两版均预热同一模型。预热前观察到的一次独立冷启动失败不计入主比较。测试包括封面、参考文献、附录与公式页。
- 固定旧版提取的文本，用英文分句器划分句子。筛选以大写英文单词开头、句末有标点、长度为 65–300 字符、至少 10 个英语词且不含网址的候选，排除明显的图表题和出版信息。依次分入数字、否定或限定、数字引文、一般叙述四组，按固定前缀 `lr-unseen-2234|` 加原句的 SHA-256 排序，每组取前三句。每篇 12 句，共 240 句。仍有少数表格行、脚注和残句入样，保留原分。
- 第一组 48 句用于调试。之后四组共 192 句，每轮先冻结候选版，再由脚本独立打乱原生 Chrome、2.1.0 和当轮候选的译文顺序。仅空格和部分标点不同的译文合并展示。由同一开发助手对照英文，在脚本隐藏版本标签的情况下评分，记录后再揭晓。这是单一模型自评，无独立译者或金标准。上下文或风格也可能暴露版本特征。

## 分轮盲评

每轮 48 句。前三个结果列按 **可直接读 / 需要修改 / 关键错误** 计数。后两列为候选版相对对照的 **胜 / 同档 / 负**。关键错误包括语义反转、重要事实丢失、核心术语错误及识别失败。同档不代表译文相同。

| 轮次 | LeafRead 2.1 | 原生 Chrome | 当轮候选版 | 对比 2.1 | 对比 Chrome |
| --- | --- | --- | --- | --- | --- |
| 复验 1 | 13 / 28 / 7 | 15 / 29 / 4 | 13 / 27 / 8 | 2 / 44 / 2 | 2 / 39 / 7 |
| 复验 2 | 13 / 23 / 12 | 15 / 24 / 9 | 17 / 24 / 7 | 8 / 39 / 1 | 5 / 42 / 1 |
| 复验 3 | 14 / 24 / 10 | 16 / 23 / 9 | 20 / 19 / 9 | 6 / 41 / 1 | 4 / 44 / 0 |
| 末次 | 15 / 26 / 7 | 17 / 25 / 6 | 19 / 22 / 7 | 6 / 40 / 2 | 3 / 43 / 2 |

四轮盲评中的每篇论文只入选一次，揭盲前不读取该组的译文来调试。每轮揭盲后才把该组用于诊断和修复，后续增加的两组分别验证新一轮修复。各轮候选不同，不能合并成同一版本的准确率。末次候选也有后续改动，包括脚注、标识符、术语和百分比修饰对象。下表是最终代码的回归，不是另一轮盲评。

## 逐页回归

| 指标 | 2.1.0 | 2.2.0 | 多余匹配项（旧 → 新） |
| --- | ---: | ---: | ---: |
| 英译中显示完成 | 336 / 348 | 348 / 348 | — |
| 对照原文可回拼（忽略空白） | 331 / 348 | 348 / 348 | — |
| 百分数字面值 | 1,204 / 1,359 | 1,358 / 1,359 | 11 → 1 |
| 方括号数字串 | 2,992 / 3,028 | 3,028 / 3,028 | 4 → 0 |
| 小数字面值 | 3,315 / 3,619 | 3,614 / 3,619 | 25 → 14 |

分母按旧版逐页提取的原文固定。对照回拼是指将每个显示单元的原文依序拼回，与该版从页面提取的文本比较，忽略空白。对文本做 Unicode 与标点规范化，逐页比较各项出现次数，重复出现也计数。失败页保留在分母中。方括号数字串包括数字引文，也可能包含数组下标。小数和百分比有交叉。英中数量级换算、图表标签和版本号也会影响字面匹配。数字出现不能证明它修饰的对象正确，读完一页也不能证明每一句都准确。公式页会保留推导式，特殊字体请核对原 PDF。

两个版本都成功的 336 页中，百分数字面值保留从 1,204/1,210 变为 1,209/1,210，方括号数字串从 2,992/2,999 变为 2,999/2,999。因此整体计数的主要提高来自恢复未译页。新版未按原格式复现的 5 个小数是 million / billion 到万、亿的等值换算。另有一处图表数字与百分号分行，不能据字面计数判定为正文漏译。

## 复核示例

| 原文线索 | 测试中观察到的问题 | 修复后复测 |
| --- | --- | --- |
| [访谈中的 transcripts](https://www.usenix.org/system/files/usenixsecurity24-sharma.pdf#page=7) | 按学校语境译为“成绩单” | 依据同段访谈线索使用“转录稿” |
| [20 more epochs](https://www.ndss-symposium.org/wp-content/uploads/2025-603-paper.pdf#page=12) | 误为“20 多个 epoch” | 表达为额外进行 20 轮训练 |
| [ground truth](https://www.cs.princeton.edu/~arvindn/publications/OpenWPM_1_million_site_tracking_measurement.pdf#page=14) | 在分类任务中误用“地面实况” | 结合训练和标注语境译为“真实标注” |
| [设备更新比例](https://www.ndss-symposium.org/wp-content/uploads/2025-1161-paper.pdf#page=12) | 把受影响机型的占比误写成更新的比例 | 译为“为 50% 的受影响智能手机型号提供更新” |
| [instrument 一段代码](https://www.usenix.org/system/files/usenixsecurity25-raffa.pdf#page=2) | 把修改代码以插入观测点误解成检测代码 | 正确出现“插桩”，整句中文仍可润色 |

## 论文与分组

使用公开的会议版本或作者版本，页数按实际下载的 PDF 计算。最后一列是各论文 12 句在**当轮盲评**中相对 2.1 的胜、同档、负。仓库只列来源，不打包论文、整篇译文或个人校订记录。

| 轮次 | 会议 | 论文（短标题，链接到原文） | 页数 | 胜 / 同档 / 负 |
| --- | --- | --- | ---: | --- |
| 调试 | USENIX Security 2023 | [Account Security Interfaces](https://www.usenix.org/system/files/usenixsecurity23-daffalla.pdf) | 19 | 仅调试 |
| 调试 | NDSS 2026 | [From Noise to Signal](https://www.ndss-symposium.org/wp-content/uploads/2026-f1902-paper.pdf) | 19 | 仅调试 |
| 调试 | ACM CCS 2023 | [Machine Learning in Windows Malware Classification](https://www.eurecom.edu/publication/7382/download/sec-publi-7382.3616589ccs.pdf) | 15 | 仅调试 |
| 调试 | IEEE S&P 2023 | [Privacy Leakage via Unrestricted Motion-Position Sensors](https://web.eecs.utk.edu/~jliu/publications/wu2023privacy.pdf) | 17 | 仅调试 |
| 复验 1 | USENIX Security 2025 | [Big Help or Big Brother?](https://www.usenix.org/system/files/usenixsecurity25-vekaria.pdf) | 21 | 0 / 12 / 0 |
| 复验 1 | NDSS 2024 | [Information-Based Heavy Hitters](https://www.ndss-symposium.org/wp-content/uploads/2024-388-paper.pdf) | 15 | 1 / 11 / 0 |
| 复验 1 | ACM CCS 2023 | [Read Between the Lines](https://www.cs.uic.edu/~polakis/papers/ghasemisharif-ccs23.pdf) | 16 | 1 / 10 / 1 |
| 复验 1 | IEEE S&P 2024 | [Poisoned ChatGPT Finds Work for Idle Hands](https://seclab.skku.edu/wp-content/uploads/2024/03/313000a178.pdf) | 19 | 0 / 11 / 1 |
| 复验 2 | USENIX Security 2024 | [User-Controlled Data Minimization Design in Search Engines](https://www.usenix.org/system/files/usenixsecurity24-sharma.pdf) | 17 | 2 / 10 / 0 |
| 复验 2 | NDSS 2019 | [DNS Cache-Based User Tracking](https://www.ndss-symposium.org/wp-content/uploads/2019/02/ndss2019_04B-4_Klein_paper.pdf) | 15 | 2 / 10 / 0 |
| 复验 2 | ACM CCS 2023 | [MDTD](https://labs.ece.uw.edu/nsl/papers/MDTD-CCS2023.pdf) | 15 | 2 / 9 / 1 |
| 复验 2 | IEEE S&P 2018 | [A Tale of Two Studies](https://userlab.utk.edu/files/papers/ruoti/2018/reynolds2018tale.pdf) | 17 | 2 / 10 / 0 |
| 复验 3 | USENIX Security 2023 | [Unsafe Rust 访谈研究](https://www.usenix.org/system/files/usenixsecurity23-holtervennhoff.pdf) | 18 | 3 / 9 / 0 |
| 复验 3 | NDSS 2025 | [PBP](https://www.ndss-symposium.org/wp-content/uploads/2025-603-paper.pdf) | 18 | 1 / 11 / 0 |
| 复验 3 | ACM CCS 2024 | [Peeking through the Window](https://cispa.saarland/group/stock/papers/agarwal2024window.pdf) | 15 | 1 / 11 / 0 |
| 复验 3 | IEEE S&P 2023 | [LazyTAP](https://smahmadpanah.github.io/papers/08-sp23/sp23.pdf) | 19 | 1 / 10 / 1 |
| 末次 | USENIX Security 2025 | [CloudFlow](https://www.usenix.org/system/files/usenixsecurity25-raffa.pdf) | 19 | 3 / 8 / 1 |
| 末次 | NDSS 2025 | [Vulnerability, Where Art Thou?](https://www.ndss-symposium.org/wp-content/uploads/2025-1161-paper.pdf) | 18 | 2 / 10 / 0 |
| 末次 | ACM CCS 2016 | [Online Tracking（作者扩展版）](https://www.cs.princeton.edu/~arvindn/publications/OpenWPM_1_million_site_tracking_measurement.pdf) | 20 | 0 / 11 / 1 |
| 末次 | IEEE S&P 2022 | [Differential Privacy and Swapping](https://par.nsf.gov/servlets/purl/10345460) | 16 | 1 / 11 / 0 |

## 逐句评分记录

以下按每篇的抽样顺序列出盲评等级，方便复核各轮小计。每个数字依次表示一条样本，2 为可直接读，1 为需要修改，0 为关键错误。页码按 PDF 物理页计，包含会议封面。前三句为包含数字的样本，其后依次为否定或限定、数字引文及一般叙述，每组 3 句。

| 轮次 | 论文 | 样本页码 | 2.1 | Chrome | 当轮候选 |
| --- | --- | --- | --- | --- | --- |
| 复验 1 | Big Help or Big Brother? | 7, 8, 10, 16, 9, 16, 15, 4, 4, 4, 4, 2 | `211211111211` | `211211111212` | `211211111211` |
| 复验 1 | Information-Based Heavy Hitters | 5, 2, 6, 8, 9, 3, 5, 4, 1, 2, 13, 1 | `211122110202` | `211122110212` | `211122210202` |
| 复验 1 | Read Between the Lines | 8, 5, 3, 3, 11, 2, 3, 1, 3, 2, 11, 10 | `221111111210` | `221111121211` | `121111111220` |
| 复验 1 | Poisoned ChatGPT Finds Work for Idle Hands | 2, 13, 9, 12, 16, 14, 3, 1, 17, 7, 8, 2 | `211012010101` | `211012110101` | `011012010101` |
| 复验 2 | User-Controlled Data Minimization Design in Search Engines | 3, 2, 4, 2, 7, 10, 7, 13, 4, 9, 3, 11 | `011202212111` | `111202212111` | `111222212111` |
| 复验 2 | DNS Cache-Based User Tracking | 8, 14, 11, 13, 3, 14, 3, 3, 4, 2, 13, 2 | `020101201112` | `020111221112` | `020111221112` |
| 复验 2 | MDTD | 13, 8, 3, 1, 7, 6, 3, 10, 5, 12, 11, 11 | `001210111102` | `001210011102` | `011211011102` |
| 复验 2 | A Tale of Two Studies | 3, 5, 8, 9, 7, 6, 2, 9, 1, 12, 8, 6 | `021201112112` | `221201112112` | `022201212112` |
| 复验 3 | Unsafe Rust 访谈研究 | 13, 10, 7, 8, 2, 5, 4, 14, 3, 3, 3, 6 | `110021120212` | `110021122222` | `110021222222` |
| 复验 3 | PBP | 11, 12, 9, 13, 3, 4, 13, 1, 3, 9, 5, 1 | `200121101112` | `200121101112` | `200121201112` |
| 复验 3 | Peeking through the Window | 4, 2, 9, 11, 11, 13, 13, 14, 4, 1, 3, 8 | `110210111122` | `110210111122` | `120210111122` |
| 复验 3 | LazyTAP | 13, 13, 10, 14, 4, 5, 14, 14, 11, 2, 9, 8 | `110211202112` | `110201212112` | `110201222112` |
| 末次 | CloudFlow | 7, 4, 4, 15, 11, 8, 14, 12, 15, 13, 2, 12 | `221211111201` | `221211112201` | `122211112202` |
| 末次 | Vulnerability, Where Art Thou? | 6, 6, 12, 11, 13, 10, 4, 14, 11, 4, 13, 5 | `110122111111` | `111122112111` | `110222112111` |
| 末次 | Online Tracking（作者扩展版） | 6, 9, 12, 11, 4, 1, 3, 3, 2, 3, 14, 1 | `222210211221` | `222210211201` | `222210211201` |
| 末次 | Differential Privacy and Swapping | 9, 8, 5, 3, 8, 4, 2, 3, 5, 5, 1, 4 | `110112001012` | `112112001012` | `112112001012` |

## 局限

同一套本机模型仍会在长句里混淆主语和修饰语，尤其是条件从句、跨栏列表、混有公式的文字及缺少上文的短句。输出对不同 Chrome 模型版本可能有差异。不能将这次小样本中观察到的分数外推到所有论文、语言或网站。
