# Poker Flowchart

Build your own poker decision trees, then use them at the table or quiz yourself on them.
Works fully offline on phones (iPhone and Android) and on computers.

Each box in a chart is a spot in a hand. The label on the line above a box says what has to be true to get
there: your position, the villain's playstyle, your hole cards, the board, your made hand, stack depth,
whether you're in position, or what the villain just did.

## Features

- **Edit**: tap any box to change its title, type, recommended play, notes and branch condition.
  - Tappable chips for positions, villain types, board textures and made hands.
  - A 13×13 hand grid for hole-card ranges (tap or drag to paint hands).
  - **Generate branches** splits a box by position, villain style, hand groups, in/out of position,
    stack depth, street, board texture, made hand, or villain action, in one step.
  - Copy / paste whole branches (also between charts), duplicate, reorder, delete, undo.
  - Find (search) any box.
- **Play**: enter the hand (positions, villain style, stack, your cards and the board via a card picker).
  The app works out your hand ("Top pair + TPTK", "Flush draw", …) and the board texture ("Dry, Rainbow, K-high"),
  marks the branch that fits, and can auto-follow the chart to the recommended play. Save hands with a note.
- **Focus mode (▶)**: one decision per screen for use at the table. The spot or play sits in a big circle and the
  next possible actions are large curved buttons around it; tapping one zooms to the next step. Steps the app can
  work out from your cards, position and villain are skipped, and the villain is remembered between hands.
  A hand carries on street by street: "Deal the flop / turn / river" asks for the board cards (and your suits,
  once) and continues in the postflop chart until the hand is over.
- **Practice**: deals random spots from the open chart and asks for the right play. Tracks score and streaks.
- **Hands**: your saved hands; reopen any of them in Play.
- **My charts**: several charts, each made from a starter (preflop 6-max, flop c-bet plan, or blank).
- **Save / share**: send a chart (or a backup of everything) through the phone's share sheet or as text,
  and load charts a friend sends.

## Getting it on a phone

**Web app (iPhone or Android).** Open the hosted page once, then:

- iPhone: in Safari tap **Share → Add to Home Screen**.
- Android: in Chrome tap **⋮ → Install app** (or **Add to Home screen**).

It then opens like an app and works with no internet connection.

**Android app (APK).** Download `poker-flowchart.apk` from the GitHub release, open it, and allow
"install unknown apps" for your browser or Files app when asked. The app has no internet permission at all.

## Branch conditions

Children are checked left to right and the first match wins, so put `any` (fallback) branches last.
If an earlier branch needs a detail you haven't filled in, the app waits for it instead of jumping to a fallback.

| Condition | Example values |
|---|---|
| Hero position | `CO, BTN` · groups `Early`, `Middle`, `Late`, `Blinds` |
| Villain playstyle | `LAG, Maniac` · groups `Tight`, `Loose`, `Aggressive`, `Passive` |
| In / out of position | `IP` or `OOP` (needs both positions) |
| Effective stack (bb) | `<=15`, `15-40`, `>40`, `100` |
| Hero hole cards | `QQ+`, `TT-77`, `AQs+`, `ATo+`, `A5s-A2s`, `KQ`, `any` |
| Street | `Flop`, `Turn, River` |
| Board texture | `Dry`, `Wet`, `Paired`, `Monotone`, `Flush possible`, `A-high & Dry` |
| Hero made hand / draw | `Set+`, `Top pair+`, `TPTK`, `Flush draw`, `Strong draw`, `Weak pair`, `Air` |
| Action / Custom | anything (you pick these yourself while playing) |

In board and made-hand values, a comma means "any of" and `&` means "all of".

## Developing

```bash
npm install          # esbuild only
npm run build        # dist/ = web app with offline service worker; dist/single/ = one self-contained HTML file
npm test             # unit tests (poker logic)
npm run test:e2e     # browser tests (needs Playwright + Chromium)
npm run serve        # http://localhost:8080
```

Code layout:

- `src/js/poker/` – cards and ranges, board textures and hand evaluation, branch conditions, starter charts
- `src/js/ui/` – the chart view, edit panel, range grid, play, practice, hands, charts library
- `src/js/store.js` – saving to the browser (localStorage), import / export, migration from v1
- `src/sw.js` – service worker for offline use
- `android/` – a small Android app that shows `dist/` from inside the APK

### Publishing (GitHub Pages)

`docs/` at the top of the repository holds the built web app and the APK:

```bash
npm run build && (cd android && gradle assembleRelease) && node scripts/publish-docs.mjs
```

Turn on Pages once in the repository's **Settings → Pages**: "Deploy from a branch", pick the branch and the
`/docs` folder. The app is then at `https://<user>.github.io/<repo>/`, and Android visitors get a
"Get the Android app (APK)" item in the ☰ menu.

### Building the Android app

Needs the Android SDK (platform 35, build-tools 35) and JDK 17+.

```bash
npm run build
cd android
gradle assembleRelease      # or ./gradlew if you add a wrapper
```

To sign the release, create `android/keystore.properties` (not committed):

```
storeFile=release.keystore
storePassword=…
keyAlias=poker
keyPassword=…
```

Keep that keystore: Android only installs an update over an existing install when it's signed with the same key.

The ranges and bet sizes in the starter charts are reasonable defaults to edit, not solver output.
