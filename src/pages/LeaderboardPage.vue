<template>
  <div class="max-w-3xl mx-auto px-4 py-12 space-y-8">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-3xl font-bold">Leaderboard</h1>
        <p class="text-white/40 text-sm mt-1">{{ dateLabel }}</p>
      </div>
      <RouterLink to="/" class="btn-ghost text-sm">← Back</RouterLink>
    </div>

    <!-- Challenge selector if multiple -->
    <div v-if="availableChallenges.length > 1" class="flex gap-2 flex-wrap">
      <button
        v-for="c in availableChallenges"
        :key="c.id"
        :class="selectedChallengeId === c.id ? 'btn-primary text-sm' : 'btn-secondary text-sm'"
        @click="selectChallenge(c.id)"
      >
        {{ c.title }}
      </button>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="text-center py-16 text-white/40">Loading leaderboard…</div>

    <!-- Empty -->
    <div v-else-if="entries.length === 0" class="card p-10 text-center text-white/50 space-y-2">
      <p class="text-4xl">🏆</p>
      <p class="font-medium text-white/70">No submissions yet</p>
      <p class="text-sm">Be the first to guess!</p>
      <RouterLink
        v-if="selectedChallengeId"
        :to="`/play/${selectedChallengeId}`"
        class="btn-primary mt-2 text-sm"
      >
        Play now
      </RouterLink>
    </div>

    <!-- Table -->
    <div v-else class="card overflow-hidden">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b border-white/10 text-white/40 uppercase text-xs tracking-widest">
            <th class="px-4 py-3 text-left w-12">#</th>
            <th class="px-4 py-3 text-left">Player</th>
            <th class="px-4 py-3 text-right">Distance</th>
            <th class="px-4 py-3 text-right">Score</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="entry in entries"
            :key="entry.rank"
            :class="[
              'border-b border-white/5 transition-colors hover:bg-white/5',
              entry.rank <= 3 ? 'bg-white/[0.02]' : '',
            ]"
          >
            <td class="px-4 py-3.5 font-bold text-center">
              <span v-if="entry.rank === 1">🥇</span>
              <span v-else-if="entry.rank === 2">🥈</span>
              <span v-else-if="entry.rank === 3">🥉</span>
              <span v-else class="text-white/40">{{ entry.rank }}</span>
            </td>
            <td class="px-4 py-3.5">
              <span :class="entry.is_anonymous ? 'text-white/50 italic' : 'text-white font-medium'">
                {{ entry.display_name }}
              </span>
            </td>
            <td class="px-4 py-3.5 text-right text-white/70 tabular-nums">
              {{ formatDistance(entry.distance_km) }}
            </td>
            <td class="px-4 py-3.5 text-right font-semibold text-yellow-400 tabular-nums">
              {{ entry.score.toLocaleString() }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { supabase } from '@/lib/supabase'
import type { LeaderboardEntry, Challenge } from '@/types'

const route = useRoute()
const entries = ref<LeaderboardEntry[]>([])
const availableChallenges = ref<Challenge[]>([])
const selectedChallengeId = ref<string | null>((route.params.id as string) || null)
const loading = ref(true)

const dateLabel = computed(() => {
  const today = new Date()
  return today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
})

onMounted(async () => {
  await loadAvailableChallenges()
  if (!selectedChallengeId.value && availableChallenges.value.length > 0) {
    selectedChallengeId.value = availableChallenges.value[0].id
  }
  if (selectedChallengeId.value) await loadLeaderboard(selectedChallengeId.value)
  loading.value = false
})

watch(selectedChallengeId, async (id) => {
  if (id) {
    loading.value = true
    await loadLeaderboard(id)
    loading.value = false
  }
})

async function loadAvailableChallenges() {
  const today = new Date().toISOString().split('T')[0]
  const { data } = await supabase
    .from('public_challenges')
    .select('*')
    .lte('release_date', today)
    .eq('status', 'active')
    .order('release_date', { ascending: false })
  availableChallenges.value = data ?? []
}

async function loadLeaderboard(challengeId: string) {
  const { data } = await supabase
    .from('leaderboard')
    .select('*')
    .eq('challenge_id', challengeId)
    .order('rank', { ascending: true })
    .limit(50)
  entries.value = data ?? []
}

function selectChallenge(id: string) {
  selectedChallengeId.value = id
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`
  if (km < 100) return `${km.toFixed(1)} km`
  return `${Math.round(km).toLocaleString()} km`
}
</script>
