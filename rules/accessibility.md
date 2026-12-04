---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/*.tsx"
  - "**/*.jsx"
  - "**/components/**"
  - "**/app/**"
---

# Accessibility Standards (WCAG 2.1 AA)

## Non-Negotiable Baseline

All frontend work must meet WCAG 2.1 AA. This is the legal minimum in most jurisdictions and the ethical baseline. Level AAA is the target for high-traffic or public-sector products.

## Semantic HTML First

- Use the right HTML element for the job — a button is `<button>`, not a `<div onClick>`.
- Headings must form a logical outline: one `<h1>` per page, `<h2>` for sections, never skip levels.
- Use landmark roles: `<header>`, `<main>`, `<nav>`, `<aside>`, `<footer>` — not `<div id="header">`.
- Form inputs must have a `<label>` with matching `for`/`id` — never rely on placeholder text as a label.
- Tables must have `<th scope="col|row">` headers — never use tables for layout.

## Images & Media

- Every `<img>` needs `alt` text that describes the content, not the filename.
- Decorative images: `alt=""` (empty string) so screen readers skip them.
- Complex images (charts, infographics): provide a text description in the page or via `aria-describedby`.
- Videos must have captions. Audio must have transcripts.
- Never use color as the only means to convey information — add icons, labels, or patterns.

## Color & Contrast

- Text contrast ratio must be ≥ 4.5:1 against background (normal text) and ≥ 3:1 (large text, UI components).
- Never rely solely on color to indicate state (error, success, active). Add icons or labels.
- Focus indicators must be visible and have ≥ 3:1 contrast against adjacent colors — never `outline: none` without a custom replacement.
- Test with grayscale filter to ensure the UI works without color distinction.

## Keyboard Navigation

- Every interactive element must be reachable and operable via keyboard alone.
- Tab order must follow the visual reading order — never use `tabindex > 0` (breaks natural flow).
- Custom widgets (dropdowns, modals, date pickers) must implement the ARIA Authoring Practices patterns.
- Modals must trap focus while open and return focus to the trigger on close.
- Keyboard shortcuts must not conflict with browser or OS shortcuts.

## ARIA (use sparingly)

- ARIA is the last resort — native HTML semantics are always preferred.
- Never use ARIA to override correct semantics. `aria-label` supplements, it doesn't replace.
- Required ARIA patterns:
  - Dynamic content updates: `aria-live="polite"` (non-urgent) or `aria-live="assertive"` (errors).
  - Loading states: `aria-busy="true"` on the container being updated.
  - Expanded/collapsed: `aria-expanded="true|false"` on the trigger.
  - Required fields: `aria-required="true"` or `required` attribute.
  - Error messages: `aria-describedby` linking input to error text; `aria-invalid="true"` on the input.
- Never add `role="presentation"` or `aria-hidden="true"` to focusable elements.

## Forms

- Every form field must have a visible label — not just a placeholder (placeholders disappear on focus).
- Error messages must be: visible, in text (not just color), associated with the field via `aria-describedby`.
- Group related fields with `<fieldset>` and `<legend>`.
- After form submission failure, move focus to the first error or to an error summary at the top.
- Success messages must be announced to screen readers via `aria-live`.

## Motion & Animation

- Respect `prefers-reduced-motion`:
  ```css
  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      transition-duration: 0.01ms !important;
    }
  }
  ```
- Never use animations that flash more than 3 times per second (seizure risk).
- Auto-playing media must have controls and must not auto-play with sound.

## React / Component Library

- Use `@radix-ui` or `shadcn/ui` primitives — they implement ARIA patterns correctly out of the box.
- Never build a custom dropdown, modal, tooltip, or date picker without consulting the ARIA Authoring Practices Guide.
- `<button>` for actions, `<a href>` for navigation — never swap them.
- Icon-only buttons must have `aria-label` or a visually hidden `<span>`.
- Use `sr-only` (Tailwind) for text that should be announced but not visible.

## React Native / Mobile

- Use `accessibilityLabel` on every interactive element that lacks descriptive text.
- `accessibilityRole`: set `button`, `link`, `header`, `image`, `text` appropriately.
- `accessibilityState`: `{ disabled, selected, checked, expanded }` must reflect visual state.
- Test with VoiceOver (iOS) and TalkBack (Android) before shipping any new screen.
- Minimum touch target: 44×44 points (iOS) / 48×48dp (Android). Use `hitSlop` if the element is smaller.

## Testing

- Run `axe-core` or `jest-axe` in CI — automated checks catch ~30% of issues.
- Manual keyboard-only test every new UI before shipping.
- Screen reader test (NVDA + Chrome on Windows, VoiceOver + Safari on Mac) for complex components.
- Automated contrast check with Lighthouse — score must be 100 on accessibility audit for new pages.
