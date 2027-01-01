<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { loadGallery, distributeMasonry } from '../lib/gallery.mjs';
import Spinner from './ui/Spinner.vue';
import Skeleton from './ui/Skeleton.vue';
import InfoTip from './ui/InfoTip.vue';

interface GalleryImage {
  id: number;
  width: number;
  height: number;
  thumbnailUrls: string[];
  thumbnailSrcSet: string;
  fullUrls: string[];
  alt: string;
  postUrl: string;
}

const thumbnailSizes =
  '(max-width: 650px) calc((100vw - 50px) / 2), (max-width: 1000px) calc((100vw - 96px) / 3), min(294px, calc((100vw - 144px) / 4))';

const skeletonItems: Array<{ width: number; height: number }> = [
  { width: 3, height: 4 },
  { width: 4, height: 5 },
  { width: 1, height: 1 },
  { width: 4, height: 3 },
  { width: 2, height: 3 },
  { width: 3, height: 4 },
  { width: 5, height: 4 },
  { width: 3, height: 4 },
  { width: 4, height: 5 },
  { width: 2, height: 3 },
  { width: 1, height: 1 },
  { width: 3, height: 4 },
];

const images = ref<GalleryImage[]>([]);
const loading = ref(true);
const error = ref('');
const attempts = ref<Record<number, number>>({});
const loadedThumbs = ref<Record<number, string>>({});
const selectedIndex = ref(-1);
const selectedImage = computed(() => images.value[selectedIndex.value] || null);
const selectedPreviewUrl = computed(() => {
  const img = selectedImage.value;
  if (!img) return '';
  return loadedThumbs.value[img.id] || img.thumbnailUrls[attempts.value[img.id] || 0] || '';
});
const dialog = ref<HTMLDialogElement | null>(null);
const fullAttempt = ref(0);
const fullLoaded = ref(false);
const columnCount = ref(4);
const skeletonColumns = computed(() => distributeMasonry(skeletonItems, columnCount.value));
const masonryColumns = computed(() => distributeMasonry(images.value, columnCount.value));
const prefetchedUrls = new Set<string>();
let controller: AbortController | null = null;
let active = true;
let previousFocus: HTMLElement | null = null;
let previousOverflow = '';
let mobileQuery: MediaQueryList | null = null;
let tabletQuery: MediaQueryList | null = null;

function updateColumnCount() {
  if (mobileQuery?.matches) columnCount.value = 2;
  else if (tabletQuery?.matches) columnCount.value = 3;
  else columnCount.value = 4;
}

async function fetchImages() {
  controller?.abort();
  const request = new AbortController();
  controller = request;
  const timeout = window.setTimeout(() => request.abort(), 15000);
  loading.value = true;
  error.value = '';
  try {
    const result = await loadGallery({ signal: request.signal });
    if (active && controller === request) {
      images.value = result;
      attempts.value = {};
      loadedThumbs.value = {};
    }
  } catch (reason) {
    if (active && controller === request) {
      error.value = request.signal.aborted
        ? 'Image feed timed out.'
        : reason instanceof TypeError
          ? 'Could not reach the image feed.'
          : reason instanceof Error
            ? reason.message
            : 'Could not load images.';
    }
  } finally {
    window.clearTimeout(timeout);
    if (active && controller === request) loading.value = false;
  }
}

async function openImage(index: number) {
  previousFocus = document.activeElement as HTMLElement;
  previousOverflow = document.body.style.overflow;
  selectImage(index);
  await nextTick();
  dialog.value?.showModal();
  document.body.style.overflow = 'hidden';
}

function selectImage(index: number) {
  if (index < 0 || index >= images.value.length) return;
  selectedIndex.value = index;
  fullAttempt.value = 0;
  fullLoaded.value = false;
}

function closeImage() {
  dialog.value?.close();
}

function onThumbLoad(id: number, event: Event) {
  const img = event.target as HTMLImageElement | null;
  loadedThumbs.value[id] = img?.currentSrc || img?.src || '1';
}

function prefetchUrl(url: string | undefined) {
  if (!url || prefetchedUrls.has(url)) return;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return;
  prefetchedUrls.add(url);
  const probe = new Image();
  probe.decoding = 'async';
  probe.referrerPolicy = 'no-referrer';
  probe.src = url;
}

function onFullLoad() {
  fullLoaded.value = true;
  prefetchUrl(images.value[selectedIndex.value + 1]?.fullUrls[0]);
  prefetchUrl(images.value[selectedIndex.value - 1]?.fullUrls[0]);
}

function onClose() {
  selectedIndex.value = -1;
  document.body.style.overflow = previousOverflow;
  if (previousFocus?.isConnected) previousFocus.focus();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') {
    event.preventDefault();
    selectImage(selectedIndex.value - 1);
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    selectImage(selectedIndex.value + 1);
  }
}

onMounted(() => {
  mobileQuery = window.matchMedia('(max-width: 650px)');
  tabletQuery = window.matchMedia('(max-width: 1000px)');
  updateColumnCount();
  mobileQuery.addEventListener('change', updateColumnCount);
  tabletQuery.addEventListener('change', updateColumnCount);
  fetchImages();
});
onUnmounted(() => {
  active = false;
  controller?.abort();
  mobileQuery?.removeEventListener('change', updateColumnCount);
  tabletQuery?.removeEventListener('change', updateColumnCount);
  if (selectedIndex.value !== -1) document.body.style.overflow = previousOverflow;
  dialog.value?.close();
});
</script>

<template>
  <section class="gallery" aria-label="Blob's image gallery" :aria-busy="loading">
    <div v-if="loading" class="gallery-loading" role="status" aria-label="Loading images">
      <div class="gallery-meta" aria-hidden="true">
        <Skeleton width="84px" height="20px" radius="6px" />
      </div>
      <div class="image-grid" aria-hidden="true">
        <div v-for="(column, colIndex) in skeletonColumns" :key="colIndex" class="masonry-column">
          <Skeleton
            v-for="entry in column"
            :key="entry.index"
            :aspect-ratio="`${entry.item.width} / ${entry.item.height}`"
            radius="10px"
          />
        </div>
      </div>
    </div>
    <div v-else-if="error" class="gallery-state" role="alert">
      <h2>Couldn't load images</h2>
      <p>{{ error }}</p>
      <button class="button primary" type="button" @click="fetchImages">Try again</button>
    </div>
    <div v-else-if="!images.length" class="gallery-state">
      <h2>No images yet</h2>
      <button class="button secondary" type="button" @click="fetchImages">Refresh</button>
    </div>
    <template v-else>
      <div class="gallery-meta">
        <span class="tabular-nums">{{ images.length }} images</span>
        <InfoTip
          label="Gallery details"
          text="General-rated posts from AIbooru. Select any image to view full size; use Left and Right arrows to browse and Esc to close."
        />
      </div>
      <div class="image-grid">
        <div v-for="(column, colIndex) in masonryColumns" :key="colIndex" class="masonry-column">
          <button
            v-for="entry in column"
            :key="entry.item.id"
            type="button"
            class="image-item"
            :style="{ aspectRatio: `${entry.item.width} / ${entry.item.height}` }"
            :aria-label="`View ${entry.item.alt}`"
            @click="openImage(entry.index)"
          >
            <img
              v-if="(attempts[entry.item.id] || 0) < entry.item.thumbnailUrls.length"
              :key="entry.item.thumbnailUrls[attempts[entry.item.id] || 0]"
              :src="entry.item.thumbnailUrls[attempts[entry.item.id] || 0]"
              :srcset="(attempts[entry.item.id] || 0) === 0 && entry.item.thumbnailSrcSet ? entry.item.thumbnailSrcSet : undefined"
              :sizes="(attempts[entry.item.id] || 0) === 0 && entry.item.thumbnailSrcSet ? thumbnailSizes : undefined"
              :alt="entry.item.alt"
              :width="entry.item.width"
              :height="entry.item.height"
              :loading="entry.index < columnCount * 2 ? 'eager' : 'lazy'"
              :fetchpriority="entry.index < columnCount ? 'high' : undefined"
              decoding="async"
              referrerpolicy="no-referrer"
              :class="{ 'is-loaded': Boolean(loadedThumbs[entry.item.id]) }"
              @load="onThumbLoad(entry.item.id, $event)"
              @error="attempts[entry.item.id] = (attempts[entry.item.id] || 0) + 1"
            />
            <span v-else class="image-unavailable">Preview unavailable</span>
            <span class="image-caption">
              <span class="tabular-nums">#{{ entry.item.id }}</span>
              <span aria-hidden="true">↗</span>
            </span>
          </button>
        </div>
      </div>
    </template>
    <dialog
      ref="dialog"
      class="image-dialog"
      aria-label="Enlarged image"
      @close="onClose"
      @click.self="closeImage"
      @keydown="onKeydown"
    >
      <div
        v-if="selectedImage"
        class="viewer"
        :style="{ '--img-w': String(selectedImage.width), '--img-h': String(selectedImage.height) }"
      >
        <div class="viewer-toolbar">
          <span class="viewer-counter tabular-nums">{{ selectedIndex + 1 }} / {{ images.length }}</span>
          <InfoTip
            label="Keyboard shortcuts"
            text="Left and Right arrows browse images. Esc closes the viewer."
          />
          <a :href="selectedImage.postUrl" target="_blank" rel="noopener noreferrer">View on AIbooru ↗</a>
          <button class="icon-button" type="button" aria-label="Close image" autofocus @click="closeImage">×</button>
        </div>
        <div class="viewer-image">
          <img
            v-if="selectedPreviewUrl && fullAttempt < selectedImage.fullUrls.length"
            :key="`preview-${selectedImage.id}`"
            :src="selectedPreviewUrl"
            alt=""
            aria-hidden="true"
            :width="selectedImage.width"
            :height="selectedImage.height"
            referrerpolicy="no-referrer"
            class="viewer-preview"
            :class="{ 'is-hidden': fullLoaded }"
          />
          <img
            v-if="fullAttempt < selectedImage.fullUrls.length"
            :key="`${selectedImage.id}-${fullAttempt}`"
            :src="selectedImage.fullUrls[fullAttempt]"
            :alt="selectedImage.alt"
            :width="selectedImage.width"
            :height="selectedImage.height"
            decoding="async"
            referrerpolicy="no-referrer"
            class="viewer-full"
            :class="{ 'is-loaded': fullLoaded }"
            @load="onFullLoad"
            @error="
              fullAttempt++;
              fullLoaded = false;
            "
          />
          <div v-if="!fullLoaded && fullAttempt < selectedImage.fullUrls.length" class="viewer-loading">
            <Spinner size="md" label="Loading full image" />
          </div>
          <div v-if="fullAttempt >= selectedImage.fullUrls.length" class="viewer-error" role="status">
            <p>Couldn't load this image.</p>
            <a :href="selectedImage.postUrl" target="_blank" rel="noopener noreferrer">Open on AIbooru ↗</a>
          </div>
        </div>
        <div class="viewer-navigation">
          <button class="button secondary" type="button" :disabled="selectedIndex === 0" @click="selectImage(selectedIndex - 1)">
            ← Previous
          </button>
          <button
            class="button secondary"
            type="button"
            :disabled="selectedIndex === images.length - 1"
            @click="selectImage(selectedIndex + 1)"
          >
            Next →
          </button>
        </div>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.gallery-state {
  min-height: 360px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  text-align: center;
  padding: 32px 20px;
  border: 1px solid var(--border, #283146);
  border-radius: 12px;
  background: var(--surface, #101a30);
}
.gallery-state h2 {
  font-size: 1.5rem;
  color: var(--text, #f5f6fb);
}
.gallery-state p {
  color: var(--muted, #a3adc2);
  max-width: 540px;
}
.gallery-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 32px;
  color: var(--muted, #a3adc2);
  font-size: 0.875rem;
  margin-bottom: 22px;
}
.image-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}
.masonry-column {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.image-item {
  display: block;
  width: 100%;
  overflow: hidden;
  position: relative;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: var(--surface, #101a30);
  cursor: pointer;
}
.image-item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.25s ease, transform 0.3s ease;
}
.image-item img.is-loaded {
  opacity: 1;
}
.image-item:hover img {
  transform: scale(1.025);
}
.image-caption {
  position: absolute;
  display: flex;
  justify-content: space-between;
  align-items: end;
  inset: auto 0 0;
  padding: 34px 16px 14px;
  color: #fff;
  font-size: 0.875rem;
  background: linear-gradient(transparent, #000b);
  opacity: 0;
  transition: opacity 0.2s;
}
.image-item:hover .image-caption,
.image-item:focus-visible .image-caption {
  opacity: 1;
}
.image-unavailable {
  display: grid;
  align-content: center;
  min-height: 160px;
  height: 100%;
  padding: 20px;
  color: var(--muted, #a3adc2);
  font-size: 0.9375rem;
}
.image-dialog {
  position: fixed;
  inset: 0;
  width: fit-content;
  max-width: calc(100vw - 40px);
  max-height: calc(100dvh - 40px);
  padding: 0;
  margin: auto;
  border: 1px solid #ffffff26;
  border-radius: 16px;
  background: #0c1223;
  color: #f7f8fc;
  overflow: auto;
}
.image-dialog::backdrop {
  background: #030714d9;
  backdrop-filter: blur(8px);
}
.viewer {
  --viewer-max-w: min(1156px, calc(100vw - 84px));
  --viewer-max-h: max(240px, calc(100dvh - 240px));
  --fitted-w: min(var(--viewer-max-w), calc(var(--viewer-max-h) * var(--img-w, 1) / var(--img-h, 1)));
  --fitted-h: calc(var(--fitted-w) * var(--img-h, 1) / var(--img-w, 1));
  min-width: min(380px, calc(100vw - 40px));
  padding: 16px 22px;
}
.viewer-toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 0.875rem;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border, #283146);
}
.viewer-toolbar > a {
  margin-left: auto;
  color: var(--yellow, #ffd23e);
}
.icon-button {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: #ffffff10;
  color: white;
  border: 1px solid #ffffff20;
  font-size: 1.5rem;
  line-height: 1;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}
.viewer-image {
  position: relative;
  width: var(--fitted-w);
  height: var(--fitted-h);
  display: grid;
  place-items: center;
  margin: 16px auto;
  overflow: hidden;
  border-radius: 8px;
  background: var(--surface, #101a30);
}
.viewer-preview,
.viewer-full {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.viewer-preview {
  filter: blur(16px);
  transform: scale(1.06);
  opacity: 0.9;
  transition: opacity 0.2s ease;
  pointer-events: none;
}
.viewer-preview.is-hidden {
  opacity: 0;
}
.viewer-full {
  z-index: 1;
  opacity: 0;
  transition: opacity 0.2s ease;
}
.viewer-full.is-loaded {
  opacity: 1;
}
.viewer-loading {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: #0c1223cc;
  pointer-events: none;
}
.viewer-error {
  position: relative;
  z-index: 2;
  padding: 24px 20px;
  text-align: center;
}
.viewer-error a {
  display: inline-block;
  margin-top: 14px;
  color: var(--yellow, #ffd23e);
}
.viewer-navigation {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border, #283146);
}
@media (max-width: 1000px) {
  .image-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .gallery-loading .masonry-column:nth-child(n + 4) {
    display: none;
  }
}
@media (max-width: 650px) {
  .image-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .masonry-column {
    gap: 10px;
  }
  .gallery-loading .masonry-column:nth-child(n + 3) {
    display: none;
  }
  .viewer {
    --viewer-max-w: calc(100vw - 40px);
    --viewer-max-h: max(220px, calc(100dvh - 200px));
    min-width: min(320px, calc(100vw - 16px));
    padding: 12px;
  }
  .image-dialog {
    max-width: calc(100vw - 16px);
    max-height: calc(100dvh - 16px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .image-item img,
  .image-caption,
  .viewer-preview,
  .viewer-full {
    transition: none;
  }
}
</style>
