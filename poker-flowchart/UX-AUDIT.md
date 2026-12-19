# Focus mode audit: where a lazy player gets stuck

Version 2.2.0, starter charts. Standard: someone who wants to tap as little as possible and never think.

## How it was tested

- **Logic sweep** (`tests/audit/logic-sweep.mjs`): every preflop spot when it folds to you (24,336: seat × 169 hands
  × villain × two stacks), every spot facing an open (1,521), and 6,000 random hands on each of flop, turn and river.
- **14 scripted hands on a phone-sized screen** (`tests/audit/focus-hands.cjs`, iPhone 13 size), logging every screen,
  question, tap and play.

Rerun: `npm run build`, then `node tests/audit/logic-sweep.mjs "$PWD"` and
`node scripts/serve.mjs dist 8080 & node tests/audit/focus-hands.cjs <output-folder> http://127.0.0.1:8080/`.

## Tap counts

| Hand | Taps |
|---|---|
| Fold preflop | 5, plus 1 for Next hand |
| Preflop play only | 5 to 6 |
| Through the flop | 13 to 16 |
| Through the river | 21 to 22 |

## A. Wrong or missing advice

1. **Flop, wet board, top pair or overpair, in position.** Against a Calling Station, Fish or Unknown the app shows
   "No branch fits this hand" and the hand cannot continue (hands H, I, J; 57 of 6,000 random flops). Against a Nit,
   Rock, TAG, LAG or Maniac it skips the "Bet 66%" play and shows the answer to a check-raise that never happened,
   for example "Fold one pair" (394 of 20,000 random flops). Cause: the two check-raise boxes branch on villain type
   instead of on the action.
2. **Turn: a pair below top pair is called "Nothing: Check, give up".** 4,785 of 20,000 random turns (middle pair,
   bottom pair, underpair). Seen in hands A and K. The turn section has no weak-pair branch.
3. **The villain from an earlier hand is applied silently.** After one hand against a Calling Station, the next 12
   hands used "vs Calling Station" although the opponent changed each time. In hand D a Maniac shoved and the advice
   came from the Calling Station line.
4. **Advice that makes you read a range.** "Villain reraises" shows "4-bet QQ+, AK; call JJ-99, AQs in position;
   fold the rest" to someone holding KQ suited (hand C); "Villain goes all-in" shows "Call QQ+, AK; fold the rest" to
   someone holding QQ (hand D). The app knows the cards. 21 preflop and 7 postflop plays contain "or", ";" or "if".
5. **Calling a raise preflop continues into the wrong plan.** In hands F and G hero called an open, and the flop
   advice came from the chart for the preflop raiser ("I raised preflop").

## B. Does not advance on its own, or costs extra taps

6. **"Villain calls" leads to a screen that only says "See the flop"** with one button, "Deal the flop". One wasted
   tap in every hand that sees a flop.
7. **"Are you in position?" is asked on every flop**, including on the Button (always in position) and in the Small
   Blind (always out of position). Hands A, H, K.
8. **No undo on the card screens.** After one wrong rank, Back jumps to "Your position?", so the position and the
   cards have to be entered again.
9. **Seat buttons are "Early / Middle / CO / BTN / SB".** There is no UTG or HJ button; a Hijack player has to know
   to tap "Middle", and the top bar then says "MP" (hands B, E, L).
10. **Changing the villain takes three taps** (chip, type, Done) and restarts the hand.

## C. Situations with no button

11. **A villain limps** in front of you (hand M): only "folds to you" and "villain opens" exist.
12. **A villain raises, or bets into you, after the flop.** 19 of 21 postflop betting plays have no villain reaction
    at all; the other two only cover a check-raise on a wet flop. Nothing on the turn or river.
13. **Hero in the Big Blind, more than one opponent, 3-bet pots after the flop**, and being 4-bet after a 3-bet
    (covered only against a Maniac).

## What held up

- Preflop: zero dead ends in 24,336 folds-to-you spots and 1,521 facing-an-open spots.
- Turn and river: zero dead ends in 6,000 random hands each.
- Every card screen moves on by itself after the last card. In/out of position is remembered for the turn and river.
  Next hand returns to the preflop chart. No text was cut off and there were no errors.
