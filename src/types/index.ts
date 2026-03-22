export interface Challenge {
  id: string
  title: string
  image_url: string
  release_date: string          // YYYY-MM-DD
  status: 'scheduled' | 'active' | 'archived'
  difficulty: 'easy' | 'medium' | 'hard' | null
  hint: string | null
  // target_lat and target_lng are NEVER sent to the client before submission
}

export interface GuessResult {
  id: string
  challenge_id: string
  distance_km: number
  score: number
  feedback: string
  rank: number | null
  guessed_lat: number
  guessed_lng: number
  // Revealed only after submission:
  target_lat: number
  target_lng: number
}

export interface LeaderboardEntry {
  rank: number
  display_name: string
  distance_km: number
  score: number
  guessed_at: string
  is_anonymous: boolean
}

export interface Profile {
  id: string
  username: string | null
  created_at: string
}

export interface PastGuess {
  id: string
  challenge_id: string
  challenge_title: string
  distance_km: number
  score: number
  feedback: string
  guessed_at: string
  guessed_lat: number
  guessed_lng: number
  target_lat: number
  target_lng: number
}

export interface SubmitGuessPayload {
  challenge_id: string
  guessed_lat: number
  guessed_lng: number
  anonymous_session_id?: string
}

export interface SubmitGuessResponse {
  success: boolean
  result?: GuessResult
  error?: string
}
