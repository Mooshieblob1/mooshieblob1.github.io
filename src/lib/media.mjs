export const MEDIA_ORIGIN = 'https://cdn.aibooru.download';
export const MEDIA_PREFIX = '/api/media/v2';

const legacyMd5Path = /^\/(?:original|sample|\d{2,4}x\d{2,4})\/([a-f0-9]{2})\/([a-f0-9]{2})\/(?:sample-)?([a-f0-9]{32})\.(?:jpg|jpeg|png|webp|avif|gif)$/;
const fileKeyPath = /^\/(?:original|sample|\d{2,4}x\d{2,4})\/(?:sample-)?[A-Za-z0-9_-]{8,32}\.(?:jpg|jpeg|png|webp|avif|gif)$/;

// Only AIbooru's content-addressed or file_key raster files are valid proxy targets.
export function validMediaPath(path) {
  const legacy = legacyMd5Path.exec(path);
  if (legacy) return legacy[3].startsWith(legacy[1] + legacy[2]);
  return fileKeyPath.test(path);
}

export function mediaSource(url) {
  if (url.origin !== MEDIA_ORIGIN) return url.href;
  if (url.username || url.password || url.search || url.hash || !validMediaPath(url.pathname)) return null;
  return MEDIA_PREFIX + url.pathname;
}
