import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

function listFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) results.push(...listFiles(full));
    else results.push(full);
  }
  return results;
}

const srcFiles = listFiles(join(root, 'src'));

test('no colored left borders on containers anywhere in src/', () => {
  for (const file of srcFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\bborder-l-/, `Found border-l-* in ${file}`);
    assert.doesNotMatch(content, /\bborder-left\s*:/, `Found border-left in ${file}`);
  }
});

test('no em dashes in UI source or docs', () => {
  const targets = [
    ...srcFiles,
    join(root, 'CLAUDE.md'),
    join(root, 'README.md'),
    join(root, 'docs', 'accessibility.md'),
  ];
  for (const file of targets) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\u2014/, `Found em dash in ${file}`);
  }
});

test('shared UI primitives exist, respect reduced motion, and InfoTip portals safely', () => {
  const spinnerPath = join(root, 'src', 'components', 'ui', 'Spinner.vue');
  const skeletonPath = join(root, 'src', 'components', 'ui', 'Skeleton.vue');
  const infoTipPath = join(root, 'src', 'components', 'ui', 'InfoTip.vue');

  for (const path of [spinnerPath, skeletonPath, infoTipPath]) {
    assert.equal(existsSync(path), true, `Missing shared primitive ${path}`);
    const content = readFileSync(path, 'utf8');
    assert.match(content, /prefers-reduced-motion/, `Missing reduced-motion handling in ${path}`);
  }

  const infoTip = readFileSync(infoTipPath, 'utf8');
  assert.match(infoTip, /<Teleport\b/);
  assert.match(infoTip, /role="tooltip"/);
  assert.match(infoTip, /Escape/);
  assert.doesNotMatch(infoTip, /v-html|innerHTML/);
});

test('no ad-hoc spinners, unicode spinners, or bare loading strings in src/', () => {
  for (const file of srcFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /gallery-spinner/, `Found ad-hoc gallery-spinner in ${file}`);
    assert.doesNotMatch(content, /\banimate-spin\b/, `Found animate-spin in ${file}`);
    assert.doesNotMatch(content, /\u27f3/, `Found unicode spinner in ${file}`);
    assert.doesNotMatch(content, /Loading(?:\.\.\.|\u2026)/, `Found bare loading text in ${file}`);
  }
});

test('every <img> declares width and height with verified intrinsic artwork dimensions', () => {
  const files = [
    ...listFiles(join(root, 'src', 'layouts')),
    ...listFiles(join(root, 'src', 'pages')),
    join(root, 'src', 'components', 'ImageGallery.vue'),
  ];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const tags = content.match(/<img\b[^>]*>/g) || [];
    for (const tag of tags) {
      assert.match(tag, /\b:?width=/, `Missing width attribute on <img> in ${file}: ${tag}`);
      assert.match(tag, /\b:?height=/, `Missing height attribute on <img> in ${file}: ${tag}`);
      if (tag.includes('raingirl.webp')) {
        assert.match(tag, /\bwidth="1280"/, `Wrong raingirl width in ${file}: ${tag}`);
        assert.match(tag, /\bheight="1856"/, `Wrong raingirl height in ${file}: ${tag}`);
      }
      if (tag.includes('bloblogo.webp')) {
        assert.match(tag, /\bwidth="979"/, `Wrong bloblogo width in ${file}: ${tag}`);
        assert.match(tag, /\bheight="729"/, `Wrong bloblogo height in ${file}: ${tag}`);
      }
    }
  }
});

test('project feature card on home page is a full clickable link without nested interactive controls', () => {
  const indexHtml = readFileSync(join(root, 'src', 'pages', 'index.astro'), 'utf8');
  const match = indexHtml.match(/<a\s+class="project-feature"[\s\S]*?<\/a>/);
  assert.ok(match, 'Expected <a class="project-feature"> in src/pages/index.astro');
  assert.doesNotMatch(match[0], /<button\b/, 'Found nested <button> inside .project-feature link');
  assert.doesNotMatch(match[0].slice(2), /<a\b/, 'Found nested <a> inside .project-feature link');
});

test('gallery uses tabular-nums and submit uses InfoTip without nested bordered boxes', () => {
  const gallery = readFileSync(join(root, 'src', 'components', 'ImageGallery.vue'), 'utf8');
  assert.match(gallery, /tabular-nums/);
  assert.match(gallery, /<Skeleton\b/);
  assert.match(gallery, /<Spinner\b/);
  assert.match(gallery, /<InfoTip\b/);
  assert.doesNotMatch(gallery, /viewer-hint/);

  const submit = readFileSync(join(root, 'src', 'pages', 'submit.astro'), 'utf8');
  assert.match(submit, /<InfoTip\b/);
  assert.doesNotMatch(submit, /field-hint/);

  const css = readFileSync(join(root, 'src', 'styles', 'style.css'), 'utf8');
  const issuesRule = css.match(/\.issues-notice\s*\{[^}]*\}/);
  assert.ok(issuesRule, 'Expected .issues-notice rule in style.css');
  assert.match(issuesRule[0], /border-bottom\s*:/);
  assert.doesNotMatch(issuesRule[0], /\bborder\s*:/);
});

test('dead legacy components and stores have been removed', () => {
  const removed = [
    'src/components/BlobLogo.vue',
    'src/components/CursorFollower.vue',
    'src/components/GravityGrid.vue',
    'src/components/SocialLinks.vue',
    'src/components/SplashScreen.vue',
    'src/layouts/NoRainLayout.astro',
    'src/stores/cursor.ts',
    'src/stores/splash.ts',
  ];
  for (const rel of removed) {
    assert.equal(existsSync(join(root, rel)), false, `Legacy file still exists: ${rel}`);
  }
});

test('gallery preloads feed, prioritizes above-the-fold tiles, and renders blurred preview', () => {
  const imagesPage = readFileSync(join(root, 'src', 'pages', 'images.astro'), 'utf8');
  assert.match(imagesPage, /rel="preload"[^>]*href="\/api\/images\?rating=g"[^>]*as="fetch"/);

  const gallery = readFileSync(join(root, 'src', 'components', 'ImageGallery.vue'), 'utf8');
  assert.match(gallery, /:fetchpriority=/);
  assert.match(gallery, /:loading="entry\.index < columnCount \* 2 \? 'eager' : 'lazy'"/);
  assert.match(gallery, /viewer-preview/);
  assert.match(gallery, /'--img-w'/);
  assert.match(gallery, /'--img-h'/);
  assert.match(gallery, /\.image-dialog\s*\{[^}]*width:\s*fit-content/);
  assert.match(gallery, /\.viewer-preview,\s*\.viewer-full\s*\{[^}]*position:\s*absolute[^}]*inset:\s*0/s);
});

test('security invariants hold across src/', () => {
  for (const file of srcFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\b(?:v-html|innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/, `Unsafe DOM sink in ${file}`);
    assert.doesNotMatch(content, /\b(?:alert|confirm|prompt)\s*\(/, `Native dialog call in ${file}`);
    const blankTargets = content.match(/<a\b[^>]*target="_blank"[^>]*>/g) || [];
    for (const tag of blankTargets) {
      assert.match(tag, /rel="noopener noreferrer"/, `Missing rel="noopener noreferrer" on _blank link in ${file}: ${tag}`);
    }
  }
});
