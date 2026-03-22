<template>
  <div class="min-h-[80vh] flex items-center justify-center px-4">
    <div class="w-full max-w-sm space-y-6">
      <!-- Logo -->
      <div class="text-center space-y-1">
        <div class="text-4xl">📍</div>
        <h1 class="text-2xl font-bold">{{ isSignUp ? 'Create account' : 'Welcome back' }}</h1>
        <p class="text-white/40 text-sm">
          {{ isSignUp ? 'Sign up to save your history.' : 'Sign in to track your scores.' }}
        </p>
      </div>

      <!-- Form -->
      <form class="card p-6 space-y-4" @submit.prevent="handleSubmit">
        <div v-if="isSignUp">
          <label class="block text-sm font-medium text-white/60 mb-1.5">Username</label>
          <input
            v-model="username"
            type="text"
            class="input"
            placeholder="your_handle"
            autocomplete="username"
            required
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-white/60 mb-1.5">Email</label>
          <input
            v-model="email"
            type="email"
            class="input"
            placeholder="you@example.com"
            autocomplete="email"
            required
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-white/60 mb-1.5">Password</label>
          <input
            v-model="password"
            type="password"
            class="input"
            placeholder="••••••••"
            :autocomplete="isSignUp ? 'new-password' : 'current-password'"
            required
            minlength="8"
          />
        </div>

        <p v-if="error" class="text-red-400 text-sm">{{ error }}</p>
        <p v-if="success" class="text-green-400 text-sm">{{ success }}</p>

        <button type="submit" class="btn-primary w-full" :disabled="loading">
          <span v-if="loading">{{ isSignUp ? 'Creating account…' : 'Signing in…' }}</span>
          <span v-else>{{ isSignUp ? 'Create account' : 'Sign in' }}</span>
        </button>
      </form>

      <!-- Toggle sign in / sign up -->
      <div class="text-center text-sm text-white/40">
        {{ isSignUp ? 'Already have an account?' : 'No account?' }}
        <button class="text-brand-400 hover:text-brand-300 ml-1 font-medium" @click="toggle">
          {{ isSignUp ? 'Sign in' : 'Sign up for free' }}
        </button>
      </div>

      <!-- Continue without account -->
      <div class="text-center">
        <RouterLink to="/" class="text-xs text-white/30 hover:text-white/50">
          Continue without account →
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const authStore = useAuthStore()

const isSignUp = ref(false)
const email = ref('')
const password = ref('')
const username = ref('')
const loading = ref(false)
const error = ref<string | null>(null)
const success = ref<string | null>(null)

function toggle() {
  isSignUp.value = !isSignUp.value
  error.value = null
  success.value = null
}

async function handleSubmit() {
  loading.value = true
  error.value = null
  success.value = null
  try {
    if (isSignUp.value) {
      await authStore.signUp(email.value, password.value, username.value)
      success.value = 'Account created! Check your email to confirm, then sign in.'
      isSignUp.value = false
    } else {
      await authStore.signIn(email.value, password.value)
      const redirect = router.currentRoute.value.query.redirect as string | undefined
      router.push(redirect ?? '/')
    }
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : 'An error occurred'
  } finally {
    loading.value = false
  }
}
</script>
