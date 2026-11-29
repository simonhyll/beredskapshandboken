function nodeChildren(node: unknown[]): unknown[] {
  return typeof node[0] === 'string'
    && node[1] !== null
    && typeof node[1] === 'object'
    && !Array.isArray(node[1])
    ? node.slice(2)
    : node
}

function findHeadingText(node: unknown): string | undefined {
  if (Array.isArray(node)) {
    if (node[0] === 'h1') {
      return node.slice(2).map(collectText).join('').trim()
    }

    for (const child of nodeChildren(node)) {
      const heading = findHeadingText(child)
      if (heading) return heading
    }
  }
  else if (node && typeof node === 'object') {
    if ('value' in node) return findHeadingText(node.value)
    if ('children' in node) return findHeadingText(node.children)
  }
}

function collectText(node: unknown): string {
  if (typeof node === 'string') return node
  if (Array.isArray(node)) {
    return nodeChildren(node).map(collectText).join('')
  }
  if (node && typeof node === 'object' && 'value' in node) {
    return collectText(node.value)
  }

  return ''
}

export function getDocumentTitle(page: { body: unknown, title?: string }): string {
  return findHeadingText(page.body) || page.title || ''
}