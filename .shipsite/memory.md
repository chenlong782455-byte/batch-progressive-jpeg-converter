# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
- 2026-12-03 · 不要把所选输出方式当作核验结果；只有重新读取该文件的成品字节后才显示 SOF0 或 SOF2 并开放下载。 — why: 处理中若直接引用目标选项，会把尚未完成甚至最终失败的文件误标为可交付。 (from run_d5593ab4-31e-design)

## Product decisions
- 2026-12-04 · Maker chose build: Make the home tool's first screen and the example path launch-clean, all verified in a real browser at 1440×900 and 390×844: 1. Example works end-to-end: the "T — why: Every blocker is a page-level defect the approved plan already forbids or requires the opposite of; nothing upstream is wrong. The PRD (prd.md:98) already specifies this exact Golden Gate example with full quoted-title/source/license attrib (from run_384212a1-e90-infra-qa)
- 2026-12-04 · 示例署名（CC BY）的固定格式：[data-shipsite-example-credit] 内须含带引号的作品全名 "The Golden Gate Bridge San Francisco United States"、作者 Giuseppe Milo、CC BY 3.0 许可链接，以及作品来源页链接（commons.wikimedia.org 的文件页）；许可链接不能替代来源链接。 — why: prd.md:98 规定随样本展示作品名、作者、来源与许可；QA 两轮判定当前署名缺引号标题与来源页链接（Chromium 与 WebKit 均未通过）。 (from run_384212a1-e90-infra-qa)
- 2026-12-03 · Maker chose build: A visitor can queue real images or a credited example, press an enabled Convert batch control, and leave with verified JPEG files and a ZIP. Pricing no longer s — why: QA blocked on a built tool, not a wrong plan. The PRD and tool spec already require an in-browser queue, @primary Convert, SOF verification, per-file download, and [data-zip]. The page posts {bytes, name, type, mode, quality, width, backgro (from run_60a8ebdc-b4b-infra-qa)
- 2026-12-03 · Do not sell a countdown or a fabricated deadline on pricing. Free conversion has no usage cap and no account. An unchanged JPEG that already matches the chosen scan mode is delivered as the original bytes (原样); only a co — why: The expired 2026-12-03 countdown and raw ISO were invented at build time. Terms invented a free allowance. Home copy contradicted the PRD coefficient path. (from run_60a8ebdc-b4b-infra-qa)

## Open issues
- 2026-12-04 · 示例图必须以真实 JPEG 字节提供：本版 /images/golden-gate-bridge.jpg 的抓取返回 text/html、bytes 为 null（资源缺失走了 HTML 回退），所以上传文件能转换核验，示例却报 Cannot read this file。换示例或改路径后，必须在真实浏览器跑通 队列→转换→1 个已核验结果→单文件与 ZIP 下载。 — why: run_384212a1-e90 的 real-use 日志（Chromium 与 WebKit）显示示例文件 type=text/html、bytes=null；QA 复现 "[data-tool-output]" data-state="error"。 (from run_384212a1-e90-infra-qa)
- 2026-12-04 · QA keeps finding: route-2:mobile-text-fragmented:th 32x218px — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_384212a1-e90-infra-qa)

## Lessons
- 2026-12-03 · The codec page and worker must share one message: the page posts a File (or bytes the worker actually reads) plus resize, not a bytes/width object the worker treats as data.file. Show SOF0/SOF2 and downloads only after r — why: QA on ver_60a8ebdc-b4b: BatchTool posted {bytes, width} while process.js read data.file and resize, so every readable file was labeled unreadable and no JPEG or ZIP was produced. (from run_60a8ebdc-b4b-infra-qa)
