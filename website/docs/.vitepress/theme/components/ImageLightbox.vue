<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const visible = ref(false)
const imageSrc = ref('')
const imageAlt = ref('')

function openLightbox(src: string, alt: string) {
  imageSrc.value = src
  imageAlt.value = alt
  visible.value = true
  document.body.style.overflow = 'hidden'
}

function closeLightbox() {
  visible.value = false
  document.body.style.overflow = ''
}

function handleDocumentClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (!target || target.tagName !== 'IMG') return

  const img = target as HTMLImageElement
  const inDoc = Boolean(img.closest('.vp-doc'))
  const isZoomable = img.hasAttribute('data-zoomable')
  if (!inDoc && !isZoomable) return
  if (img.classList.contains('no-zoom')) return

  event.preventDefault()
  openLightbox(img.currentSrc || img.src, img.alt || '真实页面截图')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && visible.value) {
    closeLightbox()
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick)
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick)
  window.removeEventListener('keydown', handleKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="lightbox-fade">
      <div
        v-if="visible"
        class="gala-lightbox-mask"
        role="dialog"
        aria-modal="true"
        @click.self="closeLightbox"
      >
        <button
          type="button"
          class="gala-lightbox-close"
          aria-label="关闭大图预览"
          @click="closeLightbox"
        >
          ✕
        </button>
        <div class="gala-lightbox-content">
          <img :src="imageSrc" :alt="imageAlt" class="gala-lightbox-img no-zoom" />
          <div v-if="imageAlt" class="gala-lightbox-caption">
            {{ imageAlt }}
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.gala-lightbox-mask {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px 20px;
  background: rgba(10, 3, 6, 0.88);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  cursor: zoom-out;
}

.gala-lightbox-close {
  position: fixed;
  top: 20px;
  right: 24px;
  width: 42px;
  height: 42px;
  border-radius: 999px;
  border: 1px solid rgba(243, 198, 182, 0.35);
  background: rgba(34, 12, 20, 0.9);
  color: #faf3f0;
  font-size: 18px;
  cursor: pointer;
  display: grid;
  place-items: center;
  transition: transform 0.2s ease, background 0.2s ease;
}

.gala-lightbox-close:hover {
  transform: scale(1.06);
  background: rgba(184, 29, 72, 0.85);
}

.gala-lightbox-content {
  max-width: min(92vw, 1480px);
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  cursor: default;
}

.gala-lightbox-img {
  max-width: 100%;
  max-height: calc(90vh - 54px);
  object-fit: contain;
  border-radius: 16px;
  border: 1px solid rgba(243, 198, 182, 0.3);
  box-shadow: 0 32px 84px rgba(0, 0, 0, 0.72);
  background: #14070b;
}

.gala-lightbox-caption {
  padding: 7px 16px;
  border-radius: 999px;
  background: rgba(36, 14, 22, 0.9);
  border: 1px solid rgba(243, 198, 182, 0.24);
  color: #f3c6b6;
  font-size: 13px;
  letter-spacing: 0.02em;
}

.lightbox-fade-enter-active,
.lightbox-fade-leave-active {
  transition: opacity 0.2s ease;
}

.lightbox-fade-enter-from,
.lightbox-fade-leave-to {
  opacity: 0;
}
</style>
