# Shared client design audit

## Direction

- **Product:** Orbyte brings friends together in conversations and communities.
- **Character:** Conversational, quick, quietly distinctive.
- **World:** A late-night chat room; graphite surfaces with a clear blue signal.
- **Moments:** Real messages, community art, and shared media carry the color.
- **Signature:** The small orbit mark appears beside Orbyte identity, not as background decoration.

## Audit: sign-in and create-account screens

- The hero used a blue-violet gradient, oversized translucent orb, and decorative chat bubbles; these did not show real product content.
- The same greeting and sign-in message repeated in the hero and form card.
- The brand label was uppercase and widely tracked, while the headline and action used unnecessarily heavy weights.
- The segmented control, card, inputs, and submit action all used large pill-like radii and bright glass borders.
- The screen mixed a pale background, white cards, lavender text, and blue-purple surfaces instead of a compact neutral ramp and one accent.
- Inputs and the action used non-uniform heights and spacing; account creation also had a full-pill birthday field.

## Changes

- **Spacing:** Put the auth form on a 4px rhythm, with 48px controls, 16px section gaps, and one 20px form-card inset.
- **Color:** Replaced the gradient and pale card surfaces with graphite steps, quiet borders, and Orbyte blue for the primary action.
- **Icons and visuals:** Removed the decorative bubbles and orb so no fake interface element competes with the actual form.
- **Copy:** Removed the duplicate greeting; the page title names the task and supporting text says what account detail is needed.
- **Type:** Lowered weights and removed tracked uppercase branding.
- **Layout and components:** Login and signup now share the same form width, segmented control, card, input, and button rules on iOS, Android, and web.
- **Details:** Kept a consistent 9px control radius and 16px card radius; error and validation states use muted semantic red.
- **Motion and visuals:** No ambient animation or decorative backdrop was added; the form remains the focus.

These design-audit principles are adapted from [Unslop](https://github.com/heydamir/unslop), by Damir Sokolovsky, under CC BY 4.0.
