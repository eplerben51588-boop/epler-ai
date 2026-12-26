# EPLER AI Android accessibility audit

## Scope

This is a design-level audit of the primary Android WebView workspace using the App Design accessibility checker. It is not a substitute for testing the rendered app on the TECNO device, TalkBack, keyboard navigation, or switch access.

## Baseline findings

The initial check scored 62/100 (8 of 13 checks passed). Text and interface contrast passed WCAG AA, and body text measured 14.4 sp. The five failures were touch targets below the Android 48 x 48 dp recommendation: Send, voice input, voice playback, New chat, and quick-action chips.

## Changes

- Send button minimum height: 48 px.
- Voice input and playback buttons: minimum 48 x 48 px.
- New chat button: minimum 48 x 48 px.
- Quick-action chips: minimum 48 px high.
- Studio navigation links: 48 px minimum height.

The existing navy glass theme and cyan accent were preserved.

## Re-check

The follow-up design-level check scored 100/100 (14 of 14 checks passed). All sampled color pairs passed WCAG AA, body text passed the 14 sp recommendation, and all six sampled interactive target types met 48 x 48 dp or larger.

## Remaining validation

- Verify actual rendered touch bounds on the TECNO Camon 50 Ultra.
- Test TalkBack labels and focus order.
- Test keyboard and switch-access navigation.
- Re-run the Android emulator smoke test after the CI startup hardening change.
