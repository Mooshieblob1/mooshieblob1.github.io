import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMediaRequest } from '../server/media-api.mjs';
import { normalizePost } from '../src/lib/gallery.mjs';

const hash = 'b9a3dbf3505097135da1bbf68d6a75a9';
const path = `/720x720/b9/a3/${hash}.webp`;
const origin = 'https://cdn.aibooru.download';
const request = (suffix = path, options) => new Request(`https://blob.example/api/media/v2${suffix}`, options);
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0AAAAABJRU5ErkJggg==', 'base64'));

test('all thumbnail and modal candidates use same-origin media delivery', () => {
  const post = normalizePost({ id: 176191, rating: 'g', file_url: `${origin}/original/b9/a3/${hash}.png`,
    large_file_url: `${origin}/sample/b9/a3/sample-${hash}.jpg`,
    media_asset: { variants: [{ type: '720x720', width: 720, url: origin + path }] } });
  assert.equal(post.thumbnailUrls[0], '/api/media/v2' + path);
  assert.equal(post.fullUrls[0], `/api/media/v2/original/b9/a3/${hash}.png`);
  assert.ok([...post.thumbnailUrls, ...post.fullUrls].every(url => url.startsWith('/api/media/v2/')));
  assert.equal(post.postUrl, 'https://aibooru.online/posts/176191');
});

test('AIbooru file_key media paths normalize to same-origin and stream verified bytes', async () => {
  const fileKey = 'Ydl4ZZI4qxPG';
  const post = normalizePost({
    id: 187476,
    rating: 'g',
    file_url: `${origin}/original/${fileKey}.png`,
    large_file_url: `${origin}/sample/${fileKey}.jpg`,
    preview_file_url: `${origin}/180x180/${fileKey}.jpg`,
    media_asset: {
      file_key: fileKey,
      variants: [
        { type: '180x180', width: 140, height: 180, file_ext: 'jpg', url: `${origin}/180x180/${fileKey}.jpg` },
        { type: '720x720', width: 560, height: 720, file_ext: 'webp', url: `${origin}/720x720/${fileKey}.webp` },
        { type: 'original', width: 896, height: 1152, file_ext: 'png', url: `${origin}/original/${fileKey}.png` },
      ],
    },
  });
  assert.equal(post.thumbnailUrls[0], `/api/media/v2/720x720/${fileKey}.webp`);
  assert.equal(post.fullUrls[0], `/api/media/v2/original/${fileKey}.png`);

  const response = await handleMediaRequest(request(`/720x720/${fileKey}.webp`), {
    fetcher: async (url, options) => {
      assert.equal(url, `${origin}/720x720/${fileKey}.webp`);
      assert.equal(options.redirect, 'manual');
      return new Response(png, { headers: { 'Content-Type': 'image/png' } });
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png);
});

test('media route streams verified bytes even with a generic upstream MIME type', async () => {
  const response = await handleMediaRequest(request(path, { headers: { Cookie: 'private', Authorization: 'secret' } }), {
    fetcher: async (url, options) => {
      assert.equal(url, origin + path);
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers.Cookie, undefined);
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.headers.Referer, undefined);
      return new Response(new ReadableStream({ start(controller) {
        controller.enqueue(png.slice(0, 3)); controller.enqueue(png.slice(3, 15));
        controller.enqueue(png.slice(15)); controller.close();
      } }), { headers: { 'Content-Type': 'application/octet-stream', 'Set-Cookie': 'upstream' } });
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('cache-control'), 'public, max-age=604800, s-maxage=604800, immutable');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), png);
});

test('HTML errors, forged image MIME types and redirects never become cached images', async () => {
  for (const upstream of [
    new Response('<html>Unavailable</html>', { status: 403 }),
    new Response('<html>Unavailable</html>', { headers: { 'Content-Type': 'image/webp' } }),
    new Response(null, { status: 302, headers: { Location: 'https://untrusted.example/' } }),
  ]) {
    const response = await handleMediaRequest(request(), {
      fetcher: async () => upstream,
      cache: { match: async () => null, put: () => assert.fail('Invalid image was cached') },
      context: { waitUntil: () => assert.fail('Invalid image was cached') },
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /application\/json/);
  }
});

test('visitor-supplied destinations and invalid paths cannot trigger upstream requests', async () => {
  const fetcher = () => assert.fail('Invalid target was fetched');
  for (const suffix of [
    '?url=https://untrusted.example/image.png', path + '?url=https://untrusted.example',
    '//untrusted.example/image.png', '/original/00/00/' + hash + '.png',
    '/720x720/b9/a3/' + hash + '.svg', '/%2e%2e/secrets.png',
    '/original/short.png', '/original/Ydl4ZZI4qxPG.svg',
    '/original/Ydl4ZZI4qxPG.mp4', '/original/../Ydl4ZZI4qxPG.png',
    '/unknown/Ydl4ZZI4qxPG.png',
  ]) assert.equal((await handleMediaRequest(request(suffix), { fetcher })).status, 400);
  assert.equal((await handleMediaRequest(request(path, { method: 'POST' }), { fetcher })).status, 405);
});

test('verified images are cached and HEAD can reuse them without a CDN request', async () => {
  const pending = [];
  let saved;
  const cache = { match: async () => saved?.clone(), put: async (key, value) => {
    assert.equal(key.url, `https://blob.example/api/media/v2${path}`);
    saved = new Response(await value.arrayBuffer(), value);
  } };
  const response = await handleMediaRequest(request(), {
    fetcher: async () => new Response(png, { headers: { 'Content-Length': String(png.byteLength) } }),
    cache,
    context: { waitUntil: promise => pending.push(promise) },
  });
  assert.equal(response.headers.get('content-length'), String(png.byteLength));
  await response.arrayBuffer();
  await Promise.all(pending);
  const head = await handleMediaRequest(request(path, { method: 'HEAD' }), {
    cache, fetcher: () => assert.fail('Cache hit fetched upstream'),
  });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'image/png');
  assert.equal(head.headers.get('content-length'), String(png.byteLength));
  assert.equal(await head.text(), '');

  const legacy = await handleMediaRequest(new Request(`https://blob.example/api/media${path}`), {
    cache, fetcher: () => assert.fail('Legacy prefix missed v2 cache'),
  });
  assert.equal(legacy.status, 200);
  assert.deepEqual(new Uint8Array(await legacy.arrayBuffer()), png);
});

test('large (>10 MB) or unknown-length images stream without caching via clone()', async () => {
  const pending = [];
  const cache = {
    match: async () => null,
    put: () => assert.fail('Unexpected cache.put() on uncacheable or oversized stream'),
  };
  const chunked = await handleMediaRequest(request(), {
    fetcher: async () => new Response(png),
    cache,
    context: { waitUntil: promise => pending.push(promise) },
  });
  assert.equal(chunked.status, 200);
  assert.equal(chunked.headers.get('content-length'), null);
  assert.deepEqual(new Uint8Array(await chunked.arrayBuffer()), png);
  await Promise.all(pending);

  const overCapLength = 15087224;
  const bigHeaderStream = new ReadableStream({
    start(controller) {
      controller.enqueue(png.slice(0, 16));
      controller.enqueue(png.slice(16));
      controller.close();
    },
  });
  const big = await handleMediaRequest(request(), {
    fetcher: async () => new Response(bigHeaderStream, { headers: { 'Content-Length': String(overCapLength) } }),
    cache,
    context: { waitUntil: promise => pending.push(promise) },
  });
  assert.equal(big.status, 200);
  assert.equal(big.headers.get('content-length'), String(overCapLength));
  assert.deepEqual(new Uint8Array(await big.arrayBuffer()), png);
  await Promise.all(pending);
});

test('truncated upstream payload detected during prefix read is rejected and never cached', async () => {
  const shortPng = png.slice(0, 20);
  const response = await handleMediaRequest(request(), {
    fetcher: async () => new Response(shortPng, { headers: { 'Content-Length': String(png.byteLength) } }),
    cache: { match: async () => null, put: () => assert.fail('Truncated image was cached') },
    context: { waitUntil: () => assert.fail('Truncated image was cached') },
  });
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('upstream timeout returns 504 with upstream-timeout header', async () => {
  const response = await handleMediaRequest(request(), {
    fetcher: async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); },
  });
  assert.equal(response.status, 504);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-gallery-failure'), 'upstream-timeout');
});
