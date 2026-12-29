---
name: anti-ai-slop-design
description: Practical visual design principles, micro-typography parameters, ergonomic rules, and a 4-step subtraction workflow to eliminate generic "AI slop" across posters, editorial sites, utility web apps, and motion demos. Use when designing, critiquing, de-slopping, or directing visual assets, UI layouts, CJK/bilingual typography, mobile touch targets, or product demo motion.
---

# Anti-AI-Slop Visual Design

Great design is not extra decoration — it is **information denoising**. Readers give a poster, webpage, or product screen 1–3 seconds before deciding whether to stay. Roughly 80% of professional design work is subtraction:

- **10%** core message that must land on first glance
- **30%** supporting context that steps back cleanly
- **60%** redundant elements removed altogether

When AI output feels generic ("AI 味" / AI slop), the problem is rarely that it looks crude. It usually looks *too* polished, *too* crowded, and *too* eager to impress — lacking restraint, prioritization, and physical feel for how humans actually read and tap.

## When to Use — and When Not to Use

**Use this skill when:**
- Designing or refining posters, editorial/content sites, utility web apps, or product motion demos
- Critiquing or "de-slopping" an AI-generated visual, page, or video draft
- Writing concrete visual constraints and numeric specs before generating layouts or code
- Tuning CJK/bilingual reading comfort, spatial grouping, contrast, or mobile ergonomics

**Do not use when:**
- Working on pure backend, infrastructure, or non-visual tasks
- A project's established design system or explicit user brief already prescribes specific tokens or visual motifs (defer to the brief and project system first; apply the ergonomic, hierarchy, and restraint checks within those boundaries)

---

## Why "AI Slop" Happens (Four Root Causes)

Recognize these four default tendencies early so you can design against them:

1. **Mean Reversion (Probabilistic Mediocrity)** — Models gravitate toward the safest visual average: timid centering, cautious margins, and no willingness to commit to generous whitespace or bold asymmetric balance.
2. **Fear of Whitespace ("Effort Anxiety")** — Trained to look "complete," models pile on gradient fills, outer glows, heavy drop shadows, double borders, decorative icons, and pill badges so empty space doesn't look "unfinished."
3. **Flat Hierarchy (Everything Competes)** — Without real business judgment, headings, subheads, tags, and buttons all get equal visual volume. When everything shouts, nothing is the focal point.
4. **No Physical or Ergonomic Feel** — Models judge a static desktop screenshot, not the eye fatigue of reading 3,000 Chinese characters or the thumb accuracy of tapping a tiny icon one-handed on a moving train.

---

## Micro-Craft Principles

### 1. Layout & Composition (Gestalt + Subject Avoidance)
- **Avoid the subject, don't fight it:** Read where a figure's face, eyes, and gaze point, then place typography into the open negative space so text supports the focal subject instead of stamping over it.
- **Create depth intentionally:** When combining imagery and display type on posters, subtle controlled overlap (for example, a figure's raised hands crossing the bottom baseline of monumental numerals) integrates foreground and background far better than rigid, disconnected vertical stacking.
- **Enforce proximity (≥ 2× rule):** Keep tightly coupled items close (title + subtitle, color swatch + HEX code, price + CTA). Make the gap between *separate* groups at least **2×** the gap inside a group so the eye never guesses which label belongs to which item.
- **Default to left alignment:** Unless a deliberate symmetrical mood calls for centering, align blocks to a shared left vertical rail for faster scanning.

### 2. Scale & 3-Second Reading Hierarchy
- **Push decisive scale contrast:** Avoid timid jumps like `22px` title over `16px` body.
  - **Posters / editorial hero displays:** headline-to-body ratios of **3:1 to 5:1** work cleanly; let key numerals or titles command the canvas rather than floating timidly in the middle.
  - **Web interfaces:** follow a consistent modular ratio such as **1.25 (Major Third)** or **1.414 (Augmented Fourth)**.
- **Keep a clear four-tier ladder:**
  1. **Hero / Primary Title** — sets the mood and hooks attention within 3 seconds
  2. **Subtitle / Lead** — adds context and bridges into the content
  3. **Body** — carries the substance comfortably over long reading sessions
  4. **Caption / Meta** — dates, sources, tags; smallest and quietest so it never steals focus

### 3. Typography Details (Weight, Typeface, Tracking)
Scale builds the skeleton; weight, typeface choice, and tracking create craft:

| Dimension | Primary Role | Concrete Guidance |
| --- | --- | --- |
| **Weight** | Establish visual mass and hierarchy | Prefer **weight contrast over extra colors**. Pairing `Bold (700)` with `Regular (400)` already separates primary from secondary information—stop highlighting every point in red or yellow. |
| **Typeface** | Convey tone and medium character | **Serifs** (Song/Ming, Bodoni) signal print, craft, ceremony, and warmth. **Sans-serifs** (Hei, Helvetica) signal clarity, speed, and digital utility. **Condensed display faces** pack poster punch. Never mix more than **2 typeface families** in one layout. |
| **Tracking** | Tune visual tension and airiness | **Tighten** large display headlines (`-0.02em` to `-0.04em`) so letterforms feel cohesive and muscular. **Loosen** small labels, captions, and ALL-CAPS English (`+0.05em` to `+0.1em`) to improve clarity and poise. |

### 4. Color Restraint & Contrast Floor
- **Drop default "AI cyber" cliches:** Avoid saturated blue-purple gradients, neon glow effects, heavy glassmorphism, and harsh pure `#000000` / `#FFFFFF` pairings.
- **Check figure-ground separation:** Ensure the background color cleanly separates the main subject silhouette (for instance, a dark character outline melts into pure black, whereas a decisive solid hue separates it immediately).
- **Use the 60–30–10 balance:**
  - **60% Neutral ground:** low-saturation surfaces (`#F8F7F4`, `#F5F5F7`, `#18181B`) that let the page breathe—or one intentional signature ground color when making a bold visual statement
  - **30% Secondary & body ink:** deep charcoal/slate (e.g., `#1F2937`) instead of pure black for softer sustained reading
  - **10% Single accent:** at most **1** brand accent reserved strictly for the primary CTA or focal data point
- **Respect the contrast floor (WCAG):** Body text **≥ 4.5:1**, large headings **≥ 3:1**. Never trade readability for faint "minimalist" gray text (e.g., `#AAAAAA` on white drops to `2.32:1` and fails).

---

## Match Form to Content & Medium

There is no universal "sleek commercial template." Let the content's emotion and user task dictate the layout (see [references/visual-patterns-and-rubric.md](references/visual-patterns-and-rubric.md) for full side-by-side examples):

- **Posters & Graphics (Emotion → Visual Language):**
  - *Quiet / commemorative mood* → warm neutral ground, serif display, wide tracking, generous whitespace, calm centered rhythm.
  - *High-energy / comic / editorial tension* → high contrast, oversized condensed type, frame-breaking subject overlap, asymmetric dynamic balance.
- **Content & Blogs (Immersion vs. Retrieval):**
  - *Visual-driven (photography, illustration, portfolio)* → full-bleed immersion; strip sidebars and chrome so the work owns the screen.
  - *Text-driven (essays, docs, notes)* → fast retrieval with clear table of contents, dates, categories, and compact list navigation.
  - *CJK long-form ergonomics:* body line-height **1.6–1.8** (too tight like `1.25` collides; too loose like `2.4` fractures paragraphs), desktop measure **35–45 Chinese characters/line**, mobile side padding **16–20px**.
- **Utility Tools (Efficiency & Micro-Interaction):**
  - *Task-matched views:* offer a gallery view for browsing mood/inspiration and a list view for exact parameter comparison and batch copying (e.g., swatch + HEX rows).
  - *Wrapping & line-break hygiene:* size labels to their column width so narrow cells don't produce single-character orphan/widow lines or overflow cards.
  - *Mobile touch targets (Fitts's Law):* keep icons visually crisp (`16–20px`), but expand every interactive hit area via transparent padding to at least **44×44pt** (or **48×48dp**) with clear gaps between neighboring buttons.
- **Motion & Product Demos (Story or Clarity, Never Filler):**
  - Ban uniform linear camera moves, generic preset wipes, and decorative lens flares.
  - *Playful narrative motion:* give a real UI element physical personality, connect UI and illustration across visual planes, and lock audio hits tightly to motion beats with breathing room and surprise.
  - *Commercial product demos:* open on the user's pain point within **3 seconds** (clean canvas + 1 brand highlight), zoom only to follow exact actions with subtle tap ripples, use intentional transitions between light/dark states, and close cleanly on device proof + brand mark.

---

## The 4-Step Anti-AI-Slop Workflow

Treat the AI as a fast junior executor and yourself as the creative director.

### Step 1: Write Negative Constraints First
Asking for "a premium modern design" triggers mean reversion. Stating what is forbidden is 10× more effective:

- No blue-purple cyber gradients, neon glows, glassmorphism, or heavy drop shadows
- No filler decorative icons, gratuitous pill badges, or fluff subtitles
- Strict palette restraint: neutral light/dark ground + deep neutral body ink + at most 1 accent color
- At least **35%** open whitespace; align spacing to an **8px** grid
- Mobile interactive hit targets **≥ 44×44px** regardless of smaller visual icon size
- For motion: no constant-speed linear easing or flashy preset transitions; every camera move must guide the eye to a specific action

### Step 2: Translate Taste into Concrete Numbers
Replace vague adjectives ("nicer font," "cleaner spacing") with explicit specs before building:
- **Type ladder:** e.g., Hero `32px Bold` / Subhead `18px Medium` / Body `16px Regular` / Meta `13px`
- **Reading rhythm:** CJK body `line-height: 1.75`, paragraph gap `16px`, card padding `24px`, `8px` spacing grid
- **Layout skeleton:** explicitly pick the structure (e.g., "left TOC + right article" or "single centered column, `max-width: 720px`")

### Step 3: Generate Skeletons, Then Run Three Subtraction Passes
Generate 2–3 structural options, pick the strongest skeleton, and manually execute three cleanup passes:
1. **Cut copy:** delete half of the polite filler sentences and redundant subheadings.
2. **Cut chrome:** remove unnecessary dividers, box borders, and tinted container fills—replace them with clean whitespace.
3. **Unify details:** standardize border radius across the page (e.g., consistent `8px`), unify icon stroke weights, and tighten motion/audio timing.

### Step 4: Run the 6-Point Pre-Ship Audit
Never sign off from a single wide desktop screenshot. Check all six before shipping:

- [ ] **3-Second Squint Test:** Zoom out or squint—does a single primary focal point emerge within 3 seconds?
- [ ] **Whitespace & Proximity Test:** Are there cramped zones? Is inter-group spacing clearly larger than intra-group spacing?
- [ ] **Contrast & Sunlight Test:** Does body copy meet ≥ 4.5:1? Would muted labels still read clearly on a phone outdoors?
- [ ] **One-Handed Mobile Test:** On a real narrow viewport, tap every icon and button one-handed—any misses or accidental taps?
- [ ] **Full Long-Form Read-Through:** Read the body from top to bottom—do line-height, line length, wrapping, and mobile side margins stay effortless?
- [ ] **Muted Playback Test (Motion/Video):** Watch with sound off—do framing, highlights, and click cues communicate the core workflow on their own?

---

## References & Attribution

- Detailed before/after visual breakdowns, numeric test benchmarks, and copy-paste review rubrics: [references/visual-patterns-and-rubric.md](references/visual-patterns-and-rubric.md)
- Source inspiration: `@tutuMochi`, *"到底什么才叫设计？什么才叫“AI 味”？"* (`https://x.com/tutuMochi/status/2137183809544319305`)
