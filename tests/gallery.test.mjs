import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePost, normalizeGallery, loadGallery, distributeMasonry } from '../src/lib/gallery.mjs';

test('classic fields work without media_asset', () => {
  const image = normalizePost({ id: 1, rating: 'g', file_url: '/original.png', large_file_url: '/sample.jpg', image_width: 800, image_height: 1200 });
  assert.equal(image.thumbnailUrls[0], 'https://aibooru.online/sample.jpg');
  assert.equal(image.fullUrls[0], 'https://aibooru.online/original.png');
  assert.equal(image.width / image.height, 2 / 3);
});
test('variants are selected by size and type, independent of array order', () => {
  const variants = [{ type: 'original', width: 2000, height: 3000, url: '/original.png' }, { type: '720x720', width: 720, height: 1080, url: '/720.webp' }, { type: '180x180', width: 180, height: 270, url: '/180.webp' }];
  const image = normalizePost({ id: 2, rating: 'g', media_asset: { variants } });
  assert.equal(image.thumbnailUrls[0], 'https://aibooru.online/720.webp');
  assert.equal(image.fullUrls[0], 'https://aibooru.online/original.png');
  assert.equal(image.height, 3000);
  assert.deepEqual(image, normalizePost({ id: 2, rating: 'g', media_asset: { variants: variants.toReversed() } }));
});
test('a single variant is sufficient for both views', () => {
  const image = normalizePost({ id: 3, rating: 'g', media_asset: { variants: [{ url: '/only.webp', width: 300, height: 400 }] } });
  assert.equal(image.thumbnailUrls[0], image.fullUrls[0]);
});
test('malformed/deleted records and unsupported media do not break the feed', () => {
  const post = { id: 1, rating: 'g', file_url: '/image.png' };
  const bad = [null, {}, { id: 2, rating: 'g', file_url: 'javascript:alert(1)' }, { id: 3, rating: 'g', file_url: '/movie.webm' }, { ...post, id: 4, is_deleted: true }];
  assert.equal(normalizeGallery([...bad, post, post]).length, 1);
  assert.deepEqual(normalizeGallery({ posts: [post] }), normalizeGallery({ data: [post] }));
  assert.deepEqual(normalizeGallery([]), []);
  assert.throws(() => normalizeGallery({ error: 'upstream failed' }), /unexpected response/);
  assert.throws(() => normalizeGallery(bad), /viewable images/);
});
test('HTTP failures and non-JSON pages produce useful errors', async () => {
  await assert.rejects(loadGallery({ fetcher: async () => new Response('Forbidden', { status: 403 }) }), /403/);
  await assert.rejects(loadGallery({ fetcher: async () => new Response('<html>Challenge</html>') }), /unreadable/);
  const result = await loadGallery({ fetcher: async () => Response.json([{ id: 9, rating: 'g', preview_file_url: '/preview.jpg' }]) });
  assert.equal(result.length, 1);
});

test('same-origin API uses the fixed artist query and handles unavailable upstream', async () => {
  const { handleGalleryRequest, UPSTREAM_URL } = await import('../server/gallery-api.mjs');
  const request = new Request('https://blob.example/api/images?url=https://untrusted.example');
  const result = await handleGalleryRequest(request, { fetcher: async url => {
    assert.equal(url, UPSTREAM_URL);
    assert.equal(new URL(url).searchParams.get('tags'), 'blob_(artist) rating:g');
    return Response.json([{ id: 10, rating: 'g', file_url: 'https://cdn.aibooru.download/a.png' }]);
  } });
  assert.equal(result.status, 200);
  assert.equal((await result.json())[0].id, 10);
  const error = await handleGalleryRequest(request, { fetcher: async () => new Response('Offline', { status: 503 }) });
  assert.equal(error.status, 502);
  assert.equal(error.headers.get('cache-control'), 'no-store');
  const invalid = await handleGalleryRequest(request, { fetcher: async () => Response.json({ unexpected: true }) });
  assert.equal(invalid.status, 502);
  const disallowed = await handleGalleryRequest(new Request(request, { method: 'POST' }));
  assert.equal(disallowed.status, 405);
});

test('only General ratings can enter the feed or modal image list', async () => {
  const { handleGalleryRequest } = await import('../server/gallery-api.mjs');
  const mixed = ['g', 's', 'q', 'e', undefined, null, 'unknown'].map((rating, i) => ({ id: i + 1, rating, file_url: '/image.png' }));
  assert.deepEqual(normalizeGallery(mixed).map(post => post.id), [1]);
  for (const post of mixed.slice(1)) assert.equal(normalizePost(post), null);
  assert.deepEqual(normalizeGallery(mixed.slice(1)), []);
  const pending = [];
  let cachedPosts;
  const response = await handleGalleryRequest(new Request('https://blob.example/api/images?rating=e'), {
    fetcher: async () => Response.json(mixed),
    cache: {
      match: async key => {
        assert.equal(new URL(key.url).searchParams.get('rating'), 'general-v1');
        return undefined;
      },
      put: async (key, value) => { cachedPosts = await value.json(); },
    },
    context: { waitUntil: promise => pending.push(promise) },
  });
  assert.deepEqual((await response.json()).map(post => post.id), [1]);
  await Promise.all(pending);
  assert.deepEqual(cachedPosts.map(post => post.rating), ['g']);
});

test('file_key posts normalize from cdn.aibooru.download and skip mp4 variants', () => {
  const posts = [
    {
      id: 187476,
      rating: 'g',
      image_width: 896,
      image_height: 1152,
      file_url: 'https://cdn.aibooru.download/original/Ydl4ZZI4qxPG.png',
      large_file_url: 'https://cdn.aibooru.download/sample/Ydl4ZZI4qxPG.jpg',
      media_asset: {
        file_key: 'Ydl4ZZI4qxPG',
        variants: [
          { type: '720x720', width: 560, height: 720, file_ext: 'webp', url: 'https://cdn.aibooru.download/720x720/Ydl4ZZI4qxPG.webp' },
          { type: 'original', width: 896, height: 1152, file_ext: 'png', url: 'https://cdn.aibooru.download/original/Ydl4ZZI4qxPG.png' },
        ],
      },
    },
    {
      id: 187477,
      rating: 'g',
      image_width: 720,
      image_height: 720,
      file_url: 'https://cdn.aibooru.download/original/jbDXnjo9Qao9.mp4',
      large_file_url: 'https://cdn.aibooru.download/sample/jbDXnjo9Qao9.jpg',
      media_asset: {
        file_key: 'jbDXnjo9Qao9',
        variants: [
          { type: '360x360', width: 360, height: 360, file_ext: 'jpg', url: 'https://cdn.aibooru.download/360x360/jbDXnjo9Qao9.jpg' },
          { type: 'original', width: 720, height: 720, file_ext: 'mp4', url: 'https://cdn.aibooru.download/original/jbDXnjo9Qao9.mp4' },
        ],
      },
    },
  ];
  const images = normalizeGallery(posts);
  assert.equal(images.length, 2);
  assert.equal(images[0].thumbnailUrls[0], '/api/media/v2/720x720/Ydl4ZZI4qxPG.webp');
  assert.equal(images[0].fullUrls[0], '/api/media/v2/original/Ydl4ZZI4qxPG.png');
  assert.equal(images[1].thumbnailUrls[0], '/api/media/v2/360x360/jbDXnjo9Qao9.jpg');
  assert.equal(images[1].fullUrls[0], '/api/media/v2/sample/jbDXnjo9Qao9.jpg');
  assert.ok(!images[1].fullUrls.some(url => url.endsWith('.mp4')));
});

test('distributeMasonry fills top row left-to-right and balances shortest columns', () => {
  const items = [
    { id: 'a', width: 100, height: 300 }, // ratio 3.0 -> col 0 (3.05)
    { id: 'b', width: 100, height: 100 }, // ratio 1.0 -> col 1 (1.05)
    { id: 'c', width: 100, height: 100 }, // ratio 1.0 -> col 2 (1.05)
    { id: 'd', width: 100, height: 100 }, // ratio 1.0 -> col 3 (1.05)
    { id: 'e', width: 100, height: 100 }, // -> col 1 (2.10)
    { id: 'f', width: 100, height: 100 }, // -> col 2 (2.10)
    { id: 'g', width: 100, height: 100 }, // -> col 3 (2.10)
    { id: 'h', width: 100, height: 100 }, // -> col 1 (3.15)
    { id: 'i', width: 100, height: 100 }, // -> col 2 (3.15)
    { id: 'j', width: 100, height: 100 }, // -> col 3 (3.15)
    { id: 'k', width: 100, height: 100 }, // -> col 0 (4.10)
  ];
  const cols = distributeMasonry(items, 4);
  assert.equal(cols.length, 4);
  assert.deepEqual(cols.map(col => col[0].item.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(cols.map(col => col.map(entry => entry.item.id)), [
    ['a', 'k'],
    ['b', 'e', 'h'],
    ['c', 'f', 'i'],
    ['d', 'g', 'j'],
  ]);
  const indexed = cols.flat().sort((x, y) => x.index - y.index);
  assert.deepEqual(indexed.map(entry => entry.index), items.map((_, i) => i));
  assert.deepEqual(indexed.map(entry => entry.item.id), items.map(item => item.id));
});

test('distributeMasonry handles empty, short, clamped, and invalid-dimension inputs', () => {
  assert.deepEqual(distributeMasonry([], 4), [[], [], [], []]);
  assert.deepEqual(
    distributeMasonry([{ id: 1, width: 1, height: 1 }, { id: 2, width: 1, height: 1 }], 4).map(col => col.map(e => e.index)),
    [[0], [1], [], []],
  );
  for (const badCount of [0, -2, NaN]) {
    const single = distributeMasonry([{ id: 1 }, { id: 2 }], badCount);
    assert.equal(single.length, 1);
    assert.deepEqual(single[0].map(e => e.index), [0, 1]);
  }
  const fallback = distributeMasonry([
    { id: 'missing' },
    { id: 'zero', width: 0, height: 500 },
    { id: 'neg', width: -10, height: 10 },
    { id: 'inf', width: Infinity, height: 10 },
    { id: 'fifth', width: 100, height: 100 },
  ], 4);
  assert.deepEqual(fallback.map(col => col.map(e => e.item.id)), [
    ['missing', 'fifth'],
    ['zero'],
    ['neg'],
    ['inf'],
  ]);
});

test('tall portrait prefers 720x720 WebP and builds compact ascending thumbnailSrcSet', () => {
  const variants = [
    { type: 'original', width: 1664, height: 2432, file_ext: 'png', url: 'https://cdn.aibooru.download/original/SA5uU62dbqSp.png' },
    { type: 'sample', width: 850, height: 1242, file_ext: 'jpg', url: 'https://cdn.aibooru.download/sample/SA5uU62dbqSp.jpg' },
    { type: '720x720', width: 493, height: 720, file_ext: 'webp', url: 'https://cdn.aibooru.download/720x720/SA5uU62dbqSp.webp' },
    { type: '360x360', width: 246, height: 360, file_ext: 'jpg', url: 'https://cdn.aibooru.download/360x360/SA5uU62dbqSp.jpg' },
    { type: '180x180', width: 123, height: 180, file_ext: 'jpg', url: 'https://cdn.aibooru.download/180x180/SA5uU62dbqSp.jpg' },
  ];
  const post = normalizePost({
    id: 137951,
    rating: 'g',
    image_width: 1664,
    image_height: 2432,
    media_asset: { variants },
  });
  assert.equal(post.thumbnailUrls[0], '/api/media/v2/720x720/SA5uU62dbqSp.webp');
  assert.equal(
    post.thumbnailSrcSet,
    '/api/media/v2/360x360/SA5uU62dbqSp.jpg 246w, /api/media/v2/720x720/SA5uU62dbqSp.webp 493w',
  );
  assert.doesNotMatch(post.thumbnailSrcSet, /sample|original|180x180/);
  assert.deepEqual(
    post,
    normalizePost({
      id: 137951,
      rating: 'g',
      image_width: 1664,
      image_height: 2432,
      media_asset: { variants: variants.toReversed() },
    }),
  );
});
