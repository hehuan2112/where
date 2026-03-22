<template>
  <div class="max-w-3xl mx-auto px-4 py-12 space-y-10">
    <!-- Hero -->
    <div class="text-center space-y-3">
      <h1 class="text-4xl font-bold tracking-tight">
        📍 Where are you?
      </h1>
      <p class="text-white/60 text-lg max-w-lg mx-auto">
        Every day, a new photo. Your mission: figure out exactly where in the world it was taken.
      </p>
    </div>

    <!-- Loading -->
    <div v-if="challengeStore.loading" class="text-center py-16 text-white/40">
      Loading today's challenges…
    </div>

    <!-- Error -->
    <div v-else-if="challengeStore.error" class="card p-6 text-red-400 text-center">
      {{ challengeStore.error }}
    </div>

    <!-- No challenges -->
    <div
      v-else-if="challengeStore.todayChallenges.length === 0"
      class="card p-10 text-center text-white/50 space-y-2"
    >
      <p class="text-5xl">🌍</p>
      <p class="text-lg font-medium text-white/70">No challenges today (yet)</p>
      <p class="text-sm">Check back soon — new locations drop daily.</p>
    </div>

    <!-- Challenge cards -->
    <div v-else class="space-y-4">
      <h2 class="text-sm font-semibold text-white/40 uppercase tracking-widest">
        Today's challenge{{ challengeStore.todayChallenges.length > 1 ? 's' : '' }}
      </h2>

      <div
        v-for="challenge in challengeStore.todayChallenges"
        :key="challenge.id"
        class="card overflow-hidden"
      >
        <!-- Thumbnail -->
        <div class="relative h-52 overflow-hidden">
          <img
            :src="challenge.image_url"
            :alt="challenge.title"
            class="w-full h-full object-cover"
          />
          <div class="absolute inset-0 bg-gradient-to-t from-gray-900/80 to-transparent" />

          <!-- Difficulty badge -->
          <span
            v-if="challenge.difficulty"
            :class="difficultyClass(challenge.difficulty)"
            class="absolute top-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full"
          >
            {{ challenge.difficulty }}
          </span>

          <!-- Already submitted badge -->
          <span
            v-if="submittedStatus[challenge.id]"
            class="absolute top-3 left-3 text-xs font-semibold px-2.5 py-1 rounded-full bg-green-500/30 text-green-300 border border-green-500/30"
          >
            ✓ Submitted
          </span>
        </div>

        <!-- Info row -->
        <div class="p-5 flex items-center justify-between gap-4">
          <div>
            <h3 class="font-semibold text-white text-lg leading-tight">{{ challenge.title }}</h3>
            <p v-if="challenge.hint" class="text-white/50 text-sm mt-0.5 italic">
              Hint: {{ challenge.hint }}
            </p>
          </div>

          <RouterLink
            v-if="!submittedStatus[challenge.id]"
            :to="`/play/${challenge.id}`"
            class="btn-primary shrink-0"
          >
            Play →
          </RouterLink>
          <RouterLink
            v-else
            :to="`/leaderboard/${challenge.id}`"
            class="btn-secondary shrink-0 text-sm"
          >
            Leaderboard
          </RouterLink>
        </div>
      </div>
    </div>

    <!-- Leaderboard link -->
    <div class="text-center">
      <RouterLink to="/leaderboard" class="btn-ghost text-white/50 hover:text-white text-sm">
        View today's full leaderboard →
      </RouterLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { useChallengeStore } from '@/stores/challenge'

const challengeStore = useChallengeStore()
const submittedStatus = ref<Record<string, boolean>>({})

onMounted(async () => {
  await challengeStore.fetchTodayChallenges()
  // Check submission status for each challenge
  await Promise.all(
    challengeStore.todayChallenges.map(async (c) => {
      submittedStatus.value[c.id] = await challengeStore.checkAlreadySubmitted(c.id)
    }),
  )
})

function difficultyClass(d: string) {
  if (d === 'easy') return 'bg-green-500/20 text-green-300 border border-green-500/20'
  if (d === 'medium') return 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/20'
  return 'bg-red-500/20 text-red-300 border border-red-500/20'
}
</script>
