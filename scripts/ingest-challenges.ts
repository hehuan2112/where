#!/usr/bin/env bun
/**
 * ingest-challenges.ts
 *
 * Administrative CLI for inserting/upserting challenge records into Supabase.
 *
 * Usage:
 *   bun run scripts/ingest-challenges.ts [options]
 *
 * Options:
 *   --manifest <path>   Path to the JSON manifest file (default: ./scripts/challenges/manifest.json)
 *   --dry-run           Validate and preview without inserting
 *   --upload-images     Upload local image files to Supabase Storage (optional)
 *   --help              Show this help
 *
 * Auth:
 *   Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from environment or .env.local
 *
 * Format:
 *   JSON array where each entry has:
 *   - slug          string  Unique external key used for idempotent upserts
 *   - title         string  Human-readable challenge name
 *   - image_url     string  URL or local file path to image
 *   - release_date  string  YYYY-MM-DD
 *   - status        string  'scheduled' | 'active' | 'archived'
 *   - target_lat    number  True latitude  (-90 … 90)
 *   - target_lng    number  True longitude (-180 … 180)
 *   - difficulty?   string  'easy' | 'medium' | 'hard'
 *   - hint?         string  Optional hint shown to players
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve, extname, basename } from 'path'

// ── Types ────────────────────────────────────────────────────

interface ManifestEntry {
  slug: string
  title: string
  image_url: string
  release_date: string
  status: 'scheduled' | 'active' | 'archived'
  difficulty?: 'easy' | 'medium' | 'hard'
  hint?: string
  target_lat: number
  target_lng: number
}

interface IngestResult {
  slug: string
  action: 'inserted' | 'updated' | 'skipped' | 'error'
  reason?: string
}

// ── Config ───────────────────────────────────────────────────

function loadEnv() {
  // Try .env.local first, then .env
  for (const envFile of ['.env.local', '.env']) {
    const path = resolve(process.cwd(), envFile)
    if (existsSync(path)) {
      const content = readFileSync(path, 'utf-8')
      for (const line of content.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const [key, ...rest] = trimmed.split('=')
        const value = rest.join('=').replace(/^["']|["']$/g, '')
        if (key && !(key in process.env)) {
          process.env[key] = value
        }
      }
      break
    }
  }
}

// ── Validation ───────────────────────────────────────────────

const VALID_STATUSES = new Set(['scheduled', 'active', 'archived'])
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard'])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function validateEntry(entry: unknown, index: number): ManifestEntry {
  const e = entry as Record<string, unknown>
  const errors: string[] = []

  if (!e.slug || typeof e.slug !== 'string' || e.slug.trim() === '')
    errors.push('slug is required')

  if (!e.title || typeof e.title !== 'string' || e.title.trim() === '')
    errors.push('title is required')

  if (!e.image_url || typeof e.image_url !== 'string' || e.image_url.trim() === '')
    errors.push('image_url is required')

  if (!e.release_date || typeof e.release_date !== 'string' || !DATE_RE.test(e.release_date))
    errors.push(`release_date must be YYYY-MM-DD (got: ${e.release_date})`)
  else {
    const d = new Date(e.release_date)
    if (isNaN(d.getTime())) errors.push('release_date is not a valid calendar date')
  }

  if (!e.status || !VALID_STATUSES.has(e.status as string))
    errors.push(`status must be one of: ${[...VALID_STATUSES].join(', ')}`)

  if (typeof e.target_lat !== 'number' || e.target_lat < -90 || e.target_lat > 90)
    errors.push(`target_lat must be a number -90…90 (got: ${e.target_lat})`)

  if (typeof e.target_lng !== 'number' || e.target_lng < -180 || e.target_lng > 180)
    errors.push(`target_lng must be a number -180…180 (got: ${e.target_lng})`)

  if (e.difficulty !== undefined && !VALID_DIFFICULTIES.has(e.difficulty as string))
    errors.push(`difficulty must be one of: ${[...VALID_DIFFICULTIES].join(', ')}`)

  if (errors.length > 0) {
    throw new Error(`Entry[${index}] (slug: "${e.slug ?? '?'}"): ${errors.join('; ')}`)
  }

  return e as unknown as ManifestEntry
}

// ── Image upload ─────────────────────────────────────────────

async function uploadLocalImage(
  supabase: ReturnType<typeof createClient>,
  localPath: string,
): Promise<string> {
  const bucket = 'challenge-images'
  const name = basename(localPath)
  const ext = extname(name).toLowerCase()
  const mimeTypes: Record<string, string> = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  }
  const contentType = mimeTypes[ext] ?? 'application/octet-stream'

  const fileBytes = readFileSync(localPath)
  const { error } = await supabase.storage
    .from(bucket)
    .upload(name, fileBytes, { contentType, upsert: true })

  if (error) throw new Error(`Storage upload failed for "${localPath}": ${error.message}`)

  const { data } = supabase.storage.from(bucket).getPublicUrl(name)
  return data.publicUrl
}

// ── Main ─────────────────────────────────────────────────────

async function main() {
  loadEnv()

  const args = process.argv.slice(2)
  const helpIdx = args.indexOf('--help')
  if (helpIdx !== -1) {
    console.log(`
Usage: bun run scripts/ingest-challenges.ts [options]

Options:
  --manifest <path>   Path to JSON manifest (default: ./scripts/challenges/manifest.json)
  --dry-run           Validate only, no DB writes
  --upload-images     Upload local image files to Supabase Storage
  --help              Show this help
`)
    process.exit(0)
  }

  const dryRun = args.includes('--dry-run')
  const uploadImages = args.includes('--upload-images')

  const manifestIdx = args.indexOf('--manifest')
  const manifestPath = manifestIdx !== -1 && args[manifestIdx + 1]
    ? resolve(args[manifestIdx + 1])
    : resolve(process.cwd(), 'scripts/challenges/manifest.json')

  // ── Load manifest ──────────────────────────────────────────
  if (!existsSync(manifestPath)) {
    console.error(`❌  Manifest not found: ${manifestPath}`)
    process.exit(1)
  }

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf-8'))
  } catch (e) {
    console.error(`❌  Failed to parse manifest JSON: ${(e as Error).message}`)
    process.exit(1)
  }

  if (!Array.isArray(raw)) {
    console.error('❌  Manifest must be a JSON array')
    process.exit(1)
  }

  // ── Validate all entries first (fail fast) ─────────────────
  console.log(`\n📋  Validating ${raw.length} challenge(s)…\n`)
  const entries: ManifestEntry[] = []
  let validationFailed = false
  for (let i = 0; i < raw.length; i++) {
    try {
      entries.push(validateEntry(raw[i], i))
      console.log(`  ✓  [${i}] ${(raw[i] as Record<string,string>).slug}`)
    } catch (e) {
      console.error(`  ✗  ${(e as Error).message}`)
      validationFailed = true
    }
  }

  // Check for duplicate slugs in manifest
  const slugSet = new Set<string>()
  for (const e of entries) {
    if (slugSet.has(e.slug)) {
      console.error(`  ✗  Duplicate slug in manifest: "${e.slug}"`)
      validationFailed = true
    }
    slugSet.add(e.slug)
  }

  if (validationFailed) {
    console.error('\n❌  Validation failed. Fix errors above and retry.\n')
    process.exit(1)
  }
  console.log('\n✅  All entries valid.\n')

  if (dryRun) {
    console.log('🔍  Dry-run mode — no changes written to database.\n')
    console.log('Would upsert:')
    for (const e of entries) {
      console.log(`  • ${e.slug}  [${e.release_date}]  ${e.title}`)
    }
    process.exit(0)
  }

  // ── Connect to Supabase ────────────────────────────────────
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    console.error('❌  Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  })

  // ── Ingest each entry ─────────────────────────────────────
  console.log(`🚀  Ingesting ${entries.length} challenge(s)…\n`)
  const results: IngestResult[] = []

  for (const entry of entries) {
    let imageUrl = entry.image_url

    // Upload local image if needed
    if (uploadImages && !imageUrl.startsWith('http')) {
      const localPath = resolve(process.cwd(), imageUrl)
      try {
        imageUrl = await uploadLocalImage(supabase, localPath)
        console.log(`  📸  Uploaded image: ${localPath} → ${imageUrl}`)
      } catch (e) {
        console.error(`  ⚠️   ${(e as Error).message}`)
        results.push({ slug: entry.slug, action: 'error', reason: (e as Error).message })
        continue
      }
    }

    const record = {
      title: entry.title,
      image_url: imageUrl,
      release_date: entry.release_date,
      status: entry.status,
      difficulty: entry.difficulty ?? null,
      hint: entry.hint ?? null,
      target_lat: entry.target_lat,
      target_lng: entry.target_lng,
      // Store slug in a separate metadata field; alternatively use a slug column
      // For this MVP we match on (title, release_date) for idempotency
    }

    // Idempotent upsert: match on release_date + title as natural composite key
    // (A more robust approach would add a slug column to the challenges table)
    const { data: existing } = await supabase
      .from('challenges')
      .select('id')
      .eq('release_date', entry.release_date)
      .eq('title', entry.title)
      .maybeSingle()

    if (existing) {
      const { error } = await supabase
        .from('challenges')
        .update(record)
        .eq('id', existing.id)

      if (error) {
        console.error(`  ✗  ${entry.slug}: ${error.message}`)
        results.push({ slug: entry.slug, action: 'error', reason: error.message })
      } else {
        console.log(`  ↻  ${entry.slug}: updated`)
        results.push({ slug: entry.slug, action: 'updated' })
      }
    } else {
      const { error } = await supabase.from('challenges').insert(record)
      if (error) {
        console.error(`  ✗  ${entry.slug}: ${error.message}`)
        results.push({ slug: entry.slug, action: 'error', reason: error.message })
      } else {
        console.log(`  ✓  ${entry.slug}: inserted`)
        results.push({ slug: entry.slug, action: 'inserted' })
      }
    }
  }

  // ── Summary ────────────────────────────────────────────────
  const inserted = results.filter((r) => r.action === 'inserted').length
  const updated  = results.filter((r) => r.action === 'updated').length
  const errors   = results.filter((r) => r.action === 'error').length

  console.log(`
──────────────────────────────
  Inserted : ${inserted}
  Updated  : ${updated}
  Errors   : ${errors}
──────────────────────────────
`)

  process.exit(errors > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error('Fatal:', e)
  process.exit(1)
})
