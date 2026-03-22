import { defineStore } from 'pinia'
import { ref } from 'vue'
import { supabase } from '@/lib/supabase'
import type { Challenge, GuessResult, SubmitGuessPayload } from '@/types'
import { useAuthStore } from './auth'
import { useSession } from '@/composables/useSession'

export const useChallengeStore = defineStore('challenge', () => {
  const todayChallenges = ref<Challenge[]>([])
  const submittedIds = ref<Set<string>>(new Set())
  const results = ref<Record<string, GuessResult>>({})
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function fetchTodayChallenges() {
    loading.value = true
    error.value = null
    const today = new Date().toISOString().split('T')[0]
    const { data, error: err } = await supabase
      .from('public_challenges')
      .select('*')
      .lte('release_date', today)
      .eq('status', 'active')
      .order('release_date', { ascending: false })

    if (err) {
      error.value = err.message
    } else {
      todayChallenges.value = data ?? []
    }
    loading.value = false
  }

  async function fetchChallenge(id: string): Promise<Challenge | null> {
    const { data, error: err } = await supabase
      .from('public_challenges')
      .select('*')
      .eq('id', id)
      .single()
    if (err) return null
    return data
  }

  async function checkAlreadySubmitted(challengeId: string): Promise<boolean> {
    const authStore = useAuthStore()
    const { getSessionId } = useSession()

    if (authStore.isLoggedIn && authStore.user) {
      const { data } = await supabase
        .from('guesses')
        .select('id')
        .eq('challenge_id', challengeId)
        .eq('user_id', authStore.user.id)
        .maybeSingle()
      const submitted = !!data
      if (submitted) submittedIds.value.add(challengeId)
      return submitted
    } else {
      const sessionId = getSessionId()
      const { data } = await supabase
        .from('guesses')
        .select('id')
        .eq('challenge_id', challengeId)
        .eq('anonymous_session_id', sessionId)
        .maybeSingle()
      const submitted = !!data
      if (submitted) submittedIds.value.add(challengeId)
      return submitted
    }
  }

  async function submitGuess(payload: SubmitGuessPayload): Promise<GuessResult> {
    const authStore = useAuthStore()
    const { getSessionId } = useSession()

    const body: Record<string, unknown> = {
      challenge_id: payload.challenge_id,
      guessed_lat: payload.guessed_lat,
      guessed_lng: payload.guessed_lng,
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }

    if (authStore.isLoggedIn && authStore.session?.access_token) {
      headers['Authorization'] = `Bearer ${authStore.session.access_token}`
    } else {
      body['anonymous_session_id'] = getSessionId()
    }

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
    const resp = await fetch(`${supabaseUrl}/functions/v1/submit-guess`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })

    const json = await resp.json()
    if (!resp.ok || json.error) {
      throw new Error(json.error ?? 'Submission failed')
    }

    const result: GuessResult = json.result
    results.value[payload.challenge_id] = result
    submittedIds.value.add(payload.challenge_id)
    return result
  }

  return {
    todayChallenges,
    submittedIds,
    results,
    loading,
    error,
    fetchTodayChallenges,
    fetchChallenge,
    checkAlreadySubmitted,
    submitGuess,
  }
})
