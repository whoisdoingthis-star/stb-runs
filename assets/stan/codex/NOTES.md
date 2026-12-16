# Stan • BDCF9B

16 December 2026 · Mike’s family builds

## Files

| File | Pixels | Bytes | Contents |
| --- | --- | --- | --- |
| `stan-hero.png` | 2400 × 900 | 704,311 | Opaque navy banner |
| `stan-hero.webp` | 2400 × 900 | 482,058 | Opaque navy banner |
| `stan-no-runs.png` | 1200 × 900 | 382,336 | Seated with a folded map and coffee · alpha |
| `stan-no-runs.webp` | 1200 × 900 | 258,606 | Seated with a folded map and coffee · alpha |
| `stan-run-complete.png` | 1200 × 900 | 380,210 | Jumping beside the finish pin · alpha |
| `stan-run-complete.webp` | 1200 × 900 | 248,528 | Jumping beside the finish pin · alpha |
| `stan-offline.png` | 1200 × 900 | 366,972 | Loose plug and crossed-out signal · alpha |
| `stan-offline.webp` | 1200 × 900 | 245,216 | Loose plug and crossed-out signal · alpha |
| `stan-icon-1024.png` | 1024 × 1024 | 321,950 | Navy tile with transparent corners |
| `stan-icon-512.png` | 512 × 512 | 125,245 | Navy tile with transparent corners |
| `stan-icon-192.png` | 192 × 192 | 32,739 | Navy tile with transparent corners |
| `stan-idle.webm` | 1080 × 1080 | 2,179,193 | VP9 with alpha |
| `stan-idle.mp4` | 1080 × 1080 | 1,111,115 | H.264 on navy |
| `stan-idle-poster.png` | 1080 × 1080 | 365,867 | Transparent source frame 0 |
| `NOTES.md` | — | 3,114 | Delivery notes |

## Art and layout

- I used the approved 3D sheet in `masters/stan/dual-style/reference/` to measure Stan’s proportions, draw the belly lettering and match the lighting and expressions. I rendered new poses and props locally. **No asset was upscaled.** The small icons were filtered down from the larger render. The masters are unchanged.
- The five-stop route starts to the right of the headline area. Columns 0–1079 are solid `#0B1B3A`. The three scenes include translucent contact shadows. All views face forward, so the back marking is out of view.
- The idle loop has two bobs, two blinks, a soft pin pulse and a small swing of the limbs. Both videos are silent, 4 seconds long and 30 fps. The poster is the original transparent first frame before video compression.

## Checks and limitations

- Each lossless WebP decoded identically to its PNG. I checked the scenes on white and navy and the icon at 48 px. The eyes stay distinct and the hole in the pin remains open.
- I decoded all 120 frames of both videos and checked the loop boundary. The next rendered pose matches frame 0 exactly. The WebM’s alpha was checked with libvpx and sampled over light and dark backgrounds. The MP4 uses full-range Rec. 709 with rounding compensation for navy.
- The supplied renders have no 3D rig. The highlights, seams and hand-drawn belly lettering can differ slightly from the originals. The raised brow in the offline scene is a new expression. The icon uses a closer visor crop to keep the eyes clear.
- Soft cyan and gold halos around emitters and faint floor shadows are intentional. Fine map lines, flag folds and bright edges can soften at small sizes or after video compression. I haven’t tested playback, transparency or colour management in the destination app.
