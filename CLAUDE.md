# CLAUDE.md

This file provides guidance when working in this repository.

## GitHub and commits

Never add Cursor, Copilot, or other AI-tool branding to PRs, merge messages, commit messages, release notes, or issue comments (e.g. "Made with Cursor"). Write in plain project voice with no tool attribution.

## Commands

- **Dev server:** `pnpm dev`
- **Tests:** `pnpm test`
- **Build:** `pnpm build` (static output to `dist/` plus self-contained Worker)
- **Preview:** `pnpm preview`
- **Type check:** `npx tsc -p tsconfig.json --noEmit`
- **Format:** `pnpm prettier --write .`
- **Format check:** `pnpm prettier --check .`
- **Package manager:** pnpm (v9), Node 20+ (.nvmrc says 20, CI uses 22)

## Architecture

**Astro 5 static site** with **Vue 3** components for interactivity and **Tailwind CSS** for styling. Deployed to Cloudflare Pages at mooshieblob.com.

### Rendering Model

Astro pages and layouts are server-rendered at build time. Vue components use `client:load` for client-side hydration (partial hydration). Vue components run both during SSR and in the browser, so keep browser-only DOM APIs (such as `window`, `document`, and `<Teleport>`) inside `onMounted` or client-mounted guards.

### Key Directories

- `src/pages/` - File-based routing (`index`, `images`, `about`, `submit`)
- `src/layouts/BaseLayout.astro` - Shared page shell, navigation, footer, and metadata
- `src/components/` - `RainEffect.vue`, `ImageGallery.vue`, `SecurityHead.astro`
- `src/components/ui/` - Shared UI primitives: `Spinner.vue`, `Skeleton.vue`, and `InfoTip.vue`
- `src/lib/` - Client-side helpers (`gallery.mjs`, `media.mjs`, `rain-collision.mjs`)
- `server/` - Cloudflare Worker and API handlers (`gallery-api.mjs`, `media-api.mjs`, `worker.mjs`)
- `src/styles/` - Global CSS (`style.css`)
- `docs/` - Supplementary docs (e.g. `accessibility.md`)

### External Services

- **Image data and media proxy:** Fetched at runtime through same-origin Worker endpoints (`/api/images` and `/api/media/...`) in `ImageGallery.vue`
- **Form submissions:** FormSubmit.co service (`submit.astro`)

### Visual Effects System

The home page pairs `RainEffect.vue` (layered canvas rain with alpha-mask collision against the Blob logo and ratgirl artwork, desktop pointer deflection, pause control, and `prefers-reduced-motion` support) with standard Astro View Transitions (`@view-transition { navigation: auto; }`).

### Design Tokens

- Background: `#0a1021` (`--bg`)
- Surface: `#101a30` (`--surface`)
- Text: `#f5f6fb` (`--text`)
- Muted text: `#a3adc2` (`--muted`)
- Accent: `#ffd23e` (`--yellow`), `#408df1` (`--blue`)
- Border: `#283146` (`--border`)
- Font: `'Trebuchet MS', Arial, sans-serif`

## UI & Design Language Rules

All UI work must follow these rules:

1. **No colored left borders on containers.** Never add accent `border-l-*` or `border-left` bars on cards, alerts, callouts, headers, or list containers; use plain rounded containers or hairline horizontal dividers (`border-bottom`). Reserve left indicators strictly for active selection items inside lists or navigation menus.
2. **Show, don't tell.** Avoid explanatory `<p>` captions, helper lines under controls, obvious modal subtitles, and descriptive subtitles under names. Move helpful context into `<InfoTip />` (`src/components/ui/InfoTip.vue`), which portals to `document.body` or the nearest `<dialog>` via `popover="manual"`.
3. **Never nest or stack modals.** Replace nested modals or stacked drawers with in-place drill-downs, a single stepped flow, or mutually exclusive overlays.
4. **Write plain, direct copy.** Avoid marketing fluff, filler paragraphs, robotic phrasing, and em dashes. Use short, direct labels and status text.
5. **Cut unnecessary chrome.** Avoid double outer bezels, nested bordered cards inside panels, duplicate CTAs, and inline rows of 5+ action buttons. Separate stacked sections inside panels with hairline borders (`border-bottom`) and move secondary row actions into an overflow menu.
6. **Reserve badges for exceptions only.** Keep pill badges for rare status or warning signals; render routine metadata as muted inline text separated by `·`.
7. **Prevent layout shift (CLS = 0).** Declare explicit `width` and `height` (or fixed `aspect-ratio`) on all images and media frames (`bloblogo.webp`: `979x729`, `raingirl.webp`: `1280x1856`). Use `.tabular-nums` on counters and metrics, overlay loading indicators instead of pushing layout, keep conditional controls in steady slots, and never hide above-the-fold hero content behind scroll-reveal gates.
8. **Make full rows and cards clickable.** Wrap full cards in `<a>` or make full row buttons clickable (`Enter`/`Space` + hover feedback) rather than forcing clicks onto tiny inner links, without nesting interactive elements.
9. **Stick to proven app patterns.** Use native `<dialog>`, portaled `<InfoTip />`, overflow menus, and segmented controls instead of bespoke widgets.
10. **Use one loading system.** Use `<Spinner />` (`src/components/ui/Spinner.vue`) for inline/overlay activity and `<Skeleton />` (`src/components/ui/Skeleton.vue`) for layout-matched placeholders. Never add ad-hoc CSS spinners, unicode spinners, or bare `"Loading..."` strings.

## CI/CD

Cloudflare Pages builds and deploys from the repo (`pnpm build`, output `dist/`). GitHub Actions (`.github/workflows/ci.yml`) runs the same build on push/PR for verification. Security headers live in `public/_headers`.
