<template>
  <div class="relative w-full rounded-xl overflow-hidden border border-white/10" :style="{ height }">
    <div ref="mapEl" class="w-full h-full" />
    <div
      v-if="!modelValue && !readonly"
      class="absolute inset-0 flex items-end justify-center pointer-events-none pb-4"
    >
      <div class="bg-gray-900/90 text-white/70 text-sm px-4 py-2 rounded-full border border-white/10">
        Click anywhere on the map to place your guess
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import L from 'leaflet'

// Fix default marker icon paths broken by Vite bundling
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow })

interface LatLng { lat: number; lng: number }

const props = withDefaults(defineProps<{
  modelValue: LatLng | null
  targetLatLng?: LatLng | null
  readonly?: boolean
  height?: string
}>(), {
  targetLatLng: null,
  readonly: false,
  height: '380px',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: LatLng): void
}>()

const mapEl = ref<HTMLDivElement | null>(null)
let map: L.Map | null = null
let guessMarker: L.Marker | null = null
let targetMarker: L.Marker | null = null
let lineLayer: L.Polyline | null = null

const guessIcon = L.divIcon({
  html: `<div style="width:24px;height:24px;background:#38bdf8;border:3px solid #fff;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.4)"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  className: '',
})

const targetIcon = L.divIcon({
  html: `<div style="width:24px;height:24px;background:#4ade80;border:3px solid #fff;border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,.4)"></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  className: '',
})

onMounted(() => {
  if (!mapEl.value) return

  map = L.map(mapEl.value, {
    center: [20, 0],
    zoom: 2,
    minZoom: 1,
    maxZoom: 18,
    worldCopyJump: true,
    zoomControl: true,
  })

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 20,
  }).addTo(map)

  if (!props.readonly) {
    map.on('click', (e: L.LeafletMouseEvent) => {
      emit('update:modelValue', { lat: e.latlng.lat, lng: e.latlng.lng })
    })
  }

  // Render existing value
  if (props.modelValue) setGuessMarker(props.modelValue)
  if (props.targetLatLng) setTargetMarker(props.targetLatLng)
})

onUnmounted(() => {
  map?.remove()
})

watch(() => props.modelValue, (val) => {
  if (val) setGuessMarker(val)
})

watch(() => props.targetLatLng, (val) => {
  if (val) {
    setTargetMarker(val)
    drawLine()
    fitBounds()
  }
})

function setGuessMarker(latlng: LatLng) {
  if (!map) return
  if (guessMarker) {
    guessMarker.setLatLng([latlng.lat, latlng.lng])
  } else {
    guessMarker = L.marker([latlng.lat, latlng.lng], { icon: guessIcon }).addTo(map)
    guessMarker.bindTooltip('Your guess', { permanent: false })
  }
  if (props.targetLatLng) drawLine()
}

function setTargetMarker(latlng: LatLng) {
  if (!map) return
  if (targetMarker) {
    targetMarker.setLatLng([latlng.lat, latlng.lng])
  } else {
    targetMarker = L.marker([latlng.lat, latlng.lng], { icon: targetIcon }).addTo(map)
    targetMarker.bindTooltip('Actual location', { permanent: false })
  }
}

function drawLine() {
  if (!map || !guessMarker || !targetMarker) return
  if (lineLayer) lineLayer.remove()
  lineLayer = L.polyline(
    [guessMarker.getLatLng(), targetMarker.getLatLng()],
    { color: '#f59e0b', weight: 2, dashArray: '6 4', opacity: 0.8 },
  ).addTo(map)
}

function fitBounds() {
  if (!map || !guessMarker || !targetMarker) return
  const bounds = L.latLngBounds([guessMarker.getLatLng(), targetMarker.getLatLng()])
  map.fitBounds(bounds.pad(0.3))
}
</script>
