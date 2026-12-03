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
- 2026-12-03 · Maker chose build: A visitor can queue real images or a credited example, press an enabled Convert batch control, and leave with verified JPEG files and a ZIP. Pricing no longer s — why: QA blocked on a built tool, not a wrong plan. The PRD and tool spec already require an in-browser queue, @primary Convert, SOF verification, per-file download, and [data-zip]. The page posts {bytes, name, type, mode, quality, width, backgro (from run_60a8ebdc-b4b-infra-qa)
- 2026-12-03 · Do not sell a countdown or a fabricated deadline on pricing. Free conversion has no usage cap and no account. An unchanged JPEG that already matches the chosen scan mode is delivered as the original bytes (原样); only a co — why: The expired 2026-12-03 countdown and raw ISO were invented at build time. Terms invented a free allowance. Home copy contradicted the PRD coefficient path. (from run_60a8ebdc-b4b-infra-qa)

## Open issues
_(none yet)_

## Lessons
- 2026-12-03 · The codec page and worker must share one message: the page posts a File (or bytes the worker actually reads) plus resize, not a bytes/width object the worker treats as data.file. Show SOF0/SOF2 and downloads only after r — why: QA on ver_60a8ebdc-b4b: BatchTool posted {bytes, width} while process.js read data.file and resize, so every readable file was labeled unreadable and no JPEG or ZIP was produced. (from run_60a8ebdc-b4b-infra-qa)
