-- ============================================================
-- platform_capabilities — Lex notes drop the AFSL/AR premise
-- ============================================================
-- BTS gives no financial advice, holds no AFS licence and is not an Authorised
-- Representative. The row seeded in 20260621170002 still described Lex's review
-- as "under AFSL/AR", and Simon reads these notes when routing. Only the notes
-- text changes; status, phase and tools are untouched. Idempotent: re-running
-- sets the same value.
-- ============================================================

UPDATE platform_capabilities
SET notes = 'Reviews content drafts (esp. on-chain valuation framing) for advice-vs-context. Flags buy/sell signals and price predictions; logs a verdict to agent_activity. Advisory — never replaces human approval.'
WHERE agent_name = 'lex' AND capability = 'content_compliance_review';
