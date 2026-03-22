<template>
  <div class="max-w-3xl mx-auto px-4 py-12 space-y-8">
    <div class="flex items-center justify-between">
      <h1 class="text-3xl font-bold">My Profile</h1>
      <RouterLink to="/" class="btn-ghost text-sm">← Home</RouterLink>
    </div>

    <!-- User info card -->
    <div class="card p-6 flex items-center gap-5">
      <div class="w-14 h-14 rounded-full bg-brand-500/20 border border-brand-500/30 flex items-center justify-center text-2xl font-bold text-brand-400">
        {{ initials }}
      </div>
      <div class="flex-1 min-w-0">
        <div class="font-semibold text-lg truncate">{{ displayName }}</div>
        <div class="text-white/40 text-sm truncate">{{ authStore.user?.email }}</div>
      </div>

      <!-- Edit username -->
      <div v-if="!editingUsername">
        <button class="btn-ghost text-sm" @click="startEdit">Edit username</button>
      </div>
      <form v-else class="flex gap-2" @submit.prevent="saveUsername">
        <input v-model="newUsername" type="text" class="input text-sm py-1.5" placeholder="username" />
        <button type="submit" class="btn-primary text-sm px-3" :disabled="savingUsername">Save</button>
        <button type="button" class="btn-ghost text-sm" @click="editingUsername = false">Cancel</button>
      </form>
    </div>

    <!-- Stats row -->
    <div class="grid grid-cols-3 gap-4">
      <div class="card p-4 text-center">
        <div class="text-2xl font-bold text-brand-400">{{ stats.totalGuesses }}</div>
        <div class="text-xs text-white/40 mt-0.5">Guesses</div>
      </div>
      <div class="card p-4 text-center">
        <div class="text-2xl font-bold text-yellow-400">{{ stats.totalScore.toLocaleString() }}</div>
        <div class="text-xs text-white/40 mt-0.5">Total score</div>
      </div>
      <div class="card p-4 text-center">
        <div class="text-2xl font-bold text-green-400">
          {{ stats.bestDistance !== null ? formatDistance(stats.bestDistance) : '—' }}
        </div>
        <div class="text-xs text-white/40 mt-0.5">Best guess</div>
      </div>
    </div>

    <!-- Guess history -->
    <div class="space-y-3">
      <h2 class="text-sm font-semibold text-white/40 uppercase tracking-widest">History</h2>

      <div v-if="loadingGuesses" class="text-center py-10 text-white/40">Loading…</div>

      <div v-else-if="pastGuesses.length === 0" class="card p-8 text-center text-white/50">
        No guesses yet. <RouterLink to="/" class="text-brand-400 hover:underline">Play today!</RouterLink>
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="guess in pastGuesses"
          :key="guess.id"
          class="card p-4 flex items-center gap-4"
        >
          <div class="flex-1 min-w-0">
            <div class="font-medium truncate">{{ guess.challenge_title }}</div>
            <div class="text-white/40 text-xs mt-0.5">{{ formatDate(guess.guessed_at) }}</div>
            <div class="text-white/60 text-sm mt-1 italic">{{ guess.feedback }}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="font-semibold text-brand-400">{{ formatDistance(guess.distance_km) }}</div>
            <div class="text-yellow-400 text-sm font-medium">{{ guess.score.toLocaleString() }} pts</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/auth'
import type { PastGuess } from '@/types'

const authStore = useAuthStore()

const pastGuesses = ref<PastGuess[]>([])
const loadingGuesses = ref(true)
const editingUsername = ref(false)
const newUsername = ref('')
const savingUsername = ref(false)

const displayName = computed(
  () => authStore.profile?.username ?? authStore.user?.email ?? 'You',
)
const initials = computed(() => {
  const n = displayName.value
  return n.slice(0, 2).toUpperCase()
})

const stats = computed(() => {
  const total = pastGuesses.value.length
  const totalScore = pastGuesses.value.reduce((s, g) => s + g.score, 0)
  const best = pastGuesses.value.reduce<number | null>((min, g) => {
    return min === null || g.distance_km < min ? g.distance_km : min
  }, null)
  return { totalGuesses: total, totalScore, bestDistance: best }
})

onMounted(async () => {
  await loadHistory()
})

async function loadHistory() {
  loadingGuesses.value = true
  if (!authStore.user) return
  const { data } = await supabase
    .from('guesses')
    .select(`
      id,
      challenge_id,
      distance_km,
      score,
      feedback,
      guessed_lat,
      guessed_lng,
      target_lat,
      target_lng,
      created_at,
      challenges:challenge_id ( title )
    `)
    .eq('user_id', authStore.user.id)
    .order('created_at', { ascending: false })
    .limit(50)

  pastGuesses.value = (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    challenge_id: row.challenge_id as string,
    challenge_title: (row.challenges as Record<string, string> | null)?.title ?? 'Unknown',
    distance_km: row.distance_km as number,
    score: row.score as number,
    feedback: row.feedback as string,
    guessed_at: row.created_at as string,
    guessed_lat: row.guessed_lat as number,
    guessed_lng: row.guessed_lng as number,
    target_lat: row.target_lat as number,
    target_lng: row.target_lng as number,
  }))
  loadingGuesses.value = false
}

function startEdit() {
  newUsername.value = authStore.profile?.username ?? ''
  editingUsername.value = true
}

async function saveUsername() {
  if (!authStore.user) return
  savingUsername.value = true
  await supabase
    .from('profiles')
    .update({ username: newUsername.value })
    .eq('id', authStore.user.id)
  await authStore.fetchProfile()
  editingUsername.value = false
  savingUsername.value = false
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`
  if (km < 100) return `${km.toFixed(1)} km`
  return `${Math.round(km).toLocaleString()} km`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
</script>
