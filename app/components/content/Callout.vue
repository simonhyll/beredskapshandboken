<script setup lang="ts">
withDefaults(defineProps<{
  tone?: 'neutral' | 'info' | 'alert'
}>(), {
  tone: 'neutral',
})
</script>

<template>
  <aside class="manual-callout" :class="`manual-callout--${tone}`">
    <slot />
  </aside>
</template>