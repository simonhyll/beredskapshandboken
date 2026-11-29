<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'

defineProps<{
  label: string
}>()

const formatElement = ref<HTMLElement>()

onMounted(async () => {
  await nextTick()
  const root = formatElement.value
  if (!root) return

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []
  let node = walker.nextNode()

  while (node) {
    if (node.textContent?.includes('__')) textNodes.push(node as Text)
    node = walker.nextNode()
  }

  for (const textNode of textNodes) {
    const text = textNode.textContent ?? ''
    const writingLine = /_{2,}/g
    const fragment = document.createDocumentFragment()
    let previousIndex = 0
    let match = writingLine.exec(text)

    while (match) {
      if (match.index > previousIndex) {
        fragment.append(document.createTextNode(text.slice(previousIndex, match.index)))
      }

      const line = document.createElement('span')
      line.className = 'manual-write-in__line'
      line.setAttribute('aria-hidden', 'true')
      fragment.append(line)
      previousIndex = writingLine.lastIndex
      match = writingLine.exec(text)
    }

    if (previousIndex < text.length) {
      fragment.append(document.createTextNode(text.slice(previousIndex)))
    }

    textNode.replaceWith(fragment)
  }
})
</script>

<template>
  <div class="manual-write-in" role="group" :aria-label="label">
    <p class="manual-write-in__label">{{ label }}</p>
    <div ref="formatElement" class="manual-write-in__format" aria-hidden="true">
      <slot />
    </div>
  </div>
</template>