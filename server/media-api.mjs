import { MEDIA_ORIGIN, MEDIA_PREFIX, validMediaPath } from '../src/lib/media.mjs';

const MEDIA_LEGACY_PREFIX = '/api/media';
const MEDIA_MAX_CACHE_BYTES = 10 * 1024 * 1024;
const MEDIA_HEADER_TIMEOUT_MS = 20000;

const mediaError = (message, status, headers = {}) => Response.json({ error: message }, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

function parseContentLength(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function rasterType(bytes) {
  const starts = values => values.every((value, index) => bytes[index] === value);
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (starts([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (starts([255, 216, 255])) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) return 'image/avif';
  return null;
}

function createPassThroughStream(expectedLength) {
  if (expectedLength !== null && typeof globalThis.FixedLengthStream === 'function') {
    return new globalThis.FixedLengthStream(expectedLength);
  }
  if (typeof globalThis.IdentityTransformStream === 'function') {
    return new globalThis.IdentityTransformStream();
  }
  return new TransformStream();
}

// Inspect only the magic-byte prefix; hand remaining bytes off to native pipeTo.
async function inspectRaster(body, { expectedLength = null, headOnly = false } = {}) {
  const reader = body.getReader();
  const chunks = [];
  const prefix = new Uint8Array(32);
  let length = 0;
  let lastDone = false;
  try {
    while (length < prefix.length) {
      const { value, done } = await reader.read();
      if (done) {
        lastDone = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      chunks.push(value);
      const part = value.subarray(0, prefix.length - length);
      prefix.set(part, length);
      length += part.length;
    }
    const type = rasterType(prefix.subarray(0, length));
    if (!type) {
      await reader.cancel();
      return null;
    }
    if (headOnly) {
      await reader.cancel();
      return { type, body: null, pump: null };
    }
    reader.releaseLock();
    if (lastDone) {
      let totalRead = 0;
      for (const chunk of chunks) totalRead += chunk.byteLength;
      if (expectedLength !== null && totalRead !== expectedLength) return null;
      const merged = new Uint8Array(totalRead);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { type, body: merged, pump: null };
    }
    const transform = createPassThroughStream(expectedLength);
    const pump = (async () => {
      const writer = transform.writable.getWriter();
      try {
        for (const chunk of chunks) {
          if (chunk.byteLength > 0) await writer.write(chunk);
        }
      } catch (error) {
        await body.cancel(error).catch(() => {});
        throw error;
      } finally {
        writer.releaseLock();
      }
      await body.pipeTo(transform.writable);
    })();
    return { type, body: transform.readable, pump };
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}

export async function handleMediaRequest(request, { fetcher = fetch, cache, context } = {}) {
  if (!['GET', 'HEAD'].includes(request.method)) return mediaError('Method not allowed.', 405, { Allow: 'GET, HEAD' });
  const url = new URL(request.url);
  const prefix = url.pathname.startsWith(MEDIA_PREFIX + '/')
    ? MEDIA_PREFIX
    : url.pathname.startsWith(MEDIA_LEGACY_PREFIX + '/')
      ? MEDIA_LEGACY_PREFIX
      : null;
  const path = prefix ? url.pathname.slice(prefix.length) : '';
  if (!prefix || url.search || !validMediaPath(path)) return mediaError('Invalid image path.', 400);
  const key = new Request(`${url.origin}${MEDIA_PREFIX}${path}`);
  const cached = cache ? await cache.match(key) : null;
  if (cached) return request.method === 'HEAD' ? new Response(null, cached) : cached;
  const controller = new AbortController();
  const headerTimer = setTimeout(() => controller.abort(), MEDIA_HEADER_TIMEOUT_MS);
  try {
    const upstream = await fetcher(MEDIA_ORIGIN + path, {
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif', 'User-Agent': 'MooshieblobGallery/1.0 (https://mooshieblob.com)' },
      redirect: 'manual',
      signal: controller.signal,
    });
    if (!upstream.ok || !upstream.body) {
      clearTimeout(headerTimer);
      await upstream.body?.cancel();
      console.warn('Gallery media upstream failed:', upstream.status);
      return mediaError(`The image host returned HTTP ${upstream.status}.`, 502, { 'X-Gallery-Upstream-Status': String(upstream.status) });
    }
    const expectedLength = parseContentLength(upstream.headers.get('Content-Length'));
    // Detect magic bytes before streaming; FixedLengthStream enforces Content-Length on Workers.
    const image = await inspectRaster(upstream.body, {
      expectedLength,
      headOnly: request.method === 'HEAD',
    });
    clearTimeout(headerTimer);
    if (!image) {
      console.warn('Gallery media upstream returned a non-image or truncated payload:', upstream.headers.get('Content-Type'));
      return mediaError('The image host returned an invalid image.', 502);
    }
    const headers = {
      'Content-Type': image.type,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'public, max-age=604800, s-maxage=604800, immutable',
    };
    if (expectedLength !== null) headers['Content-Length'] = String(expectedLength);
    if (request.method === 'HEAD') return new Response(null, { headers });
    if (image.pump) {
      const tracked = image.pump.catch(() => {});
      if (context) context.waitUntil(tracked);
    }
    const response = new Response(image.body, { headers });
    if (cache && context && expectedLength !== null && expectedLength <= MEDIA_MAX_CACHE_BYTES) {
      context.waitUntil(cache.put(key, response.clone()).catch(() => {}));
    }
    return response;
  } catch (error) {
    clearTimeout(headerTimer);
    console.warn('Gallery media request failed:', error.name, error.message);
    const timedOut = error.name === 'TimeoutError' || error.name === 'AbortError';
    return mediaError(timedOut ? 'The image host timed out.' : 'The image host could not be reached.', timedOut ? 504 : 502,
      { 'X-Gallery-Failure': timedOut ? 'upstream-timeout' : 'upstream-network' });
  }
}
