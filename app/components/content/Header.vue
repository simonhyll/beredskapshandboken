<template>
  <header class="manual-header">
    <div class="manual-header__main">
      <slot />
    </div>
    <div class="manual-header__right">
      <slot name="right" />
    </div>
  </header>
</template>