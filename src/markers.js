/**
 * markers.js
 * Marker intelligence — read, interpret, and act on sequence markers.
 */

import { addMarker, deleteMarker } from './premiere.js';

// Marker color codes (Premiere's color index)
export const MARKER_COLORS = {
  red: 0,      // flag / problem
  orange: 1,   // hero take
  yellow: 2,   // cut point
  green: 3,    // approved / selects
  blue: 4,     // sync point
  purple: 5,   // music / SFX
  pink: 6,
  cyan: 7,
};

// ─── INTERPRET MARKER TEXT ────────────────────────────────────────────────────

/**
 * Analyze a marker's name/comment and return intent tags.
 * These are passed to Claude so it understands what editor notes mean.
 */
export function interpretMarker(marker) {
  const text = `${marker.name} ${marker.comment}`.toLowerCase();
  const tags = [];

  if (/hero|best|use this|keep|selects?/i.test(text)) tags.push('hero_take');
  if (/cut|remove|delete|lose|trim/i.test(text)) tags.push('cut_instruction');
  if (/sync|match|align/i.test(text)) tags.push('sync_point');
  if (/flub|mistake|ng|no good|bad/i.test(text)) tags.push('bad_take');
  if (/music|sfx|fx|sound/i.test(text)) tags.push('audio_note');
  if (/vfx|effect|comp/i.test(text)) tags.push('vfx_note');
  if (/interview|talking head|on cam/i.test(text)) tags.push('interview');
  if (/broll|b-roll|cutaway/i.test(text)) tags.push('broll');
  if (/chapter|section|scene/i.test(text)) tags.push('chapter');

  return { ...marker, tags };
}

/**
 * Summarize all markers for inclusion in Claude's context prompt.
 */
export function summarizeMarkersForPrompt(markers) {
  if (!markers.length) return 'No markers in sequence.';

  const interpreted = markers.map(interpretMarker);
  const lines = interpreted.map(m => {
    const tagStr = m.tags.length ? ` [${m.tags.join(', ')}]` : '';
    return `  • ${m.timecode} — "${m.name}"${tagStr}${m.comment ? `: ${m.comment}` : ''}`;
  });

  return `Markers (${markers.length}):\n${lines.join('\n')}`;
}

// ─── MARKER OPERATIONS ────────────────────────────────────────────────────────

export async function markHeroTake(timeSeconds, clipName) {
  return addMarker(timeSeconds, 'HERO TAKE', clipName, MARKER_COLORS.orange);
}

export async function markCutPoint(timeSeconds, note = '') {
  return addMarker(timeSeconds, 'CUT', note, MARKER_COLORS.yellow);
}

export async function markSyncPoint(timeSeconds, note = '') {
  return addMarker(timeSeconds, 'SYNC', note, MARKER_COLORS.blue);
}

export async function markProblem(timeSeconds, note = '') {
  return addMarker(timeSeconds, 'PROBLEM', note, MARKER_COLORS.red);
}

/**
 * Return all "cut instruction" markers — used to auto-execute cuts from notes.
 */
export function getCutMarkers(markers) {
  return markers
    .map(interpretMarker)
    .filter(m => m.tags.includes('cut_instruction'));
}

/**
 * Return all "hero take" markers — used for rough cut assembly.
 */
export function getHeroMarkers(markers) {
  return markers
    .map(interpretMarker)
    .filter(m => m.tags.includes('hero_take'));
}
