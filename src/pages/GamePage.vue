<template>
  <div class="max-w-5xl mx-auto px-4 py-8 space-y-6">

    <!-- Loading challenge -->
    <div v-if="loading" class="text-center py-20 text-white/40">Loading challenge…</div>

    <!-- Not found -->
    <div v-else-if="!challenge" class="card p-10 text-center text-white/50">
      Challenge not found.
      <RouterLink to="/" class="ml-2 text-brand-400 hover:underline">Go home</RouterLink>
    </div>

    <!-- Already submitted — show result -->
    <template v-else-if="result">
      <div class="space-y-2">
        <h1 class="text-2xl font-bold">{{ challenge.title }}</h1>
        <p class="text-white/40 text-sm">Challenge complete</p>
      </div>

      <!-- Result map: show both pins + line -->
      <MapPicker
        :model-value="{ lat: result.guessed_lat, lng: result.guessed_lng }"
        :target-lat-lng="{ lat: result.target_lat, lng: result.target_lng }"
        :readonly="true"
        height="400px"
      />

      <ResultCard :result="result" />
    </template>

    <!-- Game in progress -->
    <template v-else>
      <!-- Challenge image -->
      <div class="relative rounded-2xl overflow-hidden">
        <img
          :src="challenge.image_url"
          :alt="challenge.title"
          class="w-full max-h-[50vh] object-cover"
        />
        <div class="absolute inset-0 bg-gradient-to-t from-gray-950/60 to-transparent pointer-events-none" />
        <div class="absolute bottom-4 left-4 right-4 flex items-end justify-between">
          <div>
            <h1 class="text-2xl font-bold drop-shadow">{{ challenge.title }}</h1>
            <p v-if="challenge.hint" class="text-white/70 text-sm italic mt-0.5">
              Hint: {{ challenge.hint }}
            </p>
          </div>
          <span
            v-if="challenge.difficulty"
            :class="difficultyClass(challenge.difficulty)"
            class="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
          >
            {{ challenge.difficulty }}
          </span>
        </div>
      </div>

      <!-- Map picker -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="font-semibold text-white/80">Where was this taken?</h2>
          <span v-if="guess" class="text-xs text-brand-400 font-medium">
            {{ guess.lat.toFixed(4) }}, {{ guess.lng.toFixed(4) }}
          </span>
        </div>

        <MapPicker v-model="guess" height="400px" />
      </div>

      <!-- Submit -->
      <div class="flex items-center justify-between gap-4">
        <p class="text-white/40 text-sm">
          {{ guess ? 'Click to move your marker, then confirm.' : 'Click on the map to place your guess.' }}
        </p>
        <button
          class="btn-primary px-8"
          :disabled="!guess || submitting"
          @click="handleSubmit"
        >
          <span v-if="submitting">Submitting…</span>
          <span v-else>Confirm guess →</span>
        </button>
      </div>

      <p v-if="submitError" class="text-red-400 text-sm text-center">{{ submitError }}</p>
    </template>

  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import MapPicker from '@/components/MapPicker.vue'
import ResultCard from '@/components/ResultCard.vue'
import { useChallengeStore } from '@/stores/challenge'
import type { Challenge, GuessResult } from '@/types'

const route = useRoute()
const challengeStore = useChallengeStore()

const challenge = ref<Challenge | null>(null)
const loading = ref(true)
const guess = ref<{ lat: number; lng: number } | null>(null)
const result = ref<GuessResult | null>(null)
const submitting = ref(false)
const submitError = ref<string | null>(null)

onMounted(async () => {
  const id = route.params.id as string
  challenge.value = await challengeStore.fetchChallenge(id)

  // Check if already submitted
  if (challenge.value) {
    const already = await challengeStore.checkAlreadySubmitted(id)
    if (already) {
      // If we have a cached result (same session), show it
      const cached = challengeStore.results[id]
      if (cached) result.value = cached
      // Otherwise we'd need to fetch it from DB — for MVP just redirect to leaderboard
      // A full implementation would fetch the guess row including revealed coords
    }
  }
  loading.value = false
})

async function handleSubmit() {
  if (!guess.value || !challenge.value) return
  submitting.value = true
  submitError.value = null
  try {
    result.value = await challengeStore.submitGuess({
      challenge_id: challenge.value.id,
      guessed_lat: guess.value.lat,
      guessed_lng: guess.value.lng,
    })
  } catch (e: unknown) {
    submitError.value = e instanceof Error ? e.message : 'Submission failed'
  } finally {
    submitting.value = false
  }
}

function difficultyClass(d: string | null) {
  if (d === 'easy') return 'bg-green-500/20 text-green-300 border border-green-500/20'
  if (d === 'medium') return 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/20'
  return 'bg-red-500/20 text-red-300 border border-red-500/20'
}
</script>
