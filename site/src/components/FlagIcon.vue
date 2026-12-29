<script setup lang="ts">
import type { Locale } from '../site'

/** Drawn here because Windows shows letters instead of the flag emojis. The language's name is always beside it. */
defineProps<{ locale: Locale }>()
</script>

<template>
  <svg v-if="locale === 'pt-PT'" class="flag" viewBox="0 0 30 20" aria-hidden="true">
    <path fill="#da291c" d="M0 0h30v20H0z" />
    <path fill="#046a38" d="M0 0h12v20H0z" />
    <circle cx="12" cy="10" r="4.6" fill="none" stroke="#ffe900" stroke-width="1.3" />
    <path fill="none" stroke="#ffe900" stroke-width=".8" d="M7.5 10h9M8.800 6.800l6.400 6.400M15.200 6.800l-6.400 6.400" />
    <path fill="#da291c" stroke="#fff" stroke-width=".5" d="M9.300 7h5.400v3.600a2.700 2.700 0 0 1-5.400 0z" />
    <path fill="#fff" d="M10.500 8.200h3v2.400a1.500 1.500 0 0 1-3 0z" />
    <path fill="#003da5" d="M11.600 8.500h.8v.9h-.8zm0 1.200h.8v.9h-.8zm0 1.200h.8v.9h-.8zm-.9-1.200h.7v.9h-.7zm1.900 0h.7v.9h-.7z" />
  </svg>
  <svg v-else class="flag" viewBox="0 0 30 20" aria-hidden="true">
    <path fill="#012169" d="M0 0h30v20H0z" />
    <path stroke="#fff" stroke-width="4" d="m0 0 30 20M30 0 0 20" />
    <!-- The red diagonals sit to one side of the white ones, and swap sides at the middle. -->
    <path fill="#c8102e" d="M0 0l15 10h-3L0 2zM30 0 15 10v-2L27 0zM30 20 15 10h3l12 8zM0 20l15-10v2L3 20z" />
    <path stroke="#fff" stroke-width="6.600" d="M15 0v20M0 10h30" />
    <path stroke="#c8102e" stroke-width="4" d="M15 0v20M0 10h30" />
  </svg>
</template>
