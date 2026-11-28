# QuerySage brand

<img src="querysage-lockup-light.svg" height="48" alt="QuerySage">

**The mark:** a **Q** whose tail is a **sage leaf**. It reads as the letter Q, as a magnifier (finding the bug), and as a leaf (the "Sage" in the name).

## Files

| File | Use it for |
|---|---|
| `querysage-mark.svg` | App icon, favicon, avatars. The master file. |
| `querysage-mark-512.png` | Hugging Face / ModelScope avatars, video intro, slides |
| `apple-touch-icon.png` (180 px) | iOS home screen (already wired into the app) |
| `favicon-32.png` | Places that don't accept SVG favicons |
| `querysage-mark-mono.svg` | One-color uses: watermarks, stamps. Inherits `currentColor` |
| `querysage-lockup-light.svg` / `-dark.svg` | Mark + wordmark for README headers and title cards (uses IBM Plex Sans if installed) |
| `querysage-social-light.png` / `-dark.png` (1280×640) | GitHub social preview, LinkedIn/WhatsApp link previews, video thumbnail |

## Colors

| Name | Hex | Where |
|---|---|---|
| Sage deep | `#1c3d33` | Tile gradient bottom, theme color |
| Sage | `#2f6152` | Tile gradient top; "Sage" in the wordmark on light backgrounds |
| Leaf | `#b8e0ab` | The leaf; "Sage" in the wordmark on dark backgrounds is `#9fd394` |
| Ink | `#1d1d1f` | "Query" on light backgrounds (`#f2f2f4` on dark) |

### Interface accent: Evergreen
The app's buttons, focus rings, selection and active states use an **evergreen** taken from the mark, so the product and the brand feel like one thing.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--accent` | `#1d6b56` | `#6fd1ab` | Text, icons, caret (≥ 4.5:1 on the pane) |
| `--accent-fill` | `#1d6b56` | `#24806a` | Primary button background with white text (6.4:1 / 4.8:1) |
| `--accent-soft` | 10% evergreen | 14% mint | Selected rows, step numbers |

**Success green** (`#258a3c` / `#3ad36a`, a yellower hue) is kept separate for "verified" and "applied" states. It always appears with a check icon, so it never relies on color alone.

## Typography

**IBM Plex Sans** (wordmark and UI) and **IBM Plex Mono** (code). Both are free (OFL).
The wordmark is set as one word: **Query** in SemiBold plus **Sage** in Medium in the brand color, with tracking −1.5%.

## Do / don't

- Keep clear space around the mark equal to the leaf's length.
- Don't use the mark below 16 px. At that size, use the favicon.
- Don't recolor the tile, add effects, or rotate the leaf.
- Don't put the full-color mark on busy photos. Use the mono version instead.

## README logos

`querysage-logo-light.png` / `querysage-logo-dark.png` are the mark and wordmark on a transparent background (1000×260). The repo README swaps them for GitHub's light and dark themes with a `<picture>` element. They're rendered from `video/src/Lockup.tsx` with the real IBM Plex font:

```bash
cd video && npx remotion still LockupLight ../brand/querysage-logo-light.png --image-format=png
cd video && npx remotion still LockupDark  ../brand/querysage-logo-dark.png  --image-format=png
```
