# Visual Patterns, Concrete Benchmarks & Review Rubric

Companion reference for `anti-ai-slop-design`, distilling the concrete before/after visual comparisons and numeric benchmarks from `@tutuMochi` (*"到底什么才叫设计？什么才叫“AI 味”？"*, `https://x.com/tutuMochi/status/2137183809544319305`).

---

## 1. Before/After Visual Diagnostics

### Poster Overload vs. Restrained Focal Impact
- **AI-slop pattern:** Dark purple-blue nebula backdrop + fireworks + 3D metallic beveled gold numbers + crown + satin ribbon + laurel wreaths + confetti + glowing script caption. Every square centimeter competes for attention; the actual subject gets buried in effects.
- **Intentional fix:** Commit to a single crisp solid ground, monumental high-contrast display typography, clean subject silhouette, and quiet corner metadata. Strip every ornament that doesn't carry meaning.

### Composition, Subject Avoidance & Overlap
- **Respect gaze & negative space:** On a portrait or character visual, place primary headlines and supporting captions in the open space the subject looks toward—never stamped across eyes or faces.
- **Layering creates depth:** Placing a character strictly *below* a display headline can feel stiff and vertically cramped. Allowing the character's extremities to subtly cross over the bottom baseline of oversized type binds subject and headline into one unified plane.
- **Figure-ground color check:** Test the exact same poster layout against dark vs. vivid grounds (e.g., pure black vs. vermilion vs. cobalt blue). Dark illustrations merge into pure black and lose silhouette clarity; a decisive contrasting ground restores instant readability.

### Scale Contrast Benchmarks
- **Flat vs. tiered sizing (poster specimen):**
  - *Flat (broken):* `115px` / `115px` / `115px` across primary number, label, and closing line → reads as a flat wall of shouting text with no scan order.
  - *Three-tier (clear):* `216px` / `64px` / `50px` → immediate 1 → 2 → 3 reading path within 3 seconds.
- **Monumental vs. timid hero scale:** Floating a modest-sized headline in the center leaves awkward dead margins; scaling the hero type cleanly across the width anchors the entire composition.
- **Specimen stepping:** Stepping display size sharply (`80px → 160px → 320px`) or using modular web scales (`1.25×` Major Third / `1.414×` Augmented Fourth) makes hierarchy unmistakable at a glance.

### Contrast Ratio Benchmarks (Text on White `#FFFFFF`)
| Ink Hex | Contrast Ratio | Verdict |
| --- | --- | --- |
| `#3D3D3D` | `10.86 : 1` | Crisp, high-legibility primary ink |
| `#707070` | `4.95 : 1` | Passes WCAG AA (`≥ 4.5:1`) for secondary text |
| `#AAAAAA` | `2.32 : 1` | **Fails WCAG AA** — washed out and hard to scan |

---

## 2. Medium-Specific Design Playbooks

### A. Graphic Style Split (Same Content, Opposite Emotions)
| Dimension | Commemorative / Quiet Editorial | Comic / High-Tension Special |
| --- | --- | --- |
| **Emotional goal** | Memory, stillness, poise | Energy, speed, impact |
| **Ground & palette** | Warm off-white/cream, muted contrast | Crisp high contrast with bold accent (e.g., vivid red or cobalt) |
| **Typography** | Refined serif display, generous wide tracking on labels, italic serif sign-off | Oversized condensed bold display, tight muscular rhythm |
| **Framing** | Smaller centered figure with abundant surrounding calm whitespace | Enlarged figure breaking frame edges and overlapping display numerals |

### B. Content Sites & Blogs (Desktop & Mobile)
- **Visual-first mode (Showcase / Gallery blog):**
  - Full-bleed hero artwork fills the viewport on both desktop and mobile.
  - Navigation collapses to minimal corner marks; captions, CTA (`Read note ↗`), and pagination (`01 / 03 ← →`) sit lightly at the lower edge so the image stays uninterrupted.
- **Text-first mode (Essay / Technical directory):**
  - Split desktop layout with a contained preview + dedicated scannable directory (`thumbnail + title + date + arrow`).
  - Mobile stacks cleanly into featured preview followed immediately by the scannable article list.
- **CJK Body Reading Benchmarks (`18px` fixed body specimen):**
  - `125%` line-height: dense Chinese strokes crowd vertically and cause line-skipping.
  - `160%–190%` (`1.6–1.8` recommended sweet spot): clear horizontal tracks while keeping paragraphs visually unified.
  - `240%`: lines float apart and lose paragraph cohesion.
  - **Measure & mobile margins:** `35–45` Chinese characters per line on desktop; `16–20px` left/right padding on mobile.

### C. Utility Tools (Color-Palette App Case Study)
- **Dual views for dual user intents:**
  - *Gallery view (browsing inspiration):* continuous multi-swatch cards with palette name and favorite toggle—minimizes text noise so users feel overall color harmony.
  - *List view (inspecting & copying values):* compact segmented tabs, inline search, and horizontal rows pairing each swatch directly above its monospace/tabular HEX code (`#E2F6FF`, `#A0DFFF`, ...) for rapid comparison and batch copying.
- **Proximity test (`Swatch ↔ HEX label` vs. `Row ↔ Row`):**
  - `4px` inter-row gap: ambiguous—HEX labels appear equidistant from the row above and the row below.
  - `8px` inter-row gap: barely separable, still visually tense.
  - `24px` inter-row gap: unambiguous grouping; each HEX row locks firmly to its parent swatches.
- **Narrow-column wrapping (`136px` column specimen):**
  - `14px` and `17px`: phrase fits cleanly on a single line (`海盐汽水与晚霞`).
  - `21px`: overflows by one character, stranding a single orphan character on line 2 (`海盐汽水与晚` / `霞`). Tune font size, column width, or wrapping rules to prevent single-character widows and card blowouts.
- **Mobile touch target test (`20px` favorite heart icon):**
  - `24×24px` hit box: slight off-center thumb tap **misses** completely.
  - `32×32px` hit box: **borderline**—lands right on the outer edge.
  - `44×44px` hit box: **reliable hit** while keeping the `20px` icon visually delicate and unchanged.

### D. Motion & Product Demo Archetypes
- **Narrative / Personality Motion (e.g., animated profile showcase):**
  - Pick one recognizable UI anchor (like a verified badge) and give it real physics (bounce, weight, momentum, anticipation).
  - Have it interact meaningfully with real page milestones (bio lines, engagement counters, pinned artwork) instead of sliding screenshots linearly.
  - Use a creative transition to bridge flat UI into illustrated/editorial worlds, synced tightly to crisp sound effects with rhythmic pauses.
- **Commercial Product Demo (e.g., utility web app walkthrough):**
  - **0–3s hook:** Bold dark question on a light clean surface with a single brand-blue keyword (`How to save this GIF?`)—zero fluff intro.
  - **Guided camera:** Zoom tightly into each real user step (copy link → paste → extract → download) reinforced by clean tap ripples so the workflow reads silently.
  - **Intentional state transition:** Use one disciplined visual pivot (e.g., rotating glass-like brand glyph) to bridge light mode into dark mode when introducing secondary features.
  - **Structured close:** Fan out mobile device frames cleanly to prove responsive polish, then resolve onto the brand mark.

---

## 3. Ready-to-Use Prompt Constraint Block

Paste or adapt this negative-constraint header before asking an AI tool to draft a UI, poster, or motion storyboard:

```markdown
[Anti-AI-Slop Design Constraints]
- Strictly avoid blue-purple cyber gradients, neon outer glows, heavy glassmorphism, and deep drop shadows.
- Strictly avoid decorative filler icons, gratuitous pill badges, and repetitive fluff subtitles.
- Enforce color restraint: neutral off-white/light-gray or dark charcoal canvas + softer deep-gray body ink + at most 1 brand accent color.
- Keep at least 35% open whitespace; align spacing strictly to an 8px grid; make inter-group gaps at least 2x intra-group gaps.
- Ensure WCAG contrast >= 4.5:1 for body text and >= 3:1 for large headings.
- Set mobile hit targets to at least 44x44px (using transparent padding) even when icons are visually 16-20px.
- For CJK prose, use line-height 1.6-1.8, desktop line length 35-45 characters, and 16-20px mobile side padding.
- For motion/video, forbid uniform linear easing and flashy preset wipes; every camera move must direct attention to a concrete action.
```

---

## 4. Quick Pre-Ship Review Scorecard

When reviewing a design or AI draft, check each item and log concrete `file:line` or visual fixes:

1. **Focal clarity (3s squint):** Is there exactly one unmistakable primary entry point?
2. **Subtraction check:** Could at least one border, divider, badge, icon, or filler subtitle be removed and replaced with whitespace?
3. **Typography discipline:** ≤ 2 typeface families? Weight doing the heavy lifting before color? Tight headline tracking, open micro-label tracking?
4. **Proximity & wrapping:** Inter-group spacing ≥ 2× intra-group spacing? Any single-character widows or overflowing codes?
5. **Contrast & legibility:** Body text ≥ 4.5:1? Subject silhouette cleanly separated from background?
6. **Physical ergonomics:** All mobile touch targets ≥ 44×44px with safe separation? Comfortable CJK/prose line-height and margins?
7. **Silent motion clarity (if animated):** Does the story or product flow make complete sense with audio muted?
