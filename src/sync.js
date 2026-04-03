/**
 * sync.js
 * Slate sync logic — timecode-based matching + metadata fallback.
 * Visual/waveform sync requires external service (see README).
 */

import { getBinItems, syncAudioByTimecode } from './premiere.js';

// ─── TIMECODE SYNC ────────────────────────────────────────────────────────────

/**
 * Main entry: find all unsynced video/audio pairs and sync them.
 * Strategy: match by embedded start timecode, then fall back to scene/take metadata.
 */
export async function syncAllByTimecode() {
  const items = await getBinItems();
  const videoItems = items.filter(i => isVideoFile(i.name));
  const audioItems = items.filter(i => isAudioFile(i.name));

  const pairs = [];
  const unmatched = [];

  for (const video of videoItems) {
    const match = findAudioMatch(video, audioItems);
    if (match) {
      pairs.push({ video, audio: match, matchMethod: match._matchMethod });
    } else {
      unmatched.push(video);
    }
  }

  return { pairs, unmatched };
}

/**
 * Execute sync for a confirmed list of pairs.
 * Returns per-pair results.
 */
export async function executeSyncPairs(pairs) {
  const results = [];
  for (const pair of pairs) {
    const result = await syncAudioByTimecode(pair.video.id, pair.audio.id);
    results.push({ ...result, pair });
  }
  return results;
}

// ─── MATCHING LOGIC ───────────────────────────────────────────────────────────

function findAudioMatch(videoItem, audioItems) {
  // 1. Timecode match (most reliable — jam-synced setups)
  if (videoItem.timecode) {
    const tcMatch = audioItems.find(a =>
      a.timecode && normTC(a.timecode) === normTC(videoItem.timecode)
    );
    if (tcMatch) return { ...tcMatch, _matchMethod: 'timecode' };
  }

  // 2. Scene + Take metadata match (slate-clapped, labeled clips)
  const vScene = videoItem.metadata?.scene;
  const vTake = videoItem.metadata?.take;
  if (vScene && vTake) {
    const metaMatch = audioItems.find(a =>
      a.metadata?.scene === vScene && a.metadata?.take === vTake
    );
    if (metaMatch) return { ...metaMatch, _matchMethod: 'scene_take' };
  }

  // 3. Name-based heuristic (e.g., "A002_C003" appears in both filenames)
  const rollCode = extractRollCode(videoItem.name);
  if (rollCode) {
    const nameMatch = audioItems.find(a => a.name.includes(rollCode));
    if (nameMatch) return { ...nameMatch, _matchMethod: 'filename' };
  }

  return null;
}

// ─── SLATE PARSING ────────────────────────────────────────────────────────────

/**
 * Parse slate info from a clip name.
 * Handles common naming conventions:
 *   A002_C003, Scene01_Take02, S1T3, etc.
 */
export function parseSlateFromName(name) {
  const patterns = [
    // ARRI/RED style: A002_C003
    { re: /([A-Z]\d{3})_C(\d{3})/i, scene: 1, take: 2 },
    // Scene/Take explicit
    { re: /Scene[\s_-]?(\d+)[\s_-]?Take[\s_-]?(\d+)/i, scene: 1, take: 2 },
    // S1T2 shorthand
    { re: /S(\d+)T(\d+)/i, scene: 1, take: 2 },
    // sc01_tk02
    { re: /sc(\d+)[\s_-]?tk(\d+)/i, scene: 1, take: 2 },
  ];

  for (const p of patterns) {
    const match = name.match(p.re);
    if (match) {
      return { scene: match[p.scene], take: match[p.take] };
    }
  }
  return null;
}

/**
 * Group project items by scene for assembly operations.
 */
export function groupByScene(items) {
  const groups = {};
  for (const item of items) {
    const slate = parseSlateFromName(item.name) || item.metadata;
    const key = slate?.scene || 'unknown';
    if (!groups[key]) groups[key] = [];
    groups[key].push({ ...item, parsedScene: slate });
  }
  return groups;
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function isVideoFile(name) {
  return /\.(mp4|mov|mxf|r3d|ari|braw|mkv|avi)$/i.test(name);
}

function isAudioFile(name) {
  return /\.(wav|aif|aiff|mp3|aac|flac|bwf)$/i.test(name);
}

function normTC(tc) {
  // Normalize timecode string for comparison: strip drop-frame semicolons, etc.
  return String(tc).replace(/;/g, ':').trim();
}

function extractRollCode(name) {
  // Extract camera roll code like "A002_C003" from filename
  const match = name.match(/([A-Z]\d{3}_C\d{3})/i);
  return match ? match[1] : null;
}
