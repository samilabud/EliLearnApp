# Fun and quality plan (6.2)

Written 2026-12-10, branch `feat/fun-and-quality-6.2`. Goal: children enjoy the
app more, and it is in better shape for the Teacher Approved request (allowed
from 2027-01-22). Rules: gaps of 16 or more, labelled buttons, no reading
required to play, no fine-motor-only path, English and Spanish.

## In this branch

| # | Area | Problem found | Change |
| --- | --- | --- | --- |
| 1 | Coloring | Only 10 colors | 24 colors in two rows, plus a rainbow color |
| 2 | Coloring | Only a line brush | Star, heart and flower stamps |
| 3 | Coloring | A single tap painted nothing | A tap paints a dot |
| 4 | Coloring | Reference animal only shown faintly | "Look" button shows its real colors to copy |
| 5 | Coloring | No way to see which animals were colored | Mark on those tray thumbnails |
| 6 | Performance | Changing color re-rendered all 24 tray animations and every saved line | Tray and artwork memoized; tray only mounts what is near the screen |
| 7 | Build a Scene | One backdrop | Five places: meadow, night, beach, snow, sea |
| 8 | Spanish | "Buho", "Delfin" misspelled; mixed Title Case | "Búho", "Delfín", sentence case |
| 9 | Reduce motion | Album icons looped regardless | They stay still when reduce motion is on |
| 10 | Parents | No note that voices are AI-generated | One line in the parent area |

## Not in this branch (needs a decision or an asset)

- **PayPal button vs. "No links out of the app".** The parent area shows both
  on Android. A teacher or Play reviewer can see the contradiction. Options:
  remove the button, or change the promise.
- **Spoken color names.** Would make Coloring teach colors. Needs 25 new voice
  clips per language in the same voice as the others.
- **More animals.** 24 today; competitors ship 60 or more. Needs art and audio.
- **Smaller animal files.** `bear.json` (1 MB), `turkey.json` (700 KB) and a
  few others dominate load time. Re-encoding art needs a visual check each.
- **What's Missing? level** restarts at 1 on every visit, unlike the other
  quizzes.
