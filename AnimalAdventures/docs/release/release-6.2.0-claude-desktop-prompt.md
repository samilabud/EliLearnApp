# Prompt for Claude Desktop: publish Animal Adventures 6.2.0 (Google Play + App Store)

Paste everything below the line into Claude Desktop (with browser access, signed in to
Google Play Console and App Store Connect). The text to paste lives in
`docs/release/release-notes-6.2.0.md` (copy the blocks from there; they are repeated here).

---

I'm releasing version 6.2.0 of Animal Adventures, a children's app (ages 2-8, English and
Spanish, Kids / Designed for Families). Package and bundle ID: `com.elilearnapps.animaladventures`.
Do both stores, one at a time, in your browser. Work carefully and tell me what you see at each
step. **Stop and ask me before you press the final "Send for review" / "Submit for review" /
"Start rollout" button on either store.** Never change pricing, availability, age ratings, Data
safety or privacy answers; if a page asks me something new, stop and ask.

What changed in 6.2.0 (for context only): Coloring has 24 colors + a rainbow brush, stamps and
brush sizes; Build a Scene has five places; Spanish spelling fixes; no new permissions, no new
data collection, no ads, no links out of the app.

## Part 1: Google Play Console

1. Open Play Console > Animal Adventures > Testing and release > Production (if it is a closed
   or internal track, tell me and use what I say).
2. First check the current state: is 6.1.0 (versionCode 36) already live, in review, or only
   in a draft? Tell me. If a release is still in review or a draft exists, do not overwrite it:
   ask me.
3. Create new release. Upload `/tmp/animaladventures-6.2.0.aab` (versionCode 37, version 6.2.0).
   If you cannot pick a local file in the browser, stop and tell me the exact file path to
   drag in; I'll do that step.
4. Release name: `6.2.0`. Release notes (the limit is 500 characters per language, check the
   counter):

`<en-US>`
```
🎨 Coloring: 24 colors plus a rainbow brush!
⭐ New stamps: stars, hearts and flowers
🖌️ Three brush sizes and a Look button to peek at the animal's real colors
🏞️ Build a Scene: pick a place - meadow, beach, sea, snow or night
🔤 Spanish spelling fixes
🎶 Calmer Album for kids who prefer less motion

Still no ads, no accounts, no data collected. Happy coloring! 🦁🐘🐬
```

`<es-419>` (and `<es-ES>` if the listing has it; if only one Spanish exists, use it there)
```
🎨 Colorear: ¡24 colores y un pincel arcoíris!
⭐ Sellos nuevos: estrellas, corazones y flores
🖌️ Tres tamaños de pincel y un botón Mirar para ver los colores reales del animal
🏞️ Crea una escena: elige un lugar - prado, playa, mar, nieve o noche
🔤 Correcciones de ortografía en español
🎶 Álbum más tranquilo para quienes prefieren menos movimiento

Siempre sin anuncios, sin cuentas y sin recopilar datos. ¡A colorear! 🦁🐘🐬
```

5. Review the release page. Report any errors or warnings (for example target API level,
   Data safety, Families policy, App content declarations). Fix nothing that changes my
   declarations; just report.
6. Check "Publishing overview" for anything pending (for example changes already sent for
   review). Stop and show me the summary before pressing "Send changes for review" /
   "Start rollout to production".
7. Do NOT touch Teacher Approved: I cannot request another review until 2027-01-22.

## Part 2: App Store Connect

(I will upload the iOS build myself from the terminal with `eas submit`, so build 4 appears
under TestFlight after processing. Don't try to upload it.)

1. Open App Store Connect > My Apps > Animal Adventures - EliLearn.
2. Check the status of version 6.1.0 (build 3), which I submitted on 2026-11-21: Waiting for
   Review, In Review, Pending Developer Release, Ready for Distribution, or rejected? Tell me
   exactly. If it was rejected, read Resolution Center and tell me why, then stop.
   If 6.1.0 is "Pending Developer Release", tell me and do NOT release it without asking me
   (release is manual on purpose).
3. If 6.1.0 is still in review, tell me and stop (a new version can't be added until it
   leaves review in most cases; I'll decide whether to wait).
4. Otherwise: + Version or Platform > iOS > `6.2.0`.
5. Wait until build 4 shows as processed (TestFlight > Builds, or the "Build" section of the
   version page). If it isn't there yet, tell me and stop. Otherwise select build 4 under Build.
   If asked about export compliance: the app uses no non-exempt encryption (already set in the
   build), answer accordingly or stop and ask.
6. Keep everything else as in 6.1.0 (screenshots, description, keywords, support and privacy
   URLs, age rating, Kids category). Do not edit them.
7. "What's New in This Version", no emojis (App Store text):

`English (U.S.)`
```
- Coloring: 24 colors plus a rainbow brush
- New stamps: stars, hearts and flowers
- Three brush sizes and a Look button to peek at the animal's real colors
- Build a Scene: pick a place - meadow, beach, sea, snow or night
- Spanish spelling fixes
- Calmer Album for kids who prefer less motion

Still no ads, no accounts, no data collected.
```

`Spanish (Mexico)`
```
- Colorear: 24 colores y un pincel arcoíris
- Sellos nuevos: estrellas, corazones y flores
- Tres tamaños de pincel y un botón Mirar para ver los colores reales del animal
- Crea una escena: elige un lugar - prado, playa, mar, nieve o noche
- Correcciones de ortografía en español
- Álbum más tranquilo para quienes prefieren menos movimiento

Siempre sin anuncios, sin cuentas y sin recopilar datos.
```

8. Version Release: set to **Manually release this version**. App Availability: make sure
   China mainland is still removed (do not re-add it).
9. Press "Add for Review" only if every field has a green check, but stop before the final
   "Submit to App Review" and show me the summary first.

## At the end

Give me a short table: store, what you did, what is waiting on me, any warning you saw. Don't
paste long logs or screenshots; just describe what you saw.
