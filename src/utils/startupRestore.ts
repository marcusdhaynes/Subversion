import type { SubtitleProject, SubtitleTrackType } from '../types/subtitle';

type DisplayTrack = { title: string; language?: string; trackType?: SubtitleTrackType };
type DatabaseStamp = DisplayTrack & { lastSavedAt?: number };
const stamp = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

// Exact normalized identity, deliberately NOT mediaDatabase's fuzzy substring match.
// Imported file suffixes and punctuation may differ from the database's display title.
function exactTitle(value: string): string {
  return value.normalize('NFKC').toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/\.(ar|en|es|fr|de|ja|zh|ko|it|ru|pt|hi)(\.|$)/i, '')
    .replace(/\s*-\s*[a-z]+ \([a-z]+\)$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export function sameStartupTrack(a: DisplayTrack, b: DisplayTrack): boolean {
  const title = exactTitle(a.title || '');
  return !!title && title === exactTitle(b.title || '') &&
    (a.language || 'en').toLowerCase() === (b.language || 'en').toLowerCase() &&
    (a.trackType || 'Normal') === (b.trackType || 'Normal');
}
function usableProject(value: unknown): value is SubtitleProject {
  if (!value || typeof value !== 'object') return false;
  const p = value as SubtitleProject;
  return typeof p.title === 'string' && !!p.title.trim() &&
    Array.isArray(p.lines) && p.lines.length > 0 && stamp(p.updatedAt) > 0;
}

/** Read the same two project caches that useRealtimeSync initializes.
 * Read after asynchronous startup requests so a recent local edit cannot be missed.
 */
export function readPersistedStartupProject(storage: Pick<Storage,'getItem'>): SubtitleProject | null {
  let newest: SubtitleProject | null = null;
  for (const key of ['subflow_last_project_v1', 'subflow_project_cache']) {
    try {
      const raw = storage.getItem(key);
      const p: unknown = raw ? JSON.parse(raw) : null;
      if (usableProject(p) && (!newest || stamp(p.updatedAt) > stamp(newest.updatedAt))) newest = p;
    } catch { /* invalid/unavailable cache: try the other one */ }
  }
  return newest;
}

/** Startup already rendered the local project via useRealtimeSync.
 * Do not call replaceProject with an older same-track server/session or database
 * copy (or a fuzzy match to a different title). Preserve local on equal clocks.
 * Explicit different-track restore and genuinely newer same-track data remain
 * eligible under the existing flow. A project changed during this async mount
 * is already live in the editor and must not be replaced by the initial restore.
 */
export function keepLocalProjectAtStartup(
  local: SubtitleProject | null,
  initial: SubtitleProject,
  restored: SubtitleProject | null,
  database: DatabaseStamp | null
): boolean {
  if (!usableProject(local)) return false;
  const localTime = stamp(local.updatedAt);
  if (localTime > stamp(initial.updatedAt)) return true;
  const target = restored || initial;
  if (!sameStartupTrack(local, target)) return false;
  if (restored && stamp(restored.updatedAt) > localTime) return false;
  if (database && sameStartupTrack(local, database) && stamp(database.lastSavedAt) > localTime) return false;
  return true;
}
