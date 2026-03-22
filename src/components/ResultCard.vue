<template>
  <div class="card p-6 space-y-5">
    <!-- Feedback headline -->
    <div class="text-center space-y-1">
      <div class="text-4xl font-bold text-brand-400">
        {{ formatDistance(result.distance_km) }}
      </div>
      <p class="text-white/60 text-sm">from the actual location</p>
    </div>

    <!-- Metaphor -->
    <div class="bg-white/5 rounded-xl px-5 py-4 text-center">
      <p class="text-lg leading-snug">{{ result.feedback }}</p>
    </div>

    <!-- Score + Rank row -->
    <div class="grid grid-cols-2 gap-3">
      <div class="bg-white/5 rounded-xl p-4 text-center">
        <div class="text-2xl font-bold text-yellow-400">{{ result.score.toLocaleString() }}</div>
        <div class="text-xs text-white/50 mt-0.5">points</div>
      </div>
      <div class="bg-white/5 rounded-xl p-4 text-center">
        <div class="text-2xl font-bold text-purple-400">
          {{ result.rank != null ? `#${result.rank}` : '—' }}
        </div>
        <div class="text-xs text-white/50 mt-0.5">rank so far</div>
      </div>
    </div>

    <!-- Actions -->
    <div class="flex gap-3">
      <RouterLink
        :to="`/leaderboard/${result.challenge_id}`"
        class="btn-secondary flex-1 text-sm"
      >
        View leaderboard
      </RouterLink>
      <RouterLink to="/" class="btn-primary flex-1 text-sm">
        Back to home
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { GuessResult } from '@/types'

defineProps<{ result: GuessResult }>()

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`
  if (km < 100) return `${km.toFixed(1)} km`
  return `${Math.round(km).toLocaleString()} km`
}
</script>
