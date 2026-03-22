/**
 * submit-guess — Supabase Edge Function
 *
 * Security contract:
 *  - Target coordinates are NEVER sent to the client.
 *  - This function is the ONLY place that reads challenges.target_lat/lng.
 *  - Uses the service-role key (server-side only) for DB access.
 *  - Validates identity (JWT auth or anonymous session ID).
 *  - Enforces one submission per challenge per identity.
 */

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// ── Haversine distance (km) ───────────────────────────────────
function haversineKm(
  lat1: number, lng1: number,
  lat2: number, lng2: number,
): number {
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}
function toRad(deg: number) { return (deg * Math.PI) / 180 }

// ── Metaphorical feedback ─────────────────────────────────────
function distanceFeedback(km: number): string {
  if (km < 1)    return "Spot on! You're basically standing there."
  if (km < 10)   return "Just a short walk away — close enough to smell the coffee."
  if (km < 50)   return "A quick drive would get you there in under an hour."
  if (km < 300)  return "A solid road trip — pack some snacks."
  if (km < 1000) return "You'd be driving most of the day to get there."
  if (km < 3000) return "Better book a flight — that's a serious journey."
  if (km < 8000) return "You're on a different continent entirely."
  return "That's almost halfway around the world."
}

// ── Scoring: 5000 max, linear decay, floor at 0 ───────────────
function calculateScore(km: number): number {
  return Math.max(0, Math.round(5000 - km * 1.5))
}

// ── Main handler ─────────────────────────────────────────────
serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  // ── Parse body ───────────────────────────────────────────
  let body: {
    challenge_id?: string
    guessed_lat?: number
    guessed_lng?: number
    anonymous_session_id?: string
  }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  const { challenge_id, guessed_lat, guessed_lng, anonymous_session_id } = body

  // Basic input validation
  if (!challenge_id || typeof challenge_id !== 'string') {
    return json({ error: 'challenge_id is required' }, 400)
  }
  if (
    typeof guessed_lat !== 'number' || typeof guessed_lng !== 'number' ||
    guessed_lat < -90 || guessed_lat > 90 ||
    guessed_lng < -180 || guessed_lng > 180
  ) {
    return json({ error: 'Invalid coordinates' }, 400)
  }

  // ── Determine identity ───────────────────────────────────
  // Service-role client for all DB ops (bypasses RLS — intentional here)
  const supabaseAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )

  let user_id: string | null = null
  const authHeader = req.headers.get('Authorization')

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7)
    // Verify JWT with anon client (validates signature against project secret)
    const supabaseAnon = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { auth: { persistSession: false } },
    )
    const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token)
    if (authError || !user) {
      return json({ error: 'Invalid auth token' }, 401)
    }
    user_id = user.id
  }

  // If not logged in, require an anonymous session ID
  const anonId = user_id ? null : (anonymous_session_id ?? null)
  if (!user_id && !anonId) {
    return json({ error: 'Identity required: provide Authorization header or anonymous_session_id' }, 400)
  }
  if (anonId && (typeof anonId !== 'string' || anonId.length < 8 || anonId.length > 64)) {
    return json({ error: 'Invalid anonymous_session_id' }, 400)
  }

  // ── Load challenge (including secret coordinates) ────────
  const { data: challenge, error: challengeErr } = await supabaseAdmin
    .from('challenges')
    .select('id, status, release_date, target_lat, target_lng')
    .eq('id', challenge_id)
    .single()

  if (challengeErr || !challenge) {
    return json({ error: 'Challenge not found' }, 404)
  }
  if (challenge.status !== 'active') {
    return json({ error: 'Challenge is not currently active' }, 400)
  }
  // Extra sanity: release date must be today or in the past
  const today = new Date().toISOString().split('T')[0]
  if (challenge.release_date > today) {
    return json({ error: 'Challenge has not been released yet' }, 400)
  }

  // ── Check for duplicate submission ───────────────────────
  const dupQuery = supabaseAdmin.from('guesses').select('id').eq('challenge_id', challenge_id)
  const { data: existing } = user_id
    ? await dupQuery.eq('user_id', user_id).maybeSingle()
    : await dupQuery.eq('anonymous_session_id', anonId!).maybeSingle()

  if (existing) {
    return json({ error: 'You have already submitted for this challenge' }, 409)
  }

  // ── Compute result ───────────────────────────────────────
  const distance_km = haversineKm(
    guessed_lat, guessed_lng,
    challenge.target_lat, challenge.target_lng,
  )
  const score = calculateScore(distance_km)
  const feedback = distanceFeedback(distance_km)

  // ── Persist the guess ────────────────────────────────────
  const insertPayload: Record<string, unknown> = {
    challenge_id,
    guessed_lat,
    guessed_lng,
    distance_km: Math.round(distance_km * 10) / 10,
    score,
    feedback,
    // Store revealed coords so we can show them post-submission
    target_lat: challenge.target_lat,
    target_lng: challenge.target_lng,
  }
  if (user_id) insertPayload.user_id = user_id
  else insertPayload.anonymous_session_id = anonId

  const { data: guess, error: insertErr } = await supabaseAdmin
    .from('guesses')
    .insert(insertPayload)
    .select('id, challenge_id, distance_km, score, feedback, guessed_lat, guessed_lng, target_lat, target_lng, created_at')
    .single()

  if (insertErr || !guess) {
    // Could be a race-condition duplicate
    if (insertErr?.code === '23505') {
      return json({ error: 'You have already submitted for this challenge' }, 409)
    }
    console.error('Insert error:', insertErr)
    return json({ error: 'Failed to save guess' }, 500)
  }

  // ── Compute rank ─────────────────────────────────────────
  const { count } = await supabaseAdmin
    .from('guesses')
    .select('id', { count: 'exact', head: true })
    .eq('challenge_id', challenge_id)
    .lte('distance_km', guess.distance_km)

  const rank = count ?? null

  // ── Return safe response (no secret coordinates beyond what we stored) ──
  return json({
    success: true,
    result: {
      id: guess.id,
      challenge_id: guess.challenge_id,
      distance_km: guess.distance_km,
      score: guess.score,
      feedback: guess.feedback,
      rank,
      guessed_lat: guess.guessed_lat,
      guessed_lng: guess.guessed_lng,
      // Reveal target only AFTER submission is safely stored
      target_lat: guess.target_lat,
      target_lng: guess.target_lng,
    },
  })
})

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}
