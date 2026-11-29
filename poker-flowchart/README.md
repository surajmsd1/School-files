# Poker Flowchart

An editable decision-tree for poker hands. Each node is a spot in a hand; each branch
is labelled with the condition that leads to it — **hero position**, **villain playstyle**,
**hero hole cards**, or the **action** that just happened.

No install or build step: open `index.html` in a browser.

## Features

- **Flowchart view**: drag to pan, scroll or pinch to zoom (or the +/− buttons), `Fit` to see the whole tree,
  `−`/`+` on a node to collapse or expand its branch.
- **Edit mode** (click any node):
  - change title, node type (situation / decision / action / note), recommended play and notes
  - set the branch condition (type + value, with suggestions)
  - add a child, duplicate a whole branch, delete a branch, reorder siblings
  - **Generate branches**: split a node by position (UTG, HJ, CO, BTN, …), villain style
    (Nit, LAG, Calling Station, Maniac, …), hand groups (Premium, Strong, …) or villain action
  - Undo (button or Ctrl+Z)
- **Play a hand**: set hero position, villain type and hole cards (type `Ah Kd` or click the
  card picker). The app highlights the branch that matches; click through it step by step or
  press **Auto-follow**.
- Saved automatically in the browser (localStorage). **Save / Share** copies the chart as text (or loads pasted text / a file) to share
  charts between people or computers.

## Hand-range syntax (for hole-card conditions)

| Write        | Means                                  |
|--------------|----------------------------------------|
| `QQ+`        | QQ, KK, AA                             |
| `TT-77`      | TT, 99, 88, 77                         |
| `AKs` / `AKo`| suited / offsuit only                  |
| `AK`         | AKs and AKo                            |
| `ATs+`       | ATs, AJs, AQs, AKs                     |
| `A5s-A2s`    | A5s, A4s, A3s, A2s                     |
| `any`        | anything (use as the last, fallback branch) |

Position and villain conditions accept comma-separated lists, e.g. `CO, BTN` or `LAG, Maniac`.
Children are checked left to right and the **first** match wins, so put `any` branches last.

## Files

- `index.html` – page layout
- `styles.css` – styling
- `poker.js` – poker logic (positions, playstyles, hand/range parsing, sample chart)
- `app.js` – rendering, editing, play mode, save/load
