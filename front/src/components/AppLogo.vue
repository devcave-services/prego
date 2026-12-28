<script setup lang="ts">
/** The nail of the brand on its rounded tile; the same drawing as `public/favicon.svg`. Size it with a class. */
</script>

<template>
  <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" class="shrink-0" role="img" aria-label="Prego">
    <rect width="64" height="64" rx="14" fill="var(--brand-primary)" />
    <g transform="rotate(40 32 32)">
      <path d="M28 18h8v29l-4 9-4-9z" fill="var(--cream)" stroke="var(--cream)" stroke-width="2" stroke-linejoin="round" />
      <path d="M32.5 18H37v29.2l-4.5 9.3z" fill="var(--brand-dark)" opacity=".25" />
      <rect x="17.5" y="8.5" width="29" height="9.5" rx="4.75" fill="var(--cream)" />
    </g>
  </svg>
</template>
