# Design

## Aesthetic direction

"Terminal poster": a near-black ink ground, one huge acid-lime number, coral for personality, and mono labels that read like CLI output. The card is something you'd post. The app around it stays quiet.

## Stack

SvelteKit 3 (Svelte 5 runes), Tailwind CSS 4 (`@theme` in `src/routes/layout.css`), Font Awesome 7 SVG core via `src/lib/components/Icon.svelte` (inline SVG, so it survives JPEG capture), `modern-screenshot` for export.

## Dials

DESIGN_VARIANCE 7 · MOTION_INTENSITY 3 · VISUAL_DENSITY 4 (poster card, calm app shell).

## Type stack

- Space Grotesk Variable: everything. Display numbers are weight 700 with tracking -0.065em.
- Space Mono: labels (uppercase, tracking 0.12–0.14em), dates and counts.
- Self-hosted via `@fontsource`, so the export embeds them. Never load from a CDN.

## Color tokens (OKLCH)

| token    | value          | use                                  |
| -------- | -------------- | ------------------------------------ |
| ink      | 0.15 0.012 250 | background                           |
| ink-2    | 0.19 0.014 250 | raised surfaces                      |
| line     | 0.30 0.015 250 | hairlines                            |
| mute     | 0.72 0.012 250 | secondary text (≥ 4.5:1 on ink)      |
| paper    | 0.96 0.012 95  | primary text                         |
| lime     | 0.91 0.20 125  | the number, primary CTA, heatmap max |
| coral    | 0.70 0.19 35   | persona, icons in tiles, errors      |
| heat-0…4 | lime ramp      | heatmap levels                       |

Dark only. The card is a fixed artwork, so there's no light mode.

## Shadows

One tinted drop shadow on the card preview: `0 30px 80px -20px oklch(0.05 0.02 250 / 0.9)`.

## Motion

Hover nudges only (arrow translate, CTA lift) with `cubic-bezier(0.22,1,0.36,1)`, plus spinners. Reduced motion is respected globally.

## Layout

- App: `max-w-[1400px]`. Landing is a 2-column split (copy + provider list | sample card). Wrap-up has a sticky 380px sidebar and the card fitted to the viewport.
- Card: fixed pixel sizes 1080×1350 (padding 72) and 1200×675 (padding 48), scaled for display by `ScaledCard`.

## Component inventory

`WrapupCard` (both formats), `Heatmap`, `ScaledCard`, `Icon`, `Wordmark` (the "git yearly wrap-up · year" home link on every page).

## Project-specific bans

- No CSS background-image patterns on the card (modern-screenshot renders them badly).
- No cross-origin images on the card: avatars go through `/api/avatar`.
- No feature-card rows. Lists are `divide-y` rows.

## Brand voice (copy)

Short, a bit playful, factual about privacy ("Read-only access", "Nothing is stored"). Never overclaim GitHub private access.

## Accessibility floor

Body text ≥ 4.5:1, a visible lime focus ring, a radiogroup for the format choice, `aria-live` on provider status, and a labelled heatmap image.

## Last updated

2026-12-03: initial build.
