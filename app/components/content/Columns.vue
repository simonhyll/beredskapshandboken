<script setup lang="ts">
const props = withDefaults(defineProps<{
  ratio?: string
}>(), {
  ratio: '50:50',
})

const columnTemplate = computed(() => {
  const values = props.ratio.split(':').map(Number)

  return values.length === 2 && values.every(value => Number.isFinite(value) && value > 0)
    ? `${values[0]}fr ${values[1]}fr`
    : '1fr 1fr'
})
</script>

<template>
  <div class="manual-columns" :style="{ '--manual-columns': columnTemplate }">
    <div class="manual-columns__left">
      <slot name="left" />
    </div>
    <div class="manual-columns__right">
      <slot name="right" />
    </div>
  </div>
</template>