<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

const props = defineProps<{ url: string }>()

const qrSvg = ref('')
const qrError = ref('')
let qrGeneration = 0

async function updateQrCode() {
  const generation = ++qrGeneration
  qrSvg.value = ''
  qrError.value = ''
  if (!props.url) return

  try {
    const { default: QRCode } = await import('qrcode')
    const svg = await QRCode.toString(props.url, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 256,
      color: { dark: '#213746', light: '#ffffff' },
    })
    if (generation === qrGeneration) qrSvg.value = svg
  }
  catch {
    if (generation === qrGeneration) {
      qrError.value = 'Konfigurationen ryms inte i en QR-kod. Använd länken i webbläsarens adressfält.'
    }
  }
}

onMounted(() => void updateQrCode())
watch(() => props.url, () => void updateQrCode())
</script>

<template>
  <section class="manual-metadata-qr" aria-label="Återskapa handbokens konfiguration">
    <div v-if="qrSvg" class="manual-metadata-qr-image" v-html="qrSvg" />
    <p v-else-if="qrError" class="manual-metadata-qr-error">{{ qrError }}</p>
    <div v-else class="manual-metadata-qr-pending" aria-hidden="true" />
    <span>Skanna med mobilkameran för att återskapa eller ändra handboken.</span>
  </section>
</template>