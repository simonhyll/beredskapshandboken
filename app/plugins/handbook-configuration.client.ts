export default defineNuxtPlugin(() => {
  const initialConfigurationFragment = useState('handbook-initial-configuration-fragment', () => '')
  const fragment = window.location.hash

  if (fragment.startsWith('#v1=')) initialConfigurationFragment.value = fragment
})