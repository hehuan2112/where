<template>
  <nav class="sticky top-0 z-50 bg-gray-950/80 backdrop-blur border-b border-white/10">
    <div class="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
      <!-- Logo -->
      <RouterLink to="/" class="flex items-center gap-2 font-bold text-lg tracking-tight">
        <span class="text-2xl">📍</span>
        <span class="text-white">Where</span>
      </RouterLink>

      <!-- Nav links -->
      <div class="flex items-center gap-1">
        <RouterLink to="/" class="btn-ghost text-sm">Home</RouterLink>
        <RouterLink to="/leaderboard" class="btn-ghost text-sm">Leaderboard</RouterLink>

        <template v-if="authStore.isLoggedIn">
          <RouterLink to="/profile" class="btn-ghost text-sm">Profile</RouterLink>
          <button class="btn-ghost text-sm text-red-400 hover:text-red-300" @click="handleSignOut">
            Sign out
          </button>
        </template>
        <template v-else>
          <RouterLink to="/auth" class="btn-primary text-sm ml-2">Sign in</RouterLink>
        </template>
      </div>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const router = useRouter()

async function handleSignOut() {
  await authStore.signOut()
  router.push('/')
}
</script>
