# Feature Spec — Daily Social Post Images

**Platform:** Bitcoin Treasury Solutions Internal Platform
**Feature:** An image generation step for `social_post_from_news` (see `docs/daily-social-posts.md`)
**Status:** Sessions 1–3 built; canon v1.2. The step 0 bake-off was dropped: tested in production (see Decisions)
**Last updated:** 2026-11-20 (headline cards: square art beside a headline set by code, canon v1.4)
**Suggested repo path:** `docs/features/social-post-image/feature-spec.md`

-----

## Overview

Each morning the daily routine produces a LinkedIn draft and an X draft for each founder. This feature adds on-brand illustrations to the run: up to three candidates, one selected, which both drafts share. The founder reviews the selected image with the copy and can switch to another candidate.

The hard part is not generating an image. It is making image #40 look like it belongs with image #1. Image models drift: each prompt is read fresh, and a model fills any gap in the prompt with its own defaults (gold coins, rocket ships, a blue gradient). This spec treats consistency as a data problem rather than a prompting trick. It has three layers:

1. **A versioned brand visual canon.** This is the base prompt, the palette, layout presets and a prohibited list. It lives in a `brand_visual` table next to `brand_voice`, not in code.
2. **A structured brief per post.** An LLM step names the post's **hook** (its most specific phrase), reads it for its **tension** (the uneasy or unresolved idea, not the topic) and proposes six concepts about the hook, each a familiar **symbol** with one visible **twist**. A text-only reviewer then shortlists three to render. The brief never writes the final prompt.
3. **Deterministic assembly.** A pure function joins the canon, the brief and the platform format into the exact prompt the image model receives. That prompt is stored with the image as its audit trail.

**Style anchors** add to this: approved images go back into the model as reference images. The voice work taught us that showing an example beats describing it. The `voice_snippets` library exists because the `example_posts` JSONB described a voice without showing it. Style anchors apply the same lesson to images.

The style is a **bold two-colour linocut**: black ink and one flat gold on bright paper, one big iconic subject that reads at phone size (canon v1.2). Each run renders up to three candidates, each cropped per platform. Code corrects the paper colour of each render, then places the **BTS mark** in the bottom-right corner of each crop. The model never draws the mark.

**Canon v1.1 (2026-11-08)** replaced v1.0's closed motif list after the first real post. "Twenty years ... The trigger? Nobody knows ... rethinking what 'safe' means" came back as a pencil hourglass with gold sand, centred in a wide frame on yellowed paper. The motif list mapped the post's topic to a stock symbol and ignored its point. The fix was art direction, not a better model: a better model would only draw a nicer hourglass.

**Canon v1.2 (2026-11-09)** corrected v1.1's overcorrection. Its first three images, for the ASIC CP 392 post ("140 businesses have applied ... Clarity's coming. April 2027."), were a half-drawn bridge pier, fence posts trailing into guidelines, and pipe stumps under scaffolding lines. Each was a clever concept sketch, and each needed a caption to make sense. In a feed nobody reads the caption. v1.2 sets the bar at the **half-second test**: someone scrolling past on a phone recognises the subject and gets the idea without reading the post. So it uses a familiar symbol (stock symbols are allowed again) with one twist, printed big as a linocut.

**Headline cards (canon v1.4, 2026-11-20)** are the default card. The images printed well under v1.3, but most ideas were still riddles. The posts are abstract finance (buybacks, index exclusion, real wages, a split RBA vote), and our rules forbid the literal picture (no text, coins, charts or faces), so the brief fell back on **allegory**: "a compass set on a sinking boat gives direction without seaworthiness"; a snapped dipstick, a rusted tape measure and a tailor's tape cut short for the hook "measuring stick" three days running; a tree whose roots "barely hold the ground", which rendered as a healthy tree of life. The viewer had to recognise the object, decode the fable and connect it to the post: three steps, where a feed allows one. Nearly every concept was also "familiar object, but broken". The fix magazines use is a short headline beside the picture: the picture sets the mood, and three to six words carry the meaning. The headline is **set in real type by code, never drawn by the model**, so the no-text rule for the model stands. See [Headline cards](#headline-cards-canon-v14).

The step is **best-effort**. It runs after both drafts are persisted, and no image failure can sink the routine.

-----

## Scope

### In scope

- `brand_visual` singleton: base prompt, palette, motif vocabulary, prohibited terms, style anchors, version
- Image brief step (LLM, structured output) with a deterministic brief linter
- Deterministic prompt assembly (`buildImagePrompt`, pure)
- Render through OpenRouter's Image API, store the image in Supabase Storage, and insert `content_images` rows (`source = 'ai_generated'`)
- One master render per run (16:9), cropped per platform: 1600×900 for X and 1200×627 for LinkedIn
- BTS mark overlaid bottom-right on every platform crop, by code after render
- Motif rotation across days, reusing the `history.ts` pattern
- An image slot on `/content/[id]`: preview, alt text, regenerate, edit brief, remove, promote to style anchor
- An image download in the copy-out view (`/content/[id]/copy`)
- The image at full width in each post preview in the founder's draft email
- New model scopes for the brief and the render steps
- A `/brand` → Visual tab to edit the canon

### Out of scope

- Images in the campaign variant workflow. The building blocks here are written so campaigns can reuse them later; wiring that up is a separate change.
- Text, logos or wordmarks rendered by the image model (see "Text policy"). The BTS mark is composited by code, never generated.
- A wordmark alongside the mark. The headline card's headline and kicker, set by code, are the only text on a card
- Automated posting with images (LinkedIn `/rest/images` upload, X media upload). This belongs to the posting phase in `docs/features/linkedin-posting/feature-spec.md`.
- Vision-model QA of rendered output → deferred. Human review is the gate.
- Video or animated output

-----

## User stories

**As a founder, I need to:**

- See a draft image beside each morning's draft posts, in the same review flow
- Trust that the image looks like BTS: same palette, same sketch style, the BTS mark in the same corner, no crypto clichés
- Regenerate an image I don't like, or edit its brief and regenerate, without leaving `/content/[id]`
- Edit alt text before posting, with Lex's verdict on it shown as a chip
- Download the right crop for each platform from the copy-out view
- Promote a good image to a style anchor so future images look more like it
- Change the visual canon (palette, motifs, prohibitions) from `/brand` without a deploy
- Know exactly which prompt, model and canon version produced any image

**As the routine, I need to:**

- Produce an image only after the copy exists, so the image fits the post's angle and not just the headline
- Skip the image cleanly when a story has no honest visual (the quiet path)
- Avoid using the same motif several days running
- Never block, delay or fail the drafts because of an image problem

-----

## Design decisions

Each decision traces back to existing evidence or an existing principle.

| Decision | Why | Evidence / precedent |
|---|---|---|
| Canon in a DB table, not in code | Founders tune it without a deploy, and it is versioned like voice | `brand_voice` v1.3 pattern; brand-voice migration moved voice out of markdown |
| The LLM writes a **brief**, never the final prompt | Keeps every image's style fixed and leaves only the subject to vary. An LLM that writes free-form prompts brings back the drift we are trying to remove. | Principle: deterministic before LLM |
| ~~Closed motif vocabulary~~ **(retired in v1.1)** | v1.0 used a short list of on-brand metaphors as the defence against cliché. In practice it mapped topics to stock symbols: the first real post ("Twenty years ... nobody knows the trigger") became a centred hourglass. Replaced by the device and layouts below. | The 2026-11-08 example, recorded in the Overview |
| The brief finds the **tension**, not the topic | The interesting idea in a post is what is surprising, uneasy or unresolved. An image of the topic is filler. | The hourglass ignored "nobody knows the trigger" and "what 'safe' means" |
| ~~**Drawn vs not yet drawn** is the house device~~ **(retired in v1.2)** | v1.1 drew the known part in full and left the uncertain part as construction lines. The images were clever but did not read at phone size. | The ASIC CP 392 example, recorded in the Overview |
| **A familiar symbol with one twist** | Recognition must be instant, so the symbol is one everyone already knows; one visible change ties it to this post. Originality comes from the twist, not the symbol. | The half-second test; the brief's worked examples |
| The brief anchors on the post's **hook** | A symbol of the topic illustrates every post on the subject. The hook ("capital buffers", not "regulation") is what makes it this post. It says what the post is about, not which words to pun on: ideas start literal (2026-11-11). | The capital-buffers post: a balance scale and a farm gate, both pictures of "regulation" |
| A **text-only reviewer** shortlists before rendering | Judging an idea costs a fraction of a cent; a render costs cents. The brief proposes six, the editor scores them, and only the top three are rendered. | The capital-buffers post's scale had the weighted pan sitting higher; nothing checked it before the render |
| The reviewer is **acted on**, not just recorded | When fewer than three ideas pass, one more text-only brief carries the reviewer's notes; a gap after that is filled with the best-scoring rejects, never the brief's first three. A second round of text costs a fraction of a cent; a bad render costs about 7 cents and a wasted candidate. Only an unusable review falls back to brief order. | The "playbook" run: all six ideas scored 5–10 of 15, and the fallback rendered the first three, including the 5/15 chalk line |
| **Linocut style** | Solid black masses and a flat gold shape read at thumbnail size, where fine pencil lines vanish. It is consistent by construction: few colours, few marks. | Canon v1.2 style block |
| **Layout presets**, chosen per concept | v1.0's "asymmetric balance" was ignored; a named layout is followed | The hourglass sat dead centre in a 16:9 frame |
| ~~**Stock-symbol terms** in the linter~~ **(retired in v1.2)** | v1.1 banned hourglass, clock, compass and the rest. That pushed the brief to obscure subjects. v1.2 wants familiar symbols, with a twist. The finance clichés stay banned: that rule is compliance, not taste. | The ASIC CP 392 example |
| **Bars stripped, legibility gated in code** | Models sometimes letterbox a render, which also fooled the paper sample. A render that is mostly paper or mostly ink fails at phone size. Both are cheap, deterministic checks. | The cream-and-letterbox case, reproduced in `imageCompose.test.ts` |
| **Paper correction in code** | "Warm off-white" rendered as aged parchment. Sampling the empty corner and scaling each channel fixes it deterministically. | The hourglass's paper was yellow, not `#FAFAF8` |
| **Three candidates, founder picks** | One render is a lottery. Three distinct concepts, each with its tension shown, let the founder judge the idea. | Unpicked candidates are the signal a later feedback step learns from |
| Deterministic brief linter, one re-brief, then skip | Same shape as the AI-tell gate: flag, one rewrite pass, never loop | `socialPost/aiTell.ts` |
| Style anchors as reference images | Showing beats describing | `voice_snippets` replaced `example_posts` for the same reason |
| Image runs **after** copy is persisted | A failure cannot lose drafts, and the brief can read the actual post | Existing rule: email is best-effort and drafts save first |
| `skip` is a valid brief outcome | Forcing an image onto a story that doesn't suit one produces filler | Principle: the quiet-day path is mandatory |
| No text in generated images | Image models garble text. Image text also never passes Lex, and screen readers can't read it. | Lex reviews copy only |
| No directional charts, arrows, price imagery | An up-and-to-the-right picture says what the copy is careful not to say | Principle: state facts, never conclusions; neutral delta colour rule |
| Each render cropped per platform; selection is per run | Keeps the two posts visually identical, while each platform still gets its native ratio | `content_images` spec: "same upload can be reused across variants"; `platform_specs.image_specs` ratios |
| ~~Sketch style~~ **(replaced by linocut in v1.2)** | A sketch reads as human and considered, not machine-made, and sits well beside founder-voice copy. Its slightly rough quality also hides small model artefacts that clean vector line art would show. | Decided by Chris 2026-11-07; within the design skill's "simple line art in the warm palette, not playful or cartoon" |
| BTS mark composited by code, never generated | Image models redraw logos inaccurately. Placing the real SVG by code gives the exact mark at the exact size and position every time. | Text policy, same reasoning |
| Style anchors stored **without** the mark | If anchors carried the logo, the model would learn to draw its own version of it | Reference images are imitated closely |
| Prompt, brief, model, canon version and cost stored per image | Provenance-first: any image can be explained later | `generated_documents.variable_values` audit pattern |

-----

## Headline cards (canon v1.4)

One render per run, as before. When the run has a lint-clean headline that fits, the art is **square** and code composes it into each platform card; otherwise the run renders the image-only 16:9 card as before. The card type is decided **before** the render, because it sets the art's aspect ratio (`aspect_ratio: "1:1"` for a headline card).

### Layout: LinkedIn, 1200 × 627

| Element | Spec |
|---|---|
| Ground | Paper `#FAFAF8`, whole card |
| Art panel | Square art, **627 × 627**, flush right (x = 573) |
| Text panel | Left 573px. Padding: 56 left, 36 right (text 481 wide). Text block vertically centred |
| Kicker | DM Sans SemiBold (600), 20px, uppercase, letter-spacing 0.08em, `#9A7A2E` (`--color-accent-dark`). 16px gap to the headline |
| Headline | Playfair Display Bold (700), sentence case, `#1A1915`. Fit by size: start at **64px**, step down 4px to a **44px** minimum, until it fits in **≤ 4 lines** across 481px. Line height 1.1 |
| Mark | Bottom-right, `markPlacement` as before: the art panel's bottom-right corner, which the canon keeps as empty paper |

### Layout: X, 1600 × 900

The same layout scaled by 900 / 627: art 900 × 900 flush right, text panel 700px, every size and padding × 1.435 (headline 92 → 63px, kicker 29px, padding 80 / 52).

Sizes and line count come from `brand_visual.card` (`headline_size_max`, `headline_size_min`, `max_lines`, `kicker`, `enabled`), editable in `/brand` → Visual → Headline cards. `cardLayout()` in `apps/agents/src/workflows/socialPost/headlineCard.ts` holds every number in one place.

### Typesetting

- **Bundled static TTFs**: Playfair Display Bold and DM Sans SemiBold (Google Fonts static instances) with their OFL licences, in `apps/agents/assets/fonts/`, copied to `/app/assets` by the Dockerfile.
- **Measured and drawn with `opentype.js`** (1.3.4: no dependencies, reads TTF, measures with kerning and emits glyph paths). Every glyph becomes an SVG `<path>`; the SVG carries no `<text>` and no font name, so sharp/librsvg rasterises it with no font lookup and Railway needs no fontconfig.
- **Pure, unit-tested**: `wrapHeadline` (greedy, never breaks inside a word), `fitHeadline` (largest size that fits the line limit), `cardLayout` (geometry per platform).
- **Composition**: `composeHeadlineCard(art, { kicker, headline }, crop, mark)`: paper canvas → art resized into the panel → text SVG → mark.
- **Typographic quotes** (`’`, `“ ”`) in the printed headline: straight ones are converted.
- **Seam**: `correctPaper` runs on the square art before composing, so the art's paper meets the card's. The headline composition paragraph keeps the art's left 8% as empty paper, so no ink draws a hard cut down the card.

### Image-only fallback

No valid headline, or `brand_visual.card.enabled` false: the image-only full-bleed card from a **separate 16:9 render**. The square art is never stretched. If the type cannot be set after a square render (composition throws), the square art is centred on paper at the platform size, with the mark.

### The brief, the review and the kicker

- **Headlines**: the brief writes three, best first: the post's point in three to six words, a statement or a short question, sentence case, ending with `.` or `?`, only facts and figures that appear word for word in the post, stating never advising.
- **`lintHeadline`** (`@platform/shared`, pure): 2–7 words and ≤ 48 characters; ends with `.` or `?`, no `!`; sentence case (acronyms of ≤ 5 letters allowed; Title Case flagged unless the post capitalises the words); `HEADLINE_PROHIBITED_TERMS` from `naming.md` → Words to avoid; every number must appear in the post (minus signs, thin spaces and `$` normalised). Since 2026-11-21: the capital rule looks at the first **letter**, so a headline opening on a figure (`$1.3 trillion. No reversal.`, `18 years.`, `−15.`) passes it, while `"safe" isn't safe.` still fails; and spelled-out numbers count as figures (`numberWordsToDigits`: zero to twenty, the tens, hundred, thousand, million, billion, trillion, dozen, hyphenated forms), applied to both headline and post, so `eighteen` matches a post's `18` and `twenty` against `18` is flagged. Approximation words ("almost", "nearly", "over") are not checked.
- **The reviewer chooses** among the lint-clean headlines on the same call that scores the concepts (no extra LLM call). `chooseHeadline`: the reviewer's valid choice, else the first clean one, else none. On a round-two run, round one's headlines are used when it has a clean one.
- **Fit**: a chosen headline that does not fit at the minimum size within the line limit gives way to the next clean one; if none fits, image-only.
- **Kicker** (2026-11-21): the brief writes `kicker`, the post's subject in one to three plain words as a reader would name it, in sentence case ("Bitcoin security", "Business confidence", "Interest rates", "Company treasuries", "Digital asset rules", "Real wages", "Self-custody"). Not a section name, a category or a slogan. Code uppercases it for printing. **No internal category, enum value or topic tag is ever printed**; `news_items.category` plays no part.
- **`lintKicker`** (`@platform/shared`, pure): 1–3 words, ≤ 24 characters, letters, spaces and hyphens only; `HEADLINE_PROHIBITED_TERMS`; not an ingest bucket word on its own (`regulatory`, `corporate`, `macro`, `international`, `general`), which catches the model echoing the category; not the company name in any register. A missing or failing kicker means **no kicker**: the headline sits alone and the text block re-centres vertically. There is no fallback. The reviewer does not score it. `kicker` and `kicker_flags` are recorded in `proposed_actions`. Rendering a founder's brief onto a headline card keeps the stored kicker only while it passes `lintKicker`, so a pre-2026-11-21 category label is dropped.
- **The picture's job changes**: with a headline beside it, it needs to be recognised in half a second and feel right. One strong everyday object or scene, shown plainly; a twist when it is simple and visible, never a fable.
- **At most one broken object**: the brief is told so, and `lintImageBrief` keeps the first concept matching `BROKEN_OBJECT_TERMS` and drops the rest. Round two drops a broken concept if round one already has one.
- **No repeated hooks**: the last five runs' hooks go into the prompt ("don't reuse them or their central noun"). A repeat (exact, or one inside the other after normalising) is logged as `hook_repeat: true`; it never blocks.

### Lex, alt text and storage

- **Lex** classifies the headline on a second advisory call beside the alt-text one (`classifyHeadline`). Same treatment: never blocks; a chip when the verdict is not `educational`; a fail-safe verdict when the call fails.
- **Alt text** leads with the headline, built in code: `“{headline}” — {alt_text}`.
- **Storage**: the unmarked art master (`master-1x1.png` for a headline card's render, `master-16x9.png` otherwise) is kept beside the composed, marked platform cards, so text edits recompose without a render. `storage_path` stays the composed card.
- **Recompose** (`content_image_requests.action = 'recompose'`): rebuilds the selected group's cards from the stored master with the founder's headline and kicker, or none, with no model call; re-runs Lex on the headline; writes new card files under fresh names and points the rows at them.

-----

## The base prompt (brand visual canon v1.3)

This is the content of the active `brand_visual` row: the v1.0 seed (`20261108000000_add_brand_visual.sql`), updated in place to v1.1 by `20261108100000_brand_visual_v1_1.sql` to v1.2 by `20261109100000_brand_visual_v1_2.sql`, and to v1.3 by `20261109300000_brand_visual_v1_3.sql`. It is derived from the BTS design skill (`.claude/skills/bts-design/README.md` → Visual foundations, Imagery vibe), which is the visual canon. The legacy `DESIGN_BRIEF.md` is not used.

**Light only (decided 2026-11-07).** The earlier charcoal-ground, gold-gradient social graphic style is retired for generated images. There is no dark variant and no second canon profile.

**Linocut (decided 2026-11-09, v1.2).** Black ink and one flat gold, printed on bright paper. One big, familiar subject with one twist. It replaces the v1.0 sketch and the v1.1 unfinished sketch.

**A flat print, not a photograph of one (decided 2026-11-09, v1.3).** The style now says the image is "a flat, straight-on scan of the printed sheet that fills the whole frame", and the prohibited block names the photographed-print look. v1.2's "the slightly uneven ink texture of a hand-pulled print" was read as "show me a print": a render came back as a linocut photographed on a wooden table. The wording is the first defence; the corner check (5b.6) is the second.

### Style block

```
A bold two-colour linocut print, shown as a flat, straight-on scan of the printed
sheet that fills the whole frame: black ink and one flat gold on bright off-white
paper. Strong, simple shapes cut with confidence: solid black masses, crisp white
gouge lines carved through them, visible carving marks, and the slightly uneven
ink texture of hand printing. Gold is a second printed colour laid down in large
flat shapes, not a thin accent. One iconic subject, big and instantly
recognisable, with a silhouette that still reads at thumbnail size. Graphic,
confident and striking, like a classic travel poster or a woodcut book cover.
```

### Palette block

```
Use only these colours:
- Paper #FAFAF8: Bright off-white, unprinted areas clean and even. Not cream, not aged, not yellowed.
- Ink #1A1915: Solid black printed masses and carved line work.
- Gold #C9A84C: A flat second printed colour in large shapes. It may cover up to a third of the image.
No other colour. No gradients or soft shading: tone comes only from carved lines. No glow, no metallic sheen, no drop shadows.
```

### Composition block

```
One subject, and make it big: it fills 60 to 80 percent of the frame height.
Simple and bold enough to recognise in half a second on a phone. Place it
according to the layout below, never small and never lost in empty space. Black
and gold together cover roughly a third to two thirds of the image. Print
full-bleed on the paper: no borders, frames, margins, mounts or black bars. Keep
the bottom-right corner (roughly the lowest and rightmost 15 percent of the
frame) as unprinted paper.
```

### Prohibited block (sent to the model as part of the prompt)

v1.2 appended three lines and v1.3 one more (the last two lines below), so the v1.0 and v1.1 lines stay:

```
Never include: text, letters, numbers, labels, logos, watermarks or signatures.
Coins of any kind, currency symbols, gold bars, piles of money, rockets, moons,
bulls or bears, price charts, candlesticks, arrows pointing up or down, trading
screens. People's faces, hands holding phones, office stock-photo scenes. Neon,
dark backgrounds, colour beyond the palette, 3D renders, photorealism, digital
vector polish, cartoon, comic, caricature or childlike doodle styles, mascots,
paper texture or film grain.
Pencil sketch, fine hatching, construction or guide lines, unfinished drawing.
Photographs, 3D, gradients, airbrushing. Any colour other than black and gold.
Borders, frames, letterboxing or bars.
A photograph of a print: no table, desk or background surface, no visible paper
edges or corners, no perspective or tilt, no shadows or lighting on the paper.
```

### Subject block (filled from one concept)

```
Subject: {{concept.subject}}
The symbol: {{concept.symbol}}
The twist: {{concept.twist}}
Layout: {{layout.label}}: {{layout.description}}
Format: {{format.aspect_ratio}} landscape.
```

The concept's **tension** is not sent: it is the reasoning, and the symbol, twist and subject are how it reaches the picture. It is stored with the image and shown to the founder.

**Assembly order** is style, palette, composition, subject, prohibited. The prohibited block goes last on purpose: it is the part most often lost when a model weights the subject heavily.

### Symbol and twist

The brief works out, per concept: the **tension**, a **symbol** everyone already knows (instant recognition matters more than originality), one **twist** that changes the symbol in a way you can see and ties it to the tension, and the **subject**: one sentence describing the symbol with its twist, as it will be printed. The brief prompt carries worked examples:

- Weak, a symbol with no twist: "Twenty years" became an hourglass. True, but it says nothing.
- Weak, no symbol: a half-drawn bridge pier for a regulator's consultation paper. It needs explaining.
- Strong: "clarity's coming" became a lighthouse throwing one solid gold beam through fog.

An earlier strong example, a rubber stamp "poised just above a blank sheet, about to land", was removed on 2026-11-09: in the "playbook" run all six concepts copied its shape (a drafting tool caught in a pause), and a pause cannot be seen in a still image.

Before the symbol, the brief names the **hook**: the post's single most specific, concrete phrase, the thing a reader would quote back ("capital buffers", not "regulation"; "Twenty years", not "US debt"). It tells the brief what the post is about, not a word puzzle: each concept shows what the hook **means** (the situation, feeling or consequence), preferring the literal and concrete. A pun is welcome only on the whole idea of the phrase and obvious at a glance; one word split off from a phrase ("sheet" from "balance sheet") is a riddle, not a picture. If the twist involves weight, balance, light, motion or water, it must read correctly: a weighted pan sits lower. The examples gained the post that prompted this:

- Weak, the topic and not the hook: "capital buffers" became a balance scale. It says "regulation", and this one had the weighted pan sitting higher.
- Weak, the topic and not the hook: "capital buffers" became a closed farm gate.
- Weak, generic writing and a pause nobody can see: "the playbook" became a fountain pen lifted mid-stroke.
- Weak, a pun on one word of the phrase: "balance sheets" became a warped baking tray. It reads as a bent tray, and the news (confidence falling, orders drying up) is missing.
- Strong, literal: "writing the playbook" became a coach's whiteboard on a sideline, half covered in plays, the other half blank.
- Strong, literal: "the logistics of staying safe" became a giant key strapped to a furniture hand truck.
- Strong, literal: "clarity's coming" became a lighthouse throwing one solid gold beam through fog.
- Strong, a pun on the whole idea: "capital buffers" became a heavy railway buffer stop. "Buffer" is the idea of the phrase, not a fragment of it.

The literal examples lead on purpose (2026-11-11). The football-on-a-tee example ("a pun on 'the game'") was dropped with the pun rule.

Four rules came from the "playbook" run:

- **The twist is a visible physical state, never a moment in time.** "About to", "not yet", "paused", "poised", "mid-stroke" and "waiting" do not read in a still image. Half-finished is fine when the half can be seen (half the pitch lined).
- **Six concepts from at least four domains** (sport, home, nature, transport, building, kitchen, travel …), at most two from any one. That run's six all came from writing and printing tools.
- ~~**At least two concepts pun on the hook's literal words.**~~ Replaced 2026-11-11 by **at least three of the six show the post's situation literally**: the thing, the place or the moment it describes, as one strong everyday object or scene. The pun rule produced riddles (see Decisions).
- **No symbol whose meaning depends on writing:** pens writing, type, documents, signs, newspapers, seals, books shown open. The model draws letters on them whatever the prohibited block says; that run's composing stick and pen both came back lettered. A closed book is fine.

The linter rejects a twist that only restates the symbol, and drops a concept repeating another concept's symbol. The brief is told not to reuse a symbol from the last five runs (see 5b.1).

### Layouts

The brief must choose one active layout per concept. They are data, in `brand_visual.layouts`; founders add, retire or reword them in `/brand` → Visual. v1.2 deactivated v1.1's four (`left_third`, `low_horizon`, `close_detail`, `small_in_space`) rather than deleting them, because older images reference them.

| `key` | Label | Description |
|---|---|---|
| `hero_left` | Hero left | The subject is large and sits left of centre, filling most of the frame height; bold open space to the right. |
| `close_crop` | Close crop | The subject is so close that the frame edges cut it off; it fills the whole frame. |
| `diagonal` | Diagonal | The subject runs on a strong diagonal from lower left to upper right, top to bottom of the frame. |
| `against_gold` | Against gold | A large black silhouette set against one big flat gold shape behind it, such as a disc, a band or a field. |

### Prohibited terms (linter only)

The v1.0 finance clichés and anything implying a price direction (coin, rocket, moon, chart, candlestick, arrow, ₿, $, bull, bear, lambo …) stay: that rule is compliance, not taste. Matched case-insensitively on whole words; symbols such as `$` match as substrings. Founders edit the list in `/brand`.

### Retired: the v1.1 device and stock-symbol ban

v1.1 asked every concept for what is **drawn** in full and what is left **undrawn** as construction lines, and appended 25 stock symbols (hourglass, clock, stopwatch, calendar, compass, chess, chessboard, lightbulb, light bulb, puzzle, jigsaw, scales, balance scale, padlock, key, keyhole, ladder, summit, mountain peak, crossroads, signpost, umbrella, piggy bank, vault door, safe) to `prohibited_terms`. v1.2 removed both. The images were clever but did not pass the half-second test: for the ASIC CP 392 post they were a half-drawn bridge pier, fence posts trailing into guidelines, and pipe stumps under scaffolding lines. v1.1 images keep their stored `drawn`/`undrawn` brief, and the image slot still reads it (`readStoredBrief`).

**Style anchors were cleared in v1.2.** Anchors promoted under v1.0 or v1.1 are pencil sketches and would pull renders back to the old style. Only `style_anchor_paths` was cleared; the objects stay in storage.

### Retired: the v1.0 motif vocabulary

v1.0 asked the brief to pick one of ten motifs (`ledger`, `vault`, `balance`, `architecture`, `timepiece`, `survey`, `network`, `instrument`, `document`, `horizon`). It is no longer a pick. `brand_visual.motifs` is kept, unchanged, because images made under v1.0 reference it: the image slot labels them by motif. The Visual tab hides it rather than show a menu that no longer does anything.

### Text policy

The image model never renders text. The headline card's type (2026-11-20) is that deterministic job: the real fonts, measured and drawn by code into SVG paths beside the art (see [Headline cards](#headline-cards-canon-v14)). A quote card or a figure card would be the same kind of job, and is not built.

### Brand mark

The BTS mark (`bts-logo.svg`, the gold-gradient mark, no wordmark) is composited onto each platform crop after rendering. The composition block keeps that corner empty for it.

| Setting | Value | At 1600×900 (X) | At 1200×627 (LinkedIn) |
|---|---|---|---|
| Position | Bottom-right | | |
| Mark height | 9% of crop height | 81px | 56px |
| Right and bottom margin | 4% of crop height | 36px | 25px |
| Opacity | 100% | | |

Sizing from crop height keeps the mark visually the same on both platforms. The settings live in `brand_visual.brand_mark`, so they can be adjusted without a deploy.

-----

## Data model

### `brand_visual` (new)

Singleton at the application layer, the same as `brand_voice` and `company_profile`. One row has `is_active = true`.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | PK |
| `version` | TEXT | Semver-style, e.g. `1.0`. Bumped on any edit that changes the assembled prompt. |
| `is_active` | BOOLEAN | Default `true` |
| `style_block` | TEXT | See canon above |
| `palette` | JSONB | `[{ role, hex, usage }]`. Rendered into the palette block, and also used by the deferred palette-drift check. |
| `composition_block` | TEXT | |
| `prohibited_block` | TEXT | Sent to the model |
| `prohibited_terms` | TEXT[] | Used by the **brief linter**, not sent to the model, e.g. `{coin,rocket,moon,chart,candlestick,arrow,₿,$,bull,bear,lambo}` |
| `motifs` | JSONB | `[{ key, label, description, use_when, is_active }]`. Retired as a pick in v1.1; kept for v1.0 images. |
| `layouts` | JSONB | `[{ key, label, description, is_active }]`. Added in v1.1; v1.1's four deactivated and four added in v1.2. |
| `style_anchor_paths` | TEXT[] | Storage paths of approved reference images (max 4 sent per call) |
| `default_aspect_ratio` | TEXT | Default `16:9` |
| `brand_mark` | JSONB | `{ enabled: true, position: 'bottom_right', height_pct: 9, margin_pct: 4, opacity: 1 }`. The SVG ships with the agents app (see Key files); this column holds placement only. |
| `notes` | TEXT | Why the canon is the way it is (curator note) |
| `updated_by` | UUID | FK → `team_members` |
| `created_at` / `updated_at` | TIMESTAMPTZ | `update_updated_at` trigger |

RLS: the team-member policy pattern from `20260910000000_rls_hardening.sql`, plus `service_role`.

### `content_images` (extend, additive)

The table already exists (`20260622000000_add_campaigns_schema.sql`) with `source IN ('upload', 'ai_generated')`. These columns are added and are all nullable, so uploads are unaffected.

| Column | Type | Notes |
|---|---|---|
| `generation_group_id` | UUID | Shared by every row from one render (LinkedIn crop + X crop), so selecting, removing and promoting act on the group |
| `image_brief` | JSONB | The concept the image was rendered from, tension included (v1.1+): `{ tension, symbol, twist, subject, layout, alt_text }` from v1.2, plus `{ hook, review }` once the reviewer ran (`review` is null when its ranking fell back, and both are absent on a founder's Edit brief render); `{ ..., drawn, undrawn }` in v1.1. v1.0 rows hold `{ motif_key, subject, metaphor, ... }`; `readStoredBrief` reads all three |
| `candidate_set_id` | UUID | Shared by every group from one run or one regenerate (v1.1) |
| `candidate_index` | SMALLINT | Concept order from the brief, 0–2; an Edit brief render takes the next index |
| `is_selected` | BOOLEAN | NOT NULL, default `true`, which backfills pre-v1.1 rows. Exactly one group per set is selected; everything that consumes an image reads `is_selected = true` only |
| `assembled_prompt` | TEXT | The exact prompt sent. This is the audit trail. |
| `brand_visual_version` | TEXT | Canon version used |
| `model_id` | TEXT | e.g. `google/gemini-2.5-flash-image` |
| `generation_ref` | TEXT | OpenRouter generation id, where returned |
| `cost_usd` | NUMERIC(8,4) | From the response `usage.cost` |
| `is_style_anchor` | BOOLEAN | Default `false`. Set when promoted. Mirrors `brand_visual.style_anchor_paths`. |
| `review_outcome` | TEXT | `kept`, `regenerated`, `removed`, `not_chosen`, NULL while pending. `not_chosen` marks candidates a founder passed over when picking another. Feeds a later distil step (deferred). |
| `alt_text_verdict` | JSONB | Lex's verdict on the alt text: `{ classification, needs_disclaimer, rationale, checked_at }`. Advisory only. |
| `card_type` | TEXT | `headline` or `image_only` (2026-11-20). NULL on older rows, which are image-only. |
| `headline` | TEXT | The headline printed on the card, with typographic quotes. NULL on an image-only card. |
| `kicker` | TEXT | The subject above it as written, in sentence case (`Bitcoin security`); printed in capitals. NULL for none. Rows before 2026-11-21 hold category labels (`MACRO` …). |
| `headline_verdict` | JSONB | Lex's advisory verdict on the headline, the same shape as `alt_text_verdict`. NULL without a headline. |
| `master_path` | TEXT | The unmarked art the cards were composed from (`master-1x1.png` or `master-16x9.png`). NULL on older rows: their master is `master-16x9.png` beside the cards. |

`created_by` stays NULL for agent-generated rows.

### `routines.action_config` (extend `SocialPostFromNewsConfig`)

```jsonc
{
  "founder_team_member_id": "<uuid>",
  "platforms": ["linkedin", "twitter_x"],
  "lookback_hours": 24,
  "generate_image": true          // new; absent is treated as true. Set false to opt a routine out.
}
```

### `SocialPostFromNewsResult` (extend)

```ts
image?: {
  status: 'generated' | 'skipped' | 'failed' | 'disabled';
  generation_group_id?: string;   // the selected candidate's group
  candidate_set_id?: string;
  candidates?: number;            // how many rendered
  layout?: string;                // the selected candidate's layout
  motif_key?: string;             // v1.0 results only
  reason?: string;                // skip reason or error summary
  cost_usd?: number;              // across every candidate
}
```

### Storage

The existing `platform-files` private bucket, under `social-images/{yyyy-mm-dd}/{generation_group_id}/`:

- `master-16x9.png`: the render, paper-corrected, **without the mark**. Kept for promoting to a style anchor, so anchors carry the corrected paper too.
- `x-1600x900.png`: X crop, with the mark
- `linkedin-1200x627.png`: LinkedIn crop, with the mark
- `anchors/`: copies of promoted style anchors, taken from the unmarked master, so deleting a post never removes an anchor

`content_images.storage_path` points at the marked platform crop.

Agents write with the service-role client. The web app reads through signed URLs, the same as `files.ts`.

-----

## Pipeline placement

The new step sits between the current step 5 (draft → Lex → persist, per platform) and step 6 (email). It runs once per run, not once per platform.

```
4  editor picks story + form
5  per platform: Charlie → AI-tell gate → Lex → persist content_items
5b IMAGE (new, best-effort, once per run)
   5b.1  load active brand_visual + recent symbols and layouts
   5b.2  image brief          (LLM, structured)      scope social_post.image_brief   the hook + six concepts
   5b.3  lint per concept     (pure)                 drop flagged; re-brief once if none clean, then skip
   5b.3b review + rank        (LLM, structured)      scope social_post.image_critic  editor scores; rankConcepts keeps the top three
         and chooses a lint-clean headline (chooseHeadline)
         if fewer than three pass: one re-brief with the reviewer's notes → lint → review → rank both rounds
         gaps filled with the best soft rejects (never a physics or needs-text fault)
   5b.3c card type            (pure + fonts)         planCard(): headline card (1:1 art) if a clean headline fits, else image-only (16:9)
   per shortlisted concept, in parallel (Promise.allSettled), each its own generation group, best first:
   5b.4  assemble prompt      (pure)                 buildImagePrompt()
   5b.5  render               (OpenRouter Image API) scope social_post.image_render
   5b.6  strip bars, paper correction, corner check, legibility gate, compose cards + mark + upload (sharp → Storage)
         headline card: art flush right, headline and kicker set by code; image-only: crop
   5b.7  Lex on alt text and headline (LLM, structured) scope social_post.compliance_check
   5b.8  persist content_images rows (unselected) + agent_activity
   then: select the lowest successful candidate (the reviewer's top pick, when it rendered)
6  email founder (each post preview now shows its image when 5b succeeded)
```

### 5b.1 Load canon and image history

- `brand_visual where is_active = true limit 1`. If no row exists, image status is `disabled` and the step ends.
- Recent `content_images` rows for this founder's accounts where `source = 'ai_generated'`, reduced to the **selected** image of each of the last 5 runs (deduped by candidate set, falling back to generation group for pre-v1.1 rows): their symbols and layouts (`recentImageHistory`). A pre-v1.2 image has no symbol, so its subject stands in. Reads every stored brief shape.

### 5b.2 Image brief

The input is the story (title, summary, key points) when known, the chosen `form`, the **persisted LinkedIn copy** (or X if LinkedIn is absent), the active layouts, the canon's prohibited terms, and the recent symbols and layouts. The prompt opens with the half-second test. The brief first names the run's **hook** (see "Symbol and twist" above), then works out, in order, for each concept: the **tension** (the surprising, uneasy or unresolved idea, not the topic), a familiar **symbol**, one visible **twist**, the **subject** (the symbol with its twist, as printed), a **layout**, and **alt text**. It then checks each concept against the half-second test, using the worked examples in "Symbol and twist" above. It asks for exactly six concepts with six different symbols using at least two layouts, in both rounds: breadth over polish, because a reviewer shortlists them. It is told not to use a recent symbol again, and not to use a layout the last two runs both used.

Output schema (`socialPost/imageBrief.ts`; the shared `ImageBrief` interface matches it, guarded at compile time):

```ts
const conceptSchema = z.object({
  tension: z.string().max(200),
  symbol: z.string().max(200),    // an object, place or tool everyone knows
  twist: z.string().max(200),     // one visible change that ties it to the hook and tension
  subject: z.string().max(200),   // the symbol with its twist, as printed
  layout: z.string(),             // validated against active layouts by the linter
  alt_text: z.string().max(300),
});
// What the model is asked to return: the same fields and types, no limits at all.
export const imageBriefOutputSchema = z.object({
  skip: z.boolean(),
  skip_reason: z.string().nullable(),
  hook: z.string(),               // the post's most specific, concrete phrase
  concepts: z.array(lenientConceptSchema),   // conceptSchema without .max()
});
// The contract: field limits, at most six, and a non-skip brief proposes exactly six.
export const imageBriefSchema = z.object({ /* skip_reason ≤200, hook ≤120, concepts ≤6 of conceptSchema */ })
  .superRefine(/* concepts.length >= 6 unless skip */);
```

**Why two schemas.** Any schema failure in structured output costs the whole brief. Enforcing six, or a 200-character twist, on the model's schema would turn one long field or a four-concept brief into no image at all. So the model gets `imageBriefOutputSchema`, with no limits, and the limits are enforced in code by `normaliseBrief` (pure): each string is cut at a word boundary to its limit, concepts past six are discarded, and a concept with a missing or mistyped field is dropped on its own rather than failing the brief. Only a response with no boolean `skip` fails. A short brief is linted and reviewed as it is, logged once (`brief returned fewer concepts than asked`) without a re-ask. `imageBriefSchema` records the contract; the shared `MIN_BRIEF_CONCEPTS` and `MAX_BRIEF_CONCEPTS` are both 6. The prompt asks for tension, symbol, twist and subject in 25 words or fewer and alt_text in 40, "exactly six, no more".

The hook is never sent to the image model, so it is exempt from the no-digits lint: "140 applicants" is a fine hook.

**A failure is not a skip.** Structured output uses `errorStrategy: 'warn'`: a validation failure leaves `object` undefined and the model's JSON in `text`, which `generateBrief` parses and normalises itself. `generateBrief` returns `{ ok: true, brief }` or `{ ok: false, kind, detail }`, where `kind` is `schema` (the output did not parse into a brief; `detail` is the zod paths and messages, never the model's text), `truncated` (`finishReason` was `length`: the output hit the token limit mid-JSON) or `exception` (the call failed). There is no fallback brief: only the model's own `skip: true` means "no honest visual". A failure is retried with the same prompt, up to **three** attempts in all (`MAX_BRIEF_ATTEMPTS`; text, a fraction of a cent), each failure logged once as `image brief failed` with `{ kind, detail, attempt }`. If every attempt fails, the step is `skipped` with `reason: 'brief_failed'`, and `social_image_skipped` carries `brief_attempts: [{ kind, detail, duration_ms, finish_reason, output_tokens }]` for each, so the next failure is diagnosable from the database. When the text did not parse, `detail` gives its shape only (length, how it opens, whether it closes a brace, or that it was empty beside reasoning), never its words. `parseModelJson` reads past a `<think>` block and prose around the object, starting a fresh scan at each `{`. The brief call runs with `toolChoice: 'none'`, so Charlie's research and logging tools can't take the place of the answer. An unreadable answer's first 4,000 characters are logged as `image brief unreadable` (Railway only). The same retry applies to the lint re-brief and to round two's brief.

The brief runs under Charlie's agent default of 16,384 output tokens (`agents/contentCreator/index.ts`); `model_configs` overrides the model only, not token limits, and no per-step override is needed at that size.

### 5b.3 Linter (pure: `lintImageConcept`, `lintImageBrief`, in `@platform/shared`)

Per concept:

- `layout` must be an active layout.
- `tension`, `symbol`, `twist`, `subject` and `alt_text` are required.
- The twist must not just restate the symbol (compared after normalising case and punctuation).
- No term from `prohibited_terms` may appear in `subject`, `symbol` or `twist` (case-insensitive, whole words; symbols such as `$` match as substrings).
- No digits in `subject`, `symbol` or `twist`. Numbers invite rendered text.
- The twist must not lean on a moment in time: `TEMPORAL_TWIST_TERMS` (`about to`, `not yet`, `yet to`, `hasn't`, `has not`, `paused`, `poised`, `mid-stroke`, `mid-air`, `waiting`, `ready to`, `before it`), whole words, case-insensitive.
- `symbol` and `subject` must not name a text-bearing object: `TEXT_BEARING_SYMBOLS` (`typeset`, `type block`, `movable type`, `moveable type`, `composing stick`, `galley`, `handwriting`, `signature`, `newspaper`, `headline`, `signpost`, `placard`, `typewriter`, `open book`). Both lists are exported constants in code, not canon `prohibited_terms`: they are structural rules, not brand choices.

A flagged concept is dropped, not the brief; so is one repeating an earlier concept's symbol. If none survive: one re-brief carrying every flag (`imageBriefRewriteInstruction`, the same shape as `aiTellRewriteInstruction`), then status `skipped` with a reason. It never loops.

### 5b.3b Review and rank (`buildImageCriticPrompt`, `rankConcepts`, pure, in `imageBrief.ts`)

The internal `editor` agent scores every lint-clean concept, text only, under the `social_post.image_critic` scope. It sees the post, the hook and the concepts numbered from 1, is told to be strict, and is calibrated on the capital-buffers post (the scale, the gate and the buffer stop). For each concept it returns `recognisable`, `twist_visible` and `on_hook` (1–5), `physics_ok`, `needs_text` (does the picture need visible letters, numbers or writing to read?) and a one-line `note`. A plain symbol with no twist scores 1 on `twist_visible`; `on_hook` asks whether the picture shows what the post is about (its situation, feeling or consequence) so that someone who has just read it gets the link instantly: a picture of the general topic scores 1, and a pun on one word split off from a phrase scores 2 or less, however clever (2026-11-11; calibrated on the baking tray and the coach's whiteboard). A twist that is a moment in time scores 2 or less on `twist_visible`.

`rankConcepts(concepts, critique, max = 3)` is deterministic:

- Reject a concept with `physics_ok` false, `needs_text` true, or any score of 2 or less. Physics and text are **hard faults**: such a concept is rendered only when every reviewed concept has one.
- Order the survivors by total (`recognisable + twist_visible + on_hook`); the brief's order breaks ties. Concepts the reviewer did not score rank after every scored one and are never rejected.
- Take the top three. If fewer than three survive, fill the remaining slots with the highest-total **soft** rejects (low scores only, never a hard fault while anything else is left), marked `filled_from_rejected`.
- Their order becomes `candidate_index`, so candidate 0, the default selection, is the reviewer's top pick.
- If the critique is missing or malformed, names an index outside the list or scores one twice, the shortlist is the top three in brief order (`fallback: true`, logged). Only then is the reviewer ignored.

**One reviewer-driven re-brief** (`briefConcepts` in `image.ts`). If the critique was usable and fewer than three concepts survive, the brief runs once more carrying `reviewerRewriteInstruction`: each rejected symbol with the reviewer's note and what it fell down on (a hard fault, else its lowest score), every symbol already tried (none may be reused), and a push to different domains. The new concepts are linted, any repeating a round-one symbol is dropped, the editor reviews them, and `rankConcepts` ranks both rounds together. It runs at most once, never loops, and never blocks an image: if the second brief skips, lints to nothing, or its review is unusable, round one stands (with its fills). There are no re-renders.

**What round two did is recorded on every run** as `round_two` in `proposed_actions`, so `review_rounds: 1` can be explained:

| `status` | When | Also recorded |
|---|---|---|
| `not_needed` | Three or more passed round one, or round one's review was unusable (no notes to re-brief from) | `reason`: how many passed, or the round-one critique problem |
| `ran` | The second review was usable and both rounds were ranked together | `concepts_returned`, `fresh_clean` |
| `brief_skipped` | The second brief chose to skip | `reason`: its skip reason |
| `brief_failed` | The second brief failed twice (schema, truncated or exception) | `reason`: the last failure's kind and detail; `brief_attempts` for both |
| `no_fresh_concepts` | Nothing lint-clean and new came back | `reason`: how many repeated a round-one symbol, and the lint flags |
| `critique_unusable` | The second review could not be ranked on | `reason` from `critiqueProblem`: no critique, malformed, no scores, `indices outside 1–n: …` (the reviewer carried on round one's numbering) or `scored twice: …` |

When round two's review is unusable, its concepts are still appended to `review` with `round: 2`, `outcome: 'not_shortlisted'` and whatever in-range scores came back; they are never ranked. Selection is unchanged: this is visibility only.

If every reviewed concept has a hard fault, the run still renders: the highest-total of them fill the slots (`filled_from_rejected`). A run always gets an image; the founder can regenerate.

### 5b.4 Prompt assembly (pure: `buildImagePrompt`)

```ts
buildImagePrompt(canon: BrandVisual, concept: ImageConcept, format: { aspectRatio: string }): string
```

Lives in `@platform/shared` so the web previews use it too. Concatenates the blocks in the order above and fills the subject block. It has no IO and no randomness, so it can be snapshot-tested. Changing the canon changes the snapshot, which forces a version bump in review.

### 5b.5 Render

`POST https://openrouter.ai/api/v1/images` through a thin client in `apps/agents/src/lib/openrouterImage.ts`. The request builder is pure and the fetch is separate. The request body carries:

- `model` from the `social_post.image_render` scope
- `prompt` (the assembled prompt)
- `aspect_ratio: '16:9'`, `n: 1`
- reference images: up to 4 signed URLs from `style_anchor_paths`, **only when** the chosen endpoint supports reference input (check `GET /api/v1/images/models/{id}/endpoints`, cached daily)

**Verify at build time:** read the current OpenRouter Image API reference for exact field names (reference images, `image_config`, seed) before writing the client. The API is new and field names may have moved. This is the same standing rule as reading installed Mastra docs before writing framework code.

Timeout: 120 s. Generations of about 90 s have been observed for high-quality 16:9 renders. No retry on timeout: status is `failed` and the run continues. OpenRouter bills image generation all-or-nothing, so a failed call costs nothing.

### 5b.6 Strip bars, paper correction, legibility, crop, mark and upload (`imageCompose.ts`)

Order matters: **strip bars, correct the paper, check legibility, then crop, then mark**, so every crop shares the corrected paper and the mark sits in the same place on every crop.

1. Decode `b64_json` and keep it as the unmarked master.
1. **Strip bars** (`stripBars`, with the decision in the pure `detectBars(rows, cols)`). Models sometimes letterbox a render despite the prompt. Each edge row and column is reduced to its mean luma and standard deviation; a run of near-uniform dark lines from an edge (mean ≤ 0.12, std ≤ 0.04) is a bar and is cropped off. This must run before paper correction: with a bar in place, the bottom-right sample lands on the bar and the correction is skipped, which is how a cream render with letterbox bars got through. If the bars on either axis would take more than 20% of the frame, the candidate is rejected instead (the picture is mostly bar). The record `{ top, bottom, left, right }` goes into `proposed_actions`.
1. **Paper correction** (`correctPaper`, with the maths in the pure `paperGains(sampleRgb, targetHex)`). Sample the bottom-right 12% × 12% of the master (the canon keeps it empty; the mark is not on yet) and take the per-channel median. If the sample's luma is below 0.80, the corner holds drawing: skip, and record why. Otherwise gains = palette paper hex (fallback `#FAFAF8`) / sample, per channel, clamped to [0.90, 1.15], applied with `sharp().linear(gains, [0,0,0])`. The record `{ sample, gains, applied, reason }` goes into the `social_image_generated` activity's `proposed_actions`. The corrected master is the one stored.
1. **Corner check** (`corners`, with the decision in the pure `cornerCheck(samples, palette)`). After the paper correction, each corner is sampled as a square 5% of the shorter side and reduced to its per-channel median. A corner passes when it is within RGB distance `CORNER_MAX_DISTANCE` (45) of any palette colour: paper, ink or gold, from the canon's palette, falling back to `#FAFAF8`, `#1A1915`, `#C9A84C`. Ink and gold count because `close_crop` subjects run off the edge. Any failing corner rejects the candidate (`corner off-palette — likely a photographed print`), which is not persisted; the four samples and distances go into the run's `social_image_rejected` entry, and a kept render records its four distances as `corners`. Calibration: slightly cream paper (`[238, 237, 233]`) is about 23 away and passes; the wooden table (`[150, 110, 70]`) is about 77 from gold and a grey shadow (`[185, 182, 175]`) about 101, and both fail.
1. **Legibility gate** (`legibility`, with the maths in the pure `inkCoverage(histogram)`). The master is downsized to 300px wide (phone-thumbnail scale) in greyscale; ink coverage is the share of pixels with luma below 0.75 (black and gold both count). Coverage outside **0.20–0.75** rejects the candidate: below, the image is mostly empty paper and vanishes in a feed; above, it is a dark mass with no shape. The coverage goes into `proposed_actions`. There is no automatic re-render: a rejected candidate is dropped like a failed render, and the founder can regenerate.
2. Crop for each platform from `platform_specs.image_specs`, using a `sharp` centre crop and resize:
   - X: 16:9 → 1600×900, a resize only.
   - LinkedIn: 1.91:1 → 1200×627. A 16:9 frame loses about 3.5% at the top and bottom, which sits inside the composition block's 80% safe area.
3. Rasterise `bts-logo.svg` at the computed height and composite it bottom-right with the `brand_mark` margins (`sharp().composite([{ input, top, left }])`). The placement maths is a pure function (`markPlacement(width, height, brandMark)`) so it can be unit-tested without images.
4. Upload all three objects. Insert rows only after all three succeed.

Each candidate does this independently; a failed candidate leaves nothing behind and does not affect the others.

`sharp` is new to `apps/agents`; add it as a dependency. `sharp` rasterises SVG through librsvg, so the gradient renders correctly. Confirm this in the bake-off contact sheet.

### 5b.7 Lex on alt text

A small, separate Lex call classifies the alt text alone (`buildAltTextLexPrompt`, pure). It reuses the `social_post.compliance_check` scope and `lexVerdictSchema`, with no disclaimer keys offered: alt text never carries a disclaimer, so the question is only whether it editorialises. Like the copy check, it is **advisory and never blocks**. Its fail-safe fallback is `general_advice` with a rationale saying the check was unavailable.

The verdict is stored in `content_images.alt_text_verdict`. Anything other than `educational` shows as a compliance chip on the image slot, so the founder rewrites the alt text before posting.

The pipeline order does not change. Copy goes through Lex before persist exactly as it does today, and the alt-text check runs inside step 5b.

### 5b.8 Persist

- Per candidate: one `content_images` row per persisted `content_item`, all with the same `generation_group_id`, the run's `candidate_set_id`, its `candidate_index`, and `is_selected = false`. `platform_crop` is `linkedin_1200x627` or `x_1600x900`.
- Once every candidate has settled, the lowest successful `candidate_index` is selected (`planCandidateSelection` in `@platform/shared`, the same rule the web's "Use this image" applies). If every candidate failed, the outcome is `failed` and the run still succeeds. `sort_order` is 0 and `thread_segment_id` is NULL. On X threads the image attaches to the post, which in practice means the first segment.
- `agent_activity`: `agent_name = 'charlie'` (already in the CHECK), `action = 'social_image_generated'`, `status = 'pending'`, `trigger_type = 'scheduled'`, `entity_type = 'content_item'`, and `proposed_actions` carrying the candidate set and index, `layout`, `subject`, `tension`, `model_id`, `cost_usd` and the paper correction. One row per candidate. When the reviewer ran, each row also carries `hook`, `review_fallback` (the critique was unusable), `review_rounds` (1, or 2 after a reviewer-driven re-brief), `round_two` (what the second round did; see 5b.3b) and `review`: **every** concept the reviewer saw in either round, with its round, scores, `needs_text`, total, rank, outcome (`shortlisted`, `dropped` with the reason, or `not_shortlisted`) and `filled_from_rejected`, so the audit trail shows why an idea did or did not make it. A skip logs `action = 'social_image_skipped'` with the reason, so the quiet path is visible in the audit trail.
- A second row for the alt-text check: `agent_name = 'lex'`, `action = 'compliance_checked'`, `proposed_actions: [{ type: 'image_alt_text', classification }]`.

### Compliance

Lex reviews copy, not pixels. The image's compliance surface is the **brief** and the **alt text**, which are text:

- The deterministic linter enforces the prohibited terms and stock symbols, the main way an image could imply returns.
- Lex classifies the alt text separately (5b.7). It is advisory, the same as the copy check.
- When a founder edits the alt text or the brief on `/content/[id]`, the alt-text check runs again. A clear verdict does not survive an edit, which matches the existing rule for copy.

-----

## Model configuration

Two new scopes in `packages/shared/src/modelScopes.ts`:

| Key | Type | Label | Fallback |
|---|---|---|---|
| `social_post.image_brief` | `workflow_step` | Image brief | `charlie` |
| `social_post.image_critic` | `workflow_step` | Image idea review | `editor` |
| `social_post.image_render` | `image_step` (new type) | Image render | none: env `OPENROUTER_IMAGE_MODEL`, else the bake-off default |

`image_step` is new because the existing resolver returns a `LanguageModelV4`. An image scope only needs a model id string. `/settings/models` shows `image_step` scopes with a picker filled from `GET /api/v1/images/models`, so only image-capable models can be chosen.

There is no Anthropic fallback for renders. The OpenRouter key-limit failover in `config/model.ts` applies to language models only. If OpenRouter is unavailable, the image step fails and the run carries on.

-----

## UI

### `/content/[id]`: image slot

Below the copy editor, for any item with `content_images`:

- Preview at the item's platform crop, mark included, with a 12px radius and a 1px border. No other decoration.
- **Alt text**: editable field. Saving sets `review_outcome = 'kept'`.
- The selected image's **tension** shows beneath it, and under that the reviewer's one-line **note** when there is one.
- **Other options**: the run's other candidates in their own row beneath, each with its tension (and the reviewer's note, when present) as a caption and a **Use this image** action. Choosing one selects its group on every draft that shares it and marks the others `not_chosen`.
- **Regenerate** runs a fresh brief and renders a fresh set of three, then marks the old set `regenerated`. It is labelled "Regenerate image" in sentence case. Without a recorded story, the brief works from the post alone.
- **Edit brief** opens a slide-over with one concept's fields (tension, symbol, twist, subject, layout, alt text), then "Render with this brief". The new image joins the run's set and is selected. The assembled prompt shows read-only beneath it in JetBrains Mono, so a founder can see exactly what was sent.
- **Remove image** sets `review_outcome = 'removed'` and deletes the rows and objects.
- **Use as style anchor** copies the **unmarked master** to `anchors/` and appends to `brand_visual.style_anchor_paths` (max 8 stored, 4 sent). It asks "Use this image to guide future images?" as a conversational confirm, per the design skill.
- Caption-style metadata line: `layout · model · canon v1.2 · $0.04` (v1.0 images show their motif instead of a layout).
- **Card** (2026-11-20): **Headline** and **Kicker** (may be empty) fields and a **Show headline** toggle (off means an image-only card). **Save card** runs `lintHeadline` and, on a non-empty kicker, `lintKicker` in the browser and shows the flags inline (the server action runs both again), then queues a `recompose` request: the agents server rebuilds the cards from the stored art with no model call and re-runs Lex on the headline, which shows as a chip when it is not `educational`. Turning the headline on for an image-only (16:9) run shows "Needs a new image to add a headline" with **Regenerate image**.

Regenerate and edit-brief call the agents server, following the existing web → agents on-demand pattern. They log `agent_activity` with `trigger_type = 'manual'`.

Mobile: actions and candidates sit in their own rows (nothing hover-revealed), with tap targets of 44px or more, per the design skill's Mobile section. Checked at 375px and 320px.

### `/content/[id]/copy`: copy-out

Add **Download image**, which serves the platform's marked crop, with the alt text shown beside it and a copy button. A headline card also shows its headline with a **Copy headline** button.

### `/brand`: new Visual tab

Next to Voice. Sections: Style, Palette (swatches with hex in mono), Composition, Prohibited (block + terms), Layouts (key, label, description, active; the retired motifs are hidden), Brand mark (enabled, size and margin, with a live preview on a sample crop), Headline cards (make headline cards, show a kicker, largest and smallest headline size, most lines, and the paragraph sent with square art; no live preview), Style anchors (grid, with remove). Saving bumps `version` and asks "Save as v1.3?" (the next version). **Preview prompt** renders `buildImagePrompt` against a sample brief so edits can be checked without spending a render.

**Reviewer agreement** (`ReviewerAgreement`, first panel of the tab, read-only). It reads the last 20 decided runs from `v_image_pick_agreement` and shows:

- "Your pick matched the reviewer's top pick in X of N runs." N counts only runs where both the pick and the run had a reviewer verdict (`agreed` not null).
- **When you chose differently**: the average Recognisable, Twist visible and On hook scores of your picks next to the reviewer's top picks, over the overrides only, in JetBrains Mono. "Your picks score higher on recognisable and lower on on-hook" would mean the reviewer weights the hook too heavily.
- The last five overrides: date, your symbol, the reviewer's symbol.
- Under five decided runs: "Not enough picks yet. This fills in as you choose images in Review."

It changes nothing. A run counts as decided when one group is selected and marked `kept`: "Use this image", or keeping the selected image by editing its alt text. A run left on its default selection is not a pick. Checked at 375px and 320px.

### Draft email

The email already shows each draft as a post-style card inside a 600px column (`socialDraftEmail.ts`). When 5b succeeded, each card shows **its own platform's crop at full card width**, between the post body and the Review link, where the image sits in a real post. The LinkedIn card shows the 1200×627 crop and the X card shows the 1600×900 crop, so the email previews what will actually be posted.

- Markup: `<img width="100%" style="display:block;width:100%;height:auto;border-radius:8px;">` inside the card cell, with the brief's alt text as `alt`.
- Source: the full-resolution crop, so it is sharp on retina screens. At about 1600px wide this is a few hundred KB per image, which is fine for email.
- Each card shows the **selected** candidate. When others exist, one plain line under the image: "2 more image options to choose from in Review".
- Delivery: a signed URL with a 7-day expiry. If the URL has expired or the mail client blocks remote images, the alt text shows in its place and the Review link still works. See Open question 1.

-----

## Failure modes

| Situation | Behaviour |
|---|---|
| `generate_image` set to `false` | Image status `disabled`; nothing runs |
| No active `brand_visual` row | `disabled`; logged once per run |
| Brief fails (schema, truncated or exception) | Up to three attempts with the same prompt; if all fail, `skipped` with `reason: 'brief_failed'` and every attempt in `brief_attempts`. Never treated as the model's own skip |
| One concept malformed or over its length limit | That concept is dropped, or the field cut at a word boundary; the rest of the brief stands |
| Brief returns `skip: true` | `skipped` with reason; logged as `social_image_skipped` |
| Some concepts fail lint | They are dropped; the clean ones go to review, with no re-brief |
| Reviewer errors or returns a malformed critique | The top three clean concepts render in brief order; `review_fallback` is recorded and `review` is stored as null. No re-brief |
| Fewer than three concepts pass the review | One re-brief with the reviewer's notes; both rounds ranked together; any gap filled with the best soft rejects (`filled_from_rejected`) |
| The re-brief skips, lints to nothing, or its review fails | Round one stands, with its fills; `review_rounds` is 1 |
| Every reviewed concept needs text or gets its physics wrong | Still renders: the highest-total of them fill the slots, marked `filled_from_rejected` |
| No concept passes lint, twice | `skipped` with the flags as the reason |
| One candidate's render errors, times out or is refused | That candidate is dropped; the others are kept and the lowest success is selected |
| Every candidate's render fails | `failed`; nothing billed; drafts and email unaffected |
| Render has letterbox or pillarbox bars | Stripped before paper correction and recorded; if bars would take more than 20% of either axis, the candidate is rejected |
| Paper sample is not empty paper (luma < 0.80) | Correction skipped and recorded; the render is used as returned |
| A corner is off-palette (table, desk or shadow: a photographed print) | Candidate rejected and dropped, with the four corner samples and distances in a `social_image_rejected` activity; the others are kept. No re-render |
| Ink coverage at thumbnail size below 0.20 or above 0.75 | Candidate rejected and dropped, with the coverage recorded in a `social_image_rejected` activity; the others are kept. No automatic re-render. If every candidate is rejected, status is `failed` |
| Reference images unsupported by endpoint | Render prompt-only; noted in `proposed_actions` |
| Crop, mark composite or upload fails | `failed`; no partial `content_images` rows (insert only after all three objects upload). An unmarked image never reaches a founder. |
| Lex alt-text check errors | Fail-safe verdict (`general_advice`, "check unavailable"); image still persists with a chip |
| No lint-clean headline, or the reviewer returns none and none is clean | Image-only card, 16:9 render. Logged (`headline_choice: 'none'`, `card_reason`) |
| Card fonts fail to load | Decided before the render: image-only card from a 16:9 render. Logged. Never blocks the run |
| Headline card composition throws after a square render | Image-only composite of the square art (centred on paper at each platform size, with the mark). Logged |
| Headline doesn't fit at the minimum size in the line limit | The next clean headline is tried; if none fits, image-only |
| Lex headline check fails | Fail-safe verdict, chip shown, card still composed |
| Recompose request fails | Rows unchanged (new files removed), error shown in the image slot |
| Founder turns the headline on for an image-only (16:9) run | "Needs a new image to add a headline", with Regenerate. The 16:9 art cannot sit in the square panel |
| Every image path fails | Run still **succeeds**. Image failure never changes run status. |

-----

## Cost

About 180 renders a month (2 founders × 3 candidates a day × 30), from canon v1.1, unchanged in v1.2. Rejected candidates are billed: the gate runs after the render. For reference, OpenRouter's docs show a high-quality 16:9 render on a top-tier model at about US$0.13, which is about US$23 a month at that price. Cheaper models land well under that. Regenerations add to it. The brief and the idea review are one text call each, a fraction of a cent, against three renders. `cost_usd` per row makes the real figure a simple query, and the existing OpenRouter credits panel on the dashboard already shows spend.

-----

## Build sequence

The usual data layer → workflow → UI pattern, with an evidence step first.

**Step 0: Bake-off (dropped 2026-11-09; see Decisions).** A script, not a feature. Take 10 recent stories from `news_items` that already produced posts. Write briefs by hand (or run the brief prompt once), assemble prompts with canon v1.0, and render each on 3–4 candidate models: Gemini 2.5 Flash Image, `openai/gpt-image-2`, Seedream 4.5, and a Recraft model for its illustration styles. Run each render through the crop-and-mark step so the contact sheet shows what will actually be posted. Founders rank it on four criteria: reads as a confident sketch (not a doodle, not vector), on-palette, no clichés, looks like a set. Models vary most on the sketch criterion, so expect it to decide the result. The winner becomes the `image_render` default. The best 2–4 outputs become the first style anchors. Record results in `docs/features/social-post-image/bakeoff.md`.

**Session 1: Data layer.** `brand_visual` table + seed v1.0, `content_images` additive columns, RLS, regenerated types (which also removes the `as any` cast for `content_images`), `SocialPostFromNewsConfig` / `Result` type extensions, model scopes + the `image_step` type.

**Session 2: Pipeline.** `imageBrief.ts` (schema, prompt, linter, rewrite instruction), `imagePrompt.ts` (`buildImagePrompt`), `lib/openrouterImage.ts`, `imageCompose.ts` (crop, `markPlacement`, composite), upload, the persist step, and wiring into `runSocialPost` after the platform loop. Tests: snapshot of the assembled prompt, linter cases, a skip path, a render-failure path that still returns `success`, history-based motif rotation, the alt-text Lex fallback, and `markPlacement` at both crop sizes.

**Session 3: UI.** Image slot on `/content/[id]`, copy-out download, `/brand` Visual tab with prompt preview, full-width images in the email cards, `/settings/models` image picker.

Images are **on for both founders from launch**. Step 0 was dropped in favour of testing in production: the default render model stays as configured, and style anchors are promoted from real runs. Until then, images rest on the prompt alone.

-----

## Key files (new or changed)

| File | Change |
|---|---|
| `supabase/migrations/2026MMDD000000_add_brand_visual.sql` | New table + seed v1.0 |
| `supabase/migrations/2026MMDD000001_extend_content_images.sql` | Additive columns |
| `apps/agents/src/workflows/socialPost/imageBrief.ts` | Brief schema, prompt, linter (pure) |
| `apps/agents/src/workflows/socialPost/imagePrompt.ts` | `buildImagePrompt` (pure) |
| `apps/agents/src/workflows/socialPost/image.ts` | Step 5b orchestration (IO) |
| `apps/agents/src/lib/openrouterImage.ts` | Image API client: pure request builder + fetch |
| `apps/agents/src/workflows/socialPost/imageCompose.ts` | Per-platform crop, `markPlacement` (pure), logo composite |
| `apps/agents/assets/bts-logo.svg` | Guarded copy of `.claude/skills/bts-design/assets/bts-logo.svg`, the same arrangement as `colors_and_type.css` |
| `apps/agents/package.json` | Add `sharp` |
| `.claude/skills/bts-design/README.md` | Imagery vibe: record that social post images use the linocut canon in `brand_visual` |
| `apps/agents/src/workflows/socialPost/index.ts` | Call step 5b; extend result |
| `apps/agents/src/lib/socialDraftEmail.ts` | Full-width platform crop in each post card |
| `packages/shared/src/modelScopes.ts` | Two scopes, `image_step` type |
| `packages/shared/src/routines.ts` | Config + result types |
| `apps/web/app/(app)/content/[id]/…` | Image slot |
| `apps/web/app/(app)/brand/…` | Visual tab |
| `docs/daily-social-posts.md` | Add step 5b; also bring it up to date with `aiTell`, `history`, `guidelines`, which the README predates |

-----

## Deliberately deferred

- **Palette-drift check.** A deterministic pass using `sharp` to extract dominant colours and measure their distance from `brand_visual.palette`, flagging off-palette renders. It is cheap and objective, but wait until the bake-off shows whether drift happens in practice.
- **Feedback distillation for images.** `review_outcome` collects the signal now. Folding it into standing guidance, as `distill_feedback` does for copy, comes later.
- **Campaign reuse.** `buildImagePrompt`, the brief step and the client are written without routine-specific inputs, so the campaign variant workflow can call them later.
- **Vision QA.** A vision model checking for rendered text or prohibited objects. Human review covers this for now.
- **Re-weighting the reviewer from pick data.** The Reviewer agreement panel collects the evidence; nothing acts on it yet. Revisit once there are about 20 judged runs, if the founder's pick differs from the reviewer's top pick in more than about a third of them **and** the averages lean the same way (for instance, picks consistently higher on recognisable and lower on on_hook). Then adjust the reviewer's prompt or the total's weighting, not the thresholds alone, and say which in a dated decision.

-----

## Decisions

| Date | Decision |
|---|---|
| 2026-11-07 | **Light canon only.** No dark social variant and no second `brand_visual` profile. The earlier charcoal/gold-gradient graphic style is retired for generated images. |
| 2026-11-07 | **Lex checks alt text separately.** Pipeline order stays as it is. A small advisory Lex call classifies the alt text inside step 5b and is re-run on edit. |
| 2026-11-07 | **One image per run, cropped per platform.** One 16:9 render → 1600×900 for X and 1200×627 for LinkedIn. |
| 2026-11-07 | **BTS mark bottom-right.** Composited by code onto every platform crop. Never generated by the model. Style anchors stay unmarked. |
| 2026-11-07 | **Sketch style.** Canon v1.0 describes a confident hand-drawn graphite and ink sketch on warm paper with one gold accent. |
| 2026-11-08 | **Full-width images in the email.** Each post card shows its own platform crop at full card width. No thumbnail. |
| 2026-11-08 | **Images on by default.** `generate_image` absent means on, for both founders from launch. Step 0 must be complete before launch. |
| 2026-11-08 | **Canon v1.1: the motif list is retired.** It mapped topics to stock symbols; the first real post became a centred hourglass on yellowed paper. The brief finds the post's tension instead. `motifs` is kept for v1.0 images. |
| 2026-11-08 | **The drawn/undrawn device.** What is known is drawn in full; what is uncertain is left as construction lines. Mandatory in every concept. |
| 2026-11-08 | **Layout presets.** Four seeded (`left_third`, `low_horizon`, `close_detail`, `small_in_space`), editable in `/brand`. A layout used twice in a row is rested. |
| 2026-11-08 | **Paper correction in code.** The empty corner is sampled and each channel scaled toward the palette paper, clamped, before crop and mark. |
| 2026-11-08 | **Three candidates, founder picks.** Up to three concepts render in parallel; the lowest success is selected; selection is per run, not per platform. Unpicked candidates are kept as `not_chosen`. |
| 2026-11-09 | **Canon v1.2: linocut.** A bold two-colour print (black ink, one flat gold) on bright paper, one big subject filling 60–80% of the frame height, full-bleed. Replaces the v1.1 unfinished pencil sketch, whose images did not read at phone size. |
| 2026-11-09 | **A familiar symbol with one twist.** The brief names a symbol everyone knows and one visible change that ties it to the post, tested against the half-second phone test. The drawn/undrawn device is retired. |
| 2026-11-09 | **Stock-symbol ban lifted.** v1.1's 25 stock-symbol terms are removed from `prohibited_terms`. The v1.0 finance clichés and price-direction terms stay. The brief is told not to reuse a symbol from the last five runs. |
| 2026-11-09 | **Style anchors cleared.** v1.0 and v1.1 anchors are pencil sketches. The array is cleared; the objects stay in storage. |
| 2026-11-09 | **v1.1 layouts deactivated, four added.** `hero_left`, `close_crop`, `diagonal`, `against_gold`. Old layouts are kept inactive because older images reference them. |
| 2026-11-09 | **Bars stripped before paper correction.** Letterbox and pillarbox bars are cropped off; more than 20% of an axis rejects the candidate. |
| 2026-11-09 | **Legibility gate.** Ink coverage at thumbnail size must be 0.20–0.75, or the candidate is rejected. No vision-model QA and no automatic re-render. |
| 2026-11-09 | **The brief anchors on the post's hook; puns welcome.** The capital-buffers post got a balance scale and a closed farm gate: strong prints, both pictures of "regulation". The hook ("capital buffers") is what the post is about; a railway buffer stop says it in half a second. |
| 2026-11-09 | **Six ideas; the editor shortlists three before rendering.** A text-only review scores recognition, twist and hook, and the top three render, best first. Advisory: a failed review falls back to brief order. |
| 2026-11-09 | **Physics must read correctly.** The capital-buffers scale had its weighted pan sitting higher. The brief is told to get weight, balance, light, motion and water right, and the reviewer drops a concept that does not. |
| 2026-11-09 | **Act on the reviewer: one re-brief, then rank by score.** The "playbook" run scored its six ideas 10, 10, 5, 9, 8 and 8 of 15 (composing stick, fountain pen, chalk line, wax seal, galley tray, anvil); none passed, and the fallback rendered the first three in brief order, the 5/15 chalk line among them. Now fewer than three survivors triggers one re-brief carrying the reviewer's notes, and any gap is filled by total, never by brief order. |
| 2026-11-09 | **The "about to land" stamp example is gone; twists must be visible states.** All six "playbook" ideas copied its shape (pen lifted, line not yet snapped, half-set type, seal poised), and none of those pauses can be seen. The linter flags temporal twists; the reviewer scores them 2 or less on `twist_visible`. |
| 2026-11-09 | **Four domains, at most two per domain.** The six "playbook" ideas all came from writing and printing tools. |
| 2026-11-09 | ~~**At least two hook puns.**~~ (Replaced 2026-11-11 by "at least three literal concepts".) "Playbook" and "the game" were in the post; a football on a kicking tee on a freshly marked pitch was there to be had, and none of the six used the words. |
| 2026-11-09 | **No symbols that depend on writing; the reviewer flags `needs_text`.** The composing stick and fountain pen renders both came back with garbled pseudo-letters. Text-bearing symbols are linted in code (`TEXT_BEARING_SYMBOLS`), and a concept the reviewer marks `needs_text` never fills a slot while any other concept can. If every idea has a physics or text fault, the best of them still render: a run always gets an image (Chris, 2026-11-09). |
| 2026-11-11 | **Ideas start literal; puns only on a phrase's whole idea, never one word of it.** On today's NAB business-confidence post (hook "balance sheets"), 8 of 12 concepts across two rounds were single-word puns on "sheet" (bed sheets, a baking sheet, a sheet of ice, corrugated iron, a window pane, a spirit level). The reviewer scored a warped baking tray `on_hook: 5`, and it rendered as a curled slab that reads as a wallet or nothing; the news itself appeared nowhere. Our own prompt caused it ("puns … often the strongest option", "at least two concepts pun"). The brief now asks what the hook **means**, prefers the literal, and wants at least three literal concepts; the reviewer's `on_hook` scores meaning, with a one-word pun at 2 or less; the re-brief starts from the post's literal situation. Prompt text only: no schema, ranking or threshold change, so stored `on_hook` scores stay comparable in name. |
| 2026-11-10 | **One bad field must not kill the whole brief; a failure is not a skip.** The 2026-11-10 morning run (activity row 2026-11-09 19:41:54 UTC) logged `social_image_skipped`, "Brief generation failed.", after an 85-second brief call. Railway had no `image brief generation failed` line, so it was not an exception but structured output's fallback: most likely one field over its `.max()`, or truncation. The fallback brief was a skip, so nothing retried and nothing recorded why. Now the model's schema has no limits, `normaliseBrief` enforces them per concept in code, a failure is retried once, and both attempts are recorded with `finish_reason` and token counts. |
| 2026-11-09 | **A flat print, not a photo of a print (canon v1.3, corner check).** The CP 392 railway signal gantry came back as a linocut photographed on a wooden table (paper edge, wood in the top-left corner, perspective, shadow); an earlier football pitch was photographed at an angle with a grey shadow at its edge. The style now asks for a flat, straight-on scan of the sheet, the prohibited block names the look, and a render whose corner is not paper, ink or gold is rejected. |
| 2026-11-09 | **Round two outcomes recorded.** The 10:50 UTC CP 392 run passed two ideas (whiteboard 15, gantry 12), so round two should have run, yet the row read `review_rounds: 1` and filled slot three with a stream scoring 1 on the hook. Three silent paths could explain it. `round_two` now records which, with counts and the reviewer's index problems; an unusable round two's concepts are logged though never ranked. Selection unchanged. |
| 2026-11-09 | **The brief always asks for six ideas.** One CP 392 round returned four, leaving the reviewer less to choose from. The prompt says "exactly six" in both rounds and the contract schema requires six for a non-skip brief. A short brief is still reviewed, never re-asked or turned into a skip. |
| 2026-11-09 | **Founder picks are compared with the reviewer's, read-only.** `v_image_pick_agreement` and the Reviewer agreement panel. On the CP 392 run Chris picked the football pitch (the reviewer's third) over its top pick, the blueprint tube. If that pattern holds, the reviewer's scoring changes; the evidence comes first. |
| 2026-11-20 | **Headline cards are the default card** (Chris). Square art beside a headline set in Playfair Display by code, a DM Sans kicker above it. The picture sets the mood; three to six words carry the meaning. Allegory needed three steps to read; a feed allows one. |
| 2026-11-20 | **At most one broken object per run** (Chris). A week of concepts were nearly all "familiar object, but broken". Linted in code (`BROKEN_OBJECT_TERMS`), first kept. |
| 2026-11-20 | **Don't repeat a hook** used in the last few runs (Chris). "Measuring stick" ran three days. The last five hooks are in the prompt; a repeat is logged as `hook_repeat`, never blocked. |
| 2026-11-20 | **Kicker from the story's category**, deterministic, never model-written. Four labels in a constant; an unknown category has none. *Superseded 2026-11-21.* |
| 2026-11-21 | **Kicker is a plain-English subject for readers, written by the brief; internal categories are never printed** (Chris). The first production run (activity rows 2026-11-21 00:08 UTC, "$1.3 trillion sitting there for 18 years… The Bitcoin network keeps running.") printed **MACRO** over a Bitcoin network-security post, because the story was bucketed `macro` at ingest. `regulatory`, `corporate`, `macro` and `international` are ingest buckets, not words written for a reader. `kickerFor` and `KICKER_LABELS` are gone; the brief writes the subject, `lintKicker` checks it, and a failing one prints nothing rather than falling back. The same run also fixed two headline lints: `$1.3 trillion. No reversal.` was flagged "Start with a capital letter." (the capital rule now reads the first letter, past figures), and `Almost eighteen years. No forgery.` passed the figure check only because the number was spelled out (number words now count as figures). |
| 2026-12-26 | **Brief runs with no tools; three attempts, a more forgiving parse, and the shape of unreadable output.** The 26 and 27 Dec morning runs (activity rows 2026-12-25 19:45 and 2026-12-26 19:45 UTC) skipped their images as `brief_failed`, Mastra logging `Structured output validation failed: root: Required` each time. On 27 Dec the first attempt finished with `tool-calls` after 10,887 output tokens, and Charlie wrote a `log_activity` row ("Proposed six image concepts…") during it: his agent carries research and logging tools, and he used them instead of answering. The brief call now passes `toolChoice: 'none'`, as Rex's newsletter shortlist does since 24 Dec. Also: a third attempt; `parseModelJson` scans afresh from each `{`, because Mastra tracks string quotes from the start of the text and one stray quote in prose ahead of the JSON hides the object; `detail` records the text's shape; and an unreadable answer's first 4,000 characters go to the Railway log as `image brief unreadable`, never to the activity row. |
| 2026-11-09 | **Bake-off dropped; tested in production.** Chris prefers to test live unless told otherwise for a given change. The default render model is unchanged; real runs are the evidence. Recorded as a standing preference in `CLAUDE.md`. |

-----

## Build notes

Where the build departs from this spec, and why.

| Spec says | Built | Why |
|---|---|---|
| `apps/agents/assets/bts-logo.svg` | `workflows/socialPost/brandMark.ts`, a string constant, with a test that it is byte-identical to the skill's SVG | `mastra build` bundles source and leaves loose asset files behind |
| Check `/images/models/{id}/endpoints` for reference-image support | Send references; on a 400, retry once prompt-only and record `references_dropped` | A failed call is not billed, and the endpoint's response shape could not be verified from the build sandbox |
| Linter requires alt text | Also requires a subject | The subject block cannot be assembled without one |
| Image slot below the copy editor | In the editor's side panel, above Feedback | The copy column is a full-height textarea; a 16:9 preview below it would squash it |
| Remove deletes rows and objects | Deletes the objects; marks the rows `removed` | The prompt, model and cost are the provenance record, and `review_outcome` is the signal the deferred distil step reads |
| Regenerate "replaces the group" | Writes a new group, then marks the old rows `regenerated` | Same reason; the page shows the newest live group |
| Regenerate and edit-brief call the agents server | Through a `content_image_requests` queue and `contentImageRequestListener` | The web app has no HTTP route to the agents server; this is the platform's web → DB → agents pattern |
| `buildImagePrompt` in `apps/agents` | In `@platform/shared` (`brandVisual.ts`), with `lintImageBrief` | The brief slide-over and the Visual tab preview with the same function the render uses |
| v1.1: insert a new canon row and deactivate v1.0 | The migration updates the active row in place and bumps its version, guarded to run once | That is what the `/brand` Visual tab's save action does; each image already records its version and exact prompt |
| v1.1: paper correction threshold is "relative luminance" below 0.80 | Luma over gamma-encoded values (Rec. 709 weights), not linear-light luminance | Moderately yellowed paper, the case being corrected, falls under 0.80 in linear light and would be skipped; ink in the corner still falls well below 0.80 either way |
| v1.1: concepts use "at least two different layouts" | Asked for in the brief prompt; the linter drops repeated subjects but does not reject a brief whose clean concepts share one layout | Rejecting would force a re-brief and could lose good concepts over composition alone |
| v1.1: the Visual tab may keep motifs read-only or hide them | Hidden, and never written by the save action | A retired menu beside the live controls invites edits that do nothing |
| v1.1: remove | Removes the selected group only; the run's other candidates stay and the slot offers them | The founder may want one of the alternatives; nothing is auto-selected |
| v1.2: bake-off of the new canon on candidate models, with a contact sheet | Not built | Chris asked to test in production instead (see Decisions, 2026-11-09). `openrouterImage.ts` is unchanged |
| v1.2: a new canon row | The migration updates the active row in place and bumps its version, guarded on the v1.1 style block so it never overwrites a founder's edits | Same as v1.1 |
| v1.2: symbol history | A pre-v1.2 image has no symbol; its subject stands in | So the last five runs still count from the first v1.2 run |
| Reviewer-driven re-brief: "if the second brief or review fails, use what the first round produced" | Also when the second brief lints to nothing new. Fills exclude physics and needs-text faults except when every reviewed concept has one: then the best of them render by total | Chris chose 2026-11-09 that a run always renders rather than skip |
| v1.4: four new `content_images` columns (`card_type`, `headline`, `kicker`, `headline_verdict`) | Also `master_path` | An image-only card can be composed from either a square or a 16:9 master, so the master's file cannot be derived from `card_type`; recompose and promote-to-anchor both need it. Older rows read as `master-16x9.png` beside their cards |
| v1.4: "one OFL.txt" | One licence file per family (`OFL-PlayfairDisplay.txt`, `OFL-DMSans.txt`) | The two fonts carry different copyright lines |
| v1.4: composition paragraph added to the canon | A new `headline_composition_block` column, set by the guarded v1.4 migration and editable in `/brand` | It is sent only for square art, so it cannot live in `composition_block`; an empty value omits it |
| v1.4: a request kind "such as `recompose`" | `recompose`, with its payload in a new `content_image_requests.card` column | `brief` holds a concept; the card payload is a different shape |
| v1.4: Lex "one call or two" | Two calls in parallel (`classifyAltText`, `classifyHeadline`) | Reuses the existing verdict schema and the advisory pattern unchanged |
| v1.4: the alt-text field limit | 360 characters in the web app (was 300) | The stored alt text now carries the quoted headline before the 300-character description |
| v1.2: legibility rejections are logged | One `social_image_rejected` activity per run, listing each rejected candidate's index, reason and coverage | Rejections are invisible otherwise: a rejected candidate leaves no `content_images` row |

-----

## Open questions

1. **Email image delivery.** A signed URL (specced) expires after 7 days and depends on the mail client loading remote images. An inline attachment (CID, through JMAP) is permanent and always displays, but adds about 0.5–1 MB to each email. **Recommended default:** signed URL. Switch to inline if images regularly fail to show in your mail client.
