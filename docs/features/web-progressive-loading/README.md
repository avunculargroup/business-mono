# Progressive loading (`apps/web`)

Pages in the internal platform wait for every fetch before painting anything, and the
dashboard waits on five outside APIs as well. This folder specs the fix: shell and header
first, each block streamed behind its own `<Suspense>`, one auth round trip per render, and a
loading boundary on every route. Along the way it fixes a row-cap bug that has left every
on-chain sparkline on the dashboard blank.

**Status:** In progress — steps 1–3 built, steps 0 and 4 open (settings checks) · **Last updated:** 2026-12-05

-----

## Documents in this folder

| File | What it is | Read it when |
|------|-----------|--------------|
| [`spec.md`](./spec.md) | Causes with evidence, the sparkline landmine, the changes, what must not change, tests, acceptance | Before any session |

## Build sequence

Data layer → layout → page, the usual order. Each step ships on its own.

| Step | What | Spec section | State |
|------|------|--------------|-------|
| 0 | Check the Vercel function region and the hosted API max-rows setting. Settings only, no code | [§4.5](./spec.md#45-region-item-7), [§3](./spec.md#3-the-landmine-on-chain-sparklines-are-empty) | Open |
| 1 | Sparkline views + repository change. Sparklines come back | [§3](./spec.md#3-the-landmine-on-chain-sparklines-are-empty) | Built |
| 2 | `app/(app)/loading.tsx`, the pending-count promise, `getPrincipal` everywhere | [§4.2](./spec.md#42-layout-paint-the-shell-first-item-4), [§4.3](./spec.md#43-one-auth-round-trip-per-render-item-5), [§4.4](./spec.md#44-loading-boundaries-everywhere-item-6) | Built |
| 3 | Split the dashboard into Suspense blocks | [§4.1](./spec.md#41-dashboard-stream-every-block-items-1-2) | Built |
| 4 | Optional: `getClaims()` if the project uses asymmetric JWT keys | [§4.3](./spec.md#43-one-auth-round-trip-per-render-item-5) | Open |

Referenced from: [`../../README.md`](../../README.md) (docs index).
