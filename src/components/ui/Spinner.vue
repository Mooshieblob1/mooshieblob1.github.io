<template>
  <span
    class="ui-spinner"
    :class="`ui-spinner--${size}`"
    :role="decorative ? undefined : 'status'"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <svg class="ui-spinner-svg" viewBox="0 0 24 24" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="9"
        opacity="0.2"
        stroke="currentColor"
        stroke-width="2.5"
        fill="none"
      />
      <path
        d="M12 3a9 9 0 0 1 9 9"
        stroke="var(--yellow, #ffd23e)"
        stroke-linecap="round"
        stroke-width="2.5"
        fill="none"
      />
    </svg>
    <span v-if="!decorative" class="sr-only">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg';
    label?: string;
    decorative?: boolean;
  }>(),
  {
    size: 'md',
    label: 'Loading',
    decorative: false,
  },
);
</script>

<style scoped>
.ui-spinner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--text, #f5f6fb);
}

.ui-spinner--sm {
  width: 16px;
  height: 16px;
}

.ui-spinner--md {
  width: 24px;
  height: 24px;
}

.ui-spinner--lg {
  width: 36px;
  height: 36px;
}

.ui-spinner-svg {
  width: 100%;
  height: 100%;
  animation: ui-spinner-rotate 0.8s linear infinite;
}

@keyframes ui-spinner-rotate {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-spinner-svg {
    animation: none;
  }
}
</style>
