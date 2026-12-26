# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-12-26 · Owner account has no zone for seamus.ns.cloudflare.com; adding zone cloudflare.com was rate-limited by Cloudflare (error 1105, retry after 3h, attempted 2026-12-27). Next run: retry POST /zones name=cloudflare.com first. — why: Repair run asked for the zone holding the account's nameserver seamus.ns.cloudflare.com; none of the 11 zones matches (only alina/seamus.ns.cloudflare.com as NS of site zones), and the add returned 1105 too-many-attempts. No Workers route, DNS record or NEXT_P (from run_7a65ae60-0fb)
- 2026-12-26 · 设计契约已定稿并保留（check_design passed）；render_draft 第二回合重试仍因站长 Cloudflare 浏览器额度用尽被拒，首页首屏仍未渲染。 — why: 连续两回合 owner_browser_unavailable:daily_allowance_spent；草稿已过 self_check_draft。下回合（构建或设计）应先补跑 render_draft(pages:/,states:working,scored) 核对首屏再动工。 (from run_8ec9dc5c-4c2)
- 2026-12-26 · PSL Rating 设计契约已通过 check_design；首页首屏草稿已保存但未能渲染——render_draft/self_check 渲染与 browse 因站长 Cloudflare 浏览器当日额度用尽（owner_browser_unavailable:daily_allowance_spent）被拒。下次设计或构建回合应先补跑一次 render_draft（states: working, scored）核对首屏。 — why: 渲染是平台额度问题而非草稿缺陷；草稿本身已通过 self_check_draft，无未处理的 measured_broken。 (from run_8ec9dc5c-4c2)

## Lessons
_(none yet)_
