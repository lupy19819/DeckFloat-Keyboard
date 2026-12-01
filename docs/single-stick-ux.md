# One-stick + D-pad controller UX: implementation contract (phase 1)

Baseline: RC35 hardware sources; develop 456b969c1d34843e66d21a4b7dc30541a06be696 visual iteration passed CI. Keep existing release and input transport untouched. The pure intent/navigation policy is now wired into the controller view; full browser/packaging validation is still required before release.

## Interaction
- L stick + LT: T9 codes, unchanged nine positions. D-pad horizontal: word focus. Vertical: pinyin focus, A applies disambiguation (does not commit a word); subsequent A commits selected word. No pinyin in English.
- A accepts current visible focus; no composition means no submission. B deletes one code, undoes a locked spelling, or deletes text when no composition. In explicit expanded candidate/menu overlays B returns without deleting. Candidate preview focus alone is not an overlay.
- X toggles allowed language when no composition; English-only profile toggles T9/ABC. No silent commit, loss or language change during composition.
- Y opens persistent number/symbol/ABC character layout (D-pad grid, A inserts, B deletes, Y returns). All digits including 0 reachable without special chord. If English composition active, Y opens exact-letter refinement; A appends literal constraints to sequence, B removes last element, Y preserves sequence and returns; other literal tabs disabled. Chinese composition blocks Y until resolved.
- RB space: literal space when idle; in composition confirm selected word and append space only after full successful commit; never pick a different candidate silently. If spelling is focused require A first. For English prediction submit selected word plus space in one literal. For Chinese add internal selected-candidate-plus-space transaction via recipient-checked applyKey; partial Rime selection must retain remainder and not add space.
- RT enter only when no composition; never sends a message while selecting candidates. No automatic enter/replay. LB opens utility menu (paste, touch/native, language/ABC, clear composition, close; hide unsupported actions); B returns preserving text. Right stick optional, no required mapping.
- Compact candidate strip starts with top-ranked word; sequential movement keeps rank order, long-press repeat bounded; explicit More expands same ordered list with 2D navigation and page jumps. Engine page change requests must complete before selecting. On new code reset focus to first; no stale index commit. No hidden candidate selection when busy.
- Single-controller parity is separate: identical logical A/B/navigation actions mapped to available physical buttons; not yet validated on Frame left-only/Quest. No requirement to use second stick.
- Preserve current touch layout, settings locale, English mixed prediction, native paste, session isolation, Linux HID/evdev/Steam/browser routing. No new system permissions.

## Required before integration/release
1. Connect pure intent policy to view and existing frame processing; implement recipient-safe atomic confirm-space and explicit focus/generation.
2. Render compact strip, visible pinyin focus, expanded rank-preserving grid, literal layouts; validate 300x272 and 320x280 geometry and localization.
3. Browser simulation tests for first/late candidate, paging in both directions, B cancellation vs delete, all ten digits, continuous symbols, mixed English, language guard, space/enter, held button and session migration; keep RC35 hardware source tests.
4. Confirm full build/regressions, then separate release with version increment. Physical ROG and Frame UX remain unverified; don't infer fatigue/accuracy from automated tests.

## Integration note

Controller view now uses compact ordered candidates, explicit expanded navigation, A/B, X/Y and LB utilities. English `43` ranks `he, if, here, get, her, hey, help, hello, hear`; the eighth-ranked `hello` must be tested in expanded candidates rather than assumed visible in the compact strip. Exact ABC preserves 10/9/7 QWERTY rows. Physical testing is pending.
