<template>
  <span class="info-tip">
    <button
      ref="triggerRef"
      type="button"
      class="info-tip-trigger"
      :aria-label="label"
      :aria-expanded="isOpen"
      :aria-describedby="isOpen ? tipId : undefined"
      @pointerdown="onPointerDown"
      @mouseenter="onEnter"
      @mouseleave="onLeave"
      @focus="onFocus"
      @blur="onBlur"
      @click="onToggle"
    >
      <span class="info-tip-glyph" aria-hidden="true">i</span>
    </button>
    <Teleport v-if="isMounted" :to="portalTarget">
      <div
        v-show="isOpen"
        ref="tipRef"
        :id="tipId"
        role="tooltip"
        popover="manual"
        class="info-tip-popover"
        :style="popoverStyle"
      >
        {{ text }}
      </div>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue';

withDefaults(
  defineProps<{
    text: string;
    label?: string;
  }>(),
  {
    label: 'More info',
  },
);

const tipId = useId();
const triggerRef = ref<HTMLButtonElement | null>(null);
const tipRef = ref<HTMLDivElement | null>(null);
const isMounted = ref(false);
const portalTarget = ref<HTMLElement | string>('body');

const hovered = ref(false);
const focused = ref(false);
const pinned = ref(false);
const isOpen = computed(() => hovered.value || focused.value || pinned.value);
const popoverStyle = ref<Record<string, string>>({ top: '0px', left: '0px' });

let pointerDownOnTrigger = false;
let listening = false;

function onPointerDown() {
  pointerDownOnTrigger = true;
  window.setTimeout(() => {
    pointerDownOnTrigger = false;
  }, 0);
}

function onEnter() {
  hovered.value = true;
}

function onLeave() {
  hovered.value = false;
}

function onFocus() {
  if (pointerDownOnTrigger) {
    pointerDownOnTrigger = false;
    return;
  }
  focused.value = true;
}

function onBlur() {
  pointerDownOnTrigger = false;
  focused.value = false;
}

function onToggle() {
  const next = !pinned.value;
  pinned.value = next;
  if (!next) {
    hovered.value = false;
    focused.value = false;
  }
}

function closeTooltip() {
  pinned.value = false;
  hovered.value = false;
  focused.value = false;
}

function updatePosition() {
  const trigger = triggerRef.value;
  const tip = tipRef.value;
  if (!trigger || !tip) return;

  const tr = trigger.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let left = tr.left + tr.width / 2 - tipRect.width / 2;
  left = Math.max(12, Math.min(left, window.innerWidth - tipRect.width - 12));

  let top = tr.top - tipRect.height - 8;
  if (top < 12) {
    top = Math.min(tr.bottom + 8, window.innerHeight - tipRect.height - 12);
  }

  popoverStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
  };
}

function onDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node | null;
  if (!target) return;
  if (triggerRef.value?.contains(target) || tipRef.value?.contains(target)) return;
  closeTooltip();
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value) {
    const returnFocus = focused.value || pinned.value;
    event.preventDefault();
    event.stopPropagation();
    closeTooltip();
    if (returnFocus && document.activeElement !== triggerRef.value) {
      triggerRef.value?.focus({ preventScroll: true });
    }
  }
}

function attachListeners() {
  if (listening) return;
  listening = true;
  window.addEventListener('scroll', updatePosition, { capture: true, passive: true });
  window.addEventListener('resize', updatePosition, { passive: true });
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onWindowKeydown, true);
}

function detachListeners() {
  if (!listening) return;
  listening = false;
  window.removeEventListener('scroll', updatePosition, { capture: true });
  window.removeEventListener('resize', updatePosition);
  document.removeEventListener('pointerdown', onDocumentPointerDown);
  window.removeEventListener('keydown', onWindowKeydown, true);
}

watch(isOpen, async (open) => {
  if (open) {
    await nextTick();
    if (!isOpen.value) return;
    try {
      tipRef.value?.showPopover?.();
    } catch {
      // Fallback to fixed z-index positioning if Popover API is unavailable.
    }
    updatePosition();
    attachListeners();
  } else {
    detachListeners();
    try {
      tipRef.value?.hidePopover?.();
    } catch {
      // Ignore if already hidden or detached.
    }
  }
});

onMounted(() => {
  portalTarget.value = triggerRef.value?.closest('dialog') ?? document.body;
  isMounted.value = true;
});

onUnmounted(() => {
  detachListeners();
  try {
    tipRef.value?.hidePopover?.();
  } catch {
    // Ignore if already hidden or detached.
  }
});
</script>

<style scoped>
.info-tip {
  display: inline-flex;
  align-items: center;
}

.info-tip-trigger {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted, #a3adc2);
  cursor: pointer;
}

.info-tip-glyph {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--border, #283146);
  border-radius: 50%;
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1;
  transition: color 0.15s, border-color 0.15s, background-color 0.15s;
}

.info-tip-trigger:hover .info-tip-glyph,
.info-tip-trigger:focus-visible .info-tip-glyph,
.info-tip-trigger[aria-expanded='true'] .info-tip-glyph {
  color: var(--yellow, #ffd23e);
  border-color: var(--yellow, #ffd23e);
  background: #ffd23e14;
}

@media (prefers-reduced-motion: reduce) {
  .info-tip-glyph {
    transition: none;
  }
}
</style>

<style>
.info-tip-popover {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 8px 12px;
  max-width: min(280px, calc(100vw - 24px));
  z-index: 10000;
  background: #141f38;
  color: var(--text, #f5f6fb);
  border: 1px solid #3a4866;
  border-radius: 8px;
  font-size: 0.8125rem;
  line-height: 1.45;
  box-shadow: 0 10px 28px #020612b3;
  pointer-events: none;
}
</style>
