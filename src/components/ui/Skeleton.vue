<template>
  <span
    class="ui-skeleton"
    :style="{
      width,
      height,
      aspectRatio,
      borderRadius: radius,
    }"
    :role="label ? 'status' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
  ></span>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    width?: string;
    height?: string;
    aspectRatio?: string;
    radius?: string;
    label?: string;
  }>(),
  {
    width: '100%',
    height: undefined,
    aspectRatio: undefined,
    radius: '10px',
    label: undefined,
  },
);
</script>

<style scoped>
.ui-skeleton {
  display: block;
  background-color: var(--surface, #101a30);
  background-image: linear-gradient(90deg, transparent, #ffffff0c, transparent);
  background-size: 200% 100%;
  background-position: 200% 0;
  animation: ui-skeleton-shimmer 1.6s ease-in-out infinite;
}

@keyframes ui-skeleton-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-skeleton {
    animation: none;
    background-image: none;
  }
}
</style>
