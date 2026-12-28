<script setup lang="ts">
/** A nail being driven into a board, blow by blow, while something loads. It stands still for who asks for less motion. */
</script>

<template>
  <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" class="nail-loader size-12" aria-hidden="true">
    <g class="nail" fill="var(--primary-ink)">
      <rect x="14" y="4" width="20" height="6" rx="3" />
      <path d="M21.5 10h5v20L24 35l-2.5-5z" />
    </g>
    <rect x="4" y="30" width="40" height="14" rx="4" fill="var(--brand-secondary)" />
    <path d="M10 37c5-2 9 2 14 0s9-2 14 0" fill="none" stroke="var(--brand-dark)" stroke-opacity=".3" stroke-width="1.5" stroke-linecap="round" />
  </svg>
</template>

<style scoped>
.nail {
  animation: drive 1.6s infinite cubic-bezier(0.3, 0, 0.1, 1);
}

@keyframes drive {
  0%, 12% { transform: translateY(0); }
  20%, 36% { transform: translateY(7px); }
  44%, 60% { transform: translateY(14px); }
  68%, 86% { transform: translateY(20px); }
  100% { transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .nail {
    animation: none;
  }
}
</style>
