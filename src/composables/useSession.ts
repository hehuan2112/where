/**
 * Manages a stable anonymous session ID stored in localStorage.
 * Used to track anonymous submissions so a user can't submit twice.
 */

const SESSION_KEY = 'where_anon_session_id'

function generateId(): string {
  return crypto.randomUUID()
}

export function useSession() {
  function getSessionId(): string {
    let id = localStorage.getItem(SESSION_KEY)
    if (!id) {
      id = generateId()
      localStorage.setItem(SESSION_KEY, id)
    }
    return id
  }

  function clearSession(): void {
    localStorage.removeItem(SESSION_KEY)
  }

  return { getSessionId, clearSession }
}
