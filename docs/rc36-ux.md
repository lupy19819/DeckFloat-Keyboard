# RC36 UX iteration (development candidate)

Base: RC35 e82e7c4247d1c2a3f312b88419855b0e50c44cb5. Preserve HID/evdev/Steam/browser routing, native fallback, nine-position mapping, language resources and semantic-menu capture. This pass is presentation-first; simultaneous LT/RT semantics deliberately remain unchanged until dedicated temporal tests exist.

- Separate mode, composition, preview, and left/right action headings.
- Strong filled selection, visibly disabled/empty positions, persistent center candidate treatment and 150 ms acknowledgement for stable direct selections/code strokes.
- Show top English prediction while exact-letter menu is active; expose L3 JKL and state-dependent action hints.
- Use existing key opacity variable, preserve resize/avoidance and touch switch.
- Browser assertions for selected/primary states, hint count, empty exact center and English preview.

Validation required: CI build/full regressions and actual controller readability/feel on handheld; VR readability not verified. No release until checks pass.
