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
- 2026-12-04 · Maker chose build: A visitor on / can queue the credited sample or real files, including two ~6 MB, 4000×3000 baseline JPEGs, change output scan mode or background without the too — why: Every blocker is a built-page defect the approved plan already requires the opposite of. PRD and tool-specs require in-browser conversion, SOF2/SOF0 read from the delivered bytes, per-file download and a ZIP. On the live preview I confirmed (from run_00bad4dd-0d6-infra-qa)
- 2026-12-04 · 示例署名（CC BY）的固定格式：[data-shipsite-example-credit] 内须含带引号的作品全名 "The Golden Gate Bridge San Francisco United States"、作者 Giuseppe Milo、CC BY 3.0 许可链接，以及作品来源页链接（commons.wikimedia.org 的文件页）；许可链接不能替代来源链接。 — why: prd.md:98 规定随样本展示作品名、作者、来源与许可；QA 两轮判定当前署名缺引号标题与来源页链接（Chromium 与 WebKit 均未通过）。 (from run_384212a1-e90-infra-qa)
- 2026-12-03 · Do not sell a countdown or a fabricated deadline on pricing. Free conversion has no usage cap and no account. An unchanged JPEG that already matches the chosen scan mode is delivered as the original bytes (原样); only a co — why: The expired 2026-12-03 countdown and raw ISO were invented at build time. Terms invented a free allowance. Home copy contradicted the PRD coefficient path. (from run_60a8ebdc-b4b-infra-qa)

## Open issues
- 2026-12-04 · QA keeps finding: route-1:tool-loop-needs-scroll:at 1440x900 before the run, the loop itself is 3548px tall (379-3927px), more than the 900px screen, so no scroll position shows it whole; below the fold: control a "Under — why: it blocked 4 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 4×] (from run_50302eeb-3f4-infra-qa)
- 2026-12-04 · Full-size baseline JPEGs could fail progressive verification because the old byte scanner treated FF C0/FF C2 inside APP/metadata payloads as the frame header; process.js now walks JPEG segments, and duplicate outputs ke — why: QA's original two-copy water-lilies real-use replay now passes in Chromium; a labelled 4000×3000 substitute passed the same two-copy progressive/download/ZIP readback in Chromium and WebKit without weakening SOF verification. (from run_50302eeb-3f4)
- 2026-12-04 · QA keeps finding: real-use-run:batch-jpeg: the tool showed its error state 1.6 s after the start with 2 x water-lilies.jpg (6.2 MB) ("Verified results0 verified, 2 failed"), in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_00bad4dd-0d6-infra-qa)
- 2026-12-04 · QA keeps finding: real-use-control:batch-jpeg:output-scan-mode: the tool showed its error state after the change (the page answered 0 s after the change), in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_00bad4dd-0d6-infra-qa)
- 2026-12-04 · QA keeps finding: route-1:jtbd-e2e-failed:client-image,client-image:batch-jpeg:sample:progressive-pair:tool-spec-setup-surface-invalid:batch-jpeg:expected one same-page surface, found 2 (<section> inside the tool's root  — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_4d924aaf-cc0-infra-qa)
- 2026-12-04 · QA keeps finding: jtbd-e2e:no-tool-route-completed-a-real-browser-action — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_4d924aaf-cc0-infra-qa)

## Lessons
- 2026-12-04 · A setting change must not set the tool or its output to data-state=error while the queue is still readable. error=unconfirmed means the delivered bytes’ SOF did not match the selected mode; never show that as “Cannot rea — why: On the live preview, switching scan mode or background after a success immediately set #tool and [data-tool-output] to error, and QA’s baseline ZIP passed as “2 verified” without the string SOF0. Two 6.2 MB JPEGs failed in ~2s with worker error=unconfirmed whi (from run_00bad4dd-0d6-infra-qa)
- 2026-12-04 · The Golden Gate sample must be a real JPEG file at /images/golden-gate-bridge.jpg (bytes start FF D8), not a fetch that falls back to HTML. Credit is a quoted title plus a link to the Wikimedia file page, not a licence m — why: ver_d13f5f59-244 still 404s the sample (public/images has only marketing PNGs), the credit has no anchor, section.lesson.reading blocks make the loop 3689px, and two 6.2 MB water-lilies files fail in 1.6s in both browsers while smaller PNGs succeed. (from run_d13f5f59-244-infra-qa)
- 2026-12-03 · The codec page and worker must share one message: the page posts a File (or bytes the worker actually reads) plus resize, not a bytes/width object the worker treats as data.file. Show SOF0/SOF2 and downloads only after r — why: QA on ver_60a8ebdc-b4b: BatchTool posted {bytes, width} while process.js read data.file and resize, so every readable file was labeled unreadable and no JPEG or ZIP was produced. (from run_60a8ebdc-b4b-infra-qa)
