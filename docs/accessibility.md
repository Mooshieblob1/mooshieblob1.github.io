# Accessibility

How this site supports keyboard users, screen readers, and WCAG-oriented practices.

## Implemented features

### Layout and navigation (`src/layouts/BaseLayout.astro`)

- Skip-to-main link (visible on focus)
- Global focus-visible styles (`#ffd23e` outline)
- Semantic landmarks: `<main>`, `<nav>`, `<footer>`
- `.sr-only` utility for screen-reader-only text
- Mobile navigation links sized to at least 44px height

### Home profile (`src/pages/index.astro`, `src/components/RainEffect.vue`)

- `RainEffect.vue` includes a keyboard-focusable Pause/Resume rain button with a steady width and 44px mobile touch height
- `prefers-reduced-motion` pauses rain automatically and disables motion transitions
- Full clickable `.project-feature` card implemented as a single `<a>` without nested interactive controls
- Social links region labeled with `aria-label="Social links"`

### Submit form (`src/pages/submit.astro`)

- Honeypot field with `aria-hidden="true"` and `tabindex="-1"`
- Associated `<label>` for the prompt field
- Portaled `<InfoTip />` (`src/components/ui/InfoTip.vue`) with `aria-expanded`, `aria-describedby`, and Escape key dismissal

### Image gallery (`src/components/ImageGallery.vue`)

- Loading state uses layout-matched `<Skeleton />` geometry inside `role="status"` (`aria-label="Loading images"`)
- Grid items: full clickable `<button>` tiles with descriptive `aria-label` and keyboard activation (Enter/Space)
- Modal viewer: native `<dialog>` (`aria-label="Enlarged image"`) with Escape to close, arrow-key navigation, and focus restoration to the triggering element
- Shared `<Spinner />` status indicator overlaid cleanly over the steady-height media frame
- Portaled `<InfoTip />` inside `<dialog>` renders via `popover="manual"` and intercepts Escape in capture phase before closing the viewer
- Close button (`44x44px`) with `aria-label="Close image"`

### Global UX and CLS

- All `<img>` elements include explicit intrinsic `width` and `height` attributes (and CSS `aspect-ratio` where scaled)
- Counters use `font-variant-numeric: tabular-nums`
- Text selection enabled on readable content

## Manual testing

1. **Keyboard** - Tab through nav, tooltips, project card, gallery, modal viewer, and form; verify focus rings, Escape priority, and skip link.
2. **Screen reader** - NVDA, JAWS, or VoiceOver; verify link names, tooltip announcements, and loading status regions.
3. **Automated** - Run `pnpm test` (`tests/ui-audit.test.mjs`) and inspect with axe DevTools, WAVE, or Lighthouse.

## Future improvements

- Verify color contrast meets WCAG AA (4.5:1 for body text) across every state
- Accessible inline validation summary if client-side form checks are added

## Resources

- [WCAG 2.1 Quick Reference](https://www.w3.org/WAI/WCAG21/quickref/)
- [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [WebAIM](https://webaim.org/)
