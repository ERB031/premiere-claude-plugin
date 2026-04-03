/**
 * commands.js
 * Parses Claude's structured response and executes timeline operations.
 * Claude is prompted to respond with a JSON command block + human explanation.
 */

import * as Premiere from './premiere.js';
import * as Sync from './sync.js';
import * as Markers from './markers.js';

// ─── COMMAND EXECUTOR ─────────────────────────────────────────────────────────

/**
 * Main entry: parse Claude's response and execute any commands found.
 * Claude returns: { message: string, commands: Command[] }
 */
export async function executeCommands(claudeResponse, onProgress) {
  const { commands = [] } = claudeResponse;
  const results = [];

  for (const cmd of commands) {
    onProgress?.(`Executing: ${cmd.type}...`);
    try {
      const result = await dispatchCommand(cmd);
      results.push({ cmd, result, success: true });
    } catch (err) {
      results.push({ cmd, result: { message: err.message }, success: false });
    }
  }

  return results;
}

async function dispatchCommand(cmd) {
  switch (cmd.type) {

    // ── CUTS ──────────────────────────────────────────────
    case 'CUT_AT_TIME':
      return Premiere.cutAllTracksAtTime(cmd.timeSeconds);

    case 'CUT_CLIP':
      return Premiere.cutClipAtTime(cmd.trackType, cmd.trackIndex, cmd.clipIndex, cmd.timeSeconds);

    // ── TRIM ──────────────────────────────────────────────
    case 'TRIM_IN':
      return Premiere.trimClipIn(cmd.trackType, cmd.trackIndex, cmd.clipIndex, cmd.newInSeconds);

    case 'TRIM_OUT':
      return Premiere.trimClipOut(cmd.trackType, cmd.trackIndex, cmd.clipIndex, cmd.newOutSeconds);

    // ── MOVE ──────────────────────────────────────────────
    case 'MOVE_CLIP':
      return Premiere.moveClipToTime(cmd.trackType, cmd.trackIndex, cmd.clipIndex, cmd.newStartSeconds);

    // ── DELETE ─────────────────────────────────────────────
    case 'DELETE_CLIP':
      return Premiere.deleteClip(cmd.trackType, cmd.trackIndex, cmd.clipIndex);

    // ── MARKERS ────────────────────────────────────────────
    case 'ADD_MARKER':
      return Premiere.addMarker(cmd.timeSeconds, cmd.name, cmd.comment || '', cmd.colorIndex || 0);

    case 'DELETE_MARKER':
      return Premiere.deleteMarker(cmd.markerId);

    case 'MARK_HERO':
      return Markers.markHeroTake(cmd.timeSeconds, cmd.clipName || '');

    case 'MARK_CUT':
      return Markers.markCutPoint(cmd.timeSeconds, cmd.note || '');

    case 'MARK_SYNC':
      return Markers.markSyncPoint(cmd.timeSeconds, cmd.note || '');

    // ── SYNC ───────────────────────────────────────────────
    case 'SYNC_BY_TIMECODE':
      return Premiere.syncAudioByTimecode(cmd.videoClipId, cmd.audioClipId);

    case 'SYNC_ALL':
      const pairs = await Sync.syncAllByTimecode();
      return Sync.executeSyncPairs(pairs.pairs);

    // ── SEQUENCE ───────────────────────────────────────────
    case 'CREATE_SEQUENCE':
      return Premiere.createNewSequence(cmd.name);

    case 'INSERT_CLIP':
      return Premiere.insertClipAtTime(cmd.projectItemId, cmd.trackIndex, cmd.timeSeconds);

    // ── EXECUTE CUTS FROM MARKERS ──────────────────────────
    case 'EXECUTE_MARKER_CUTS': {
      const state = await Premiere.getActiveSequenceState();
      const cutMarkers = Markers.getCutMarkers(state.markers);
      const cutResults = [];
      for (const m of cutMarkers) {
        const r = await Premiere.cutAllTracksAtTime(m.start);
        cutResults.push(r);
      }
      return { success: true, message: `Executed ${cutResults.length} cuts from markers`, results: cutResults };
    }

    default:
      return { success: false, message: `Unknown command type: ${cmd.type}` };
  }
}

// ─── COMMAND SCHEMA REFERENCE ─────────────────────────────────────────────────
// Included in Claude's system prompt so it knows what to emit.

export const COMMAND_SCHEMA = `
You can control the Premiere Pro timeline by including a "commands" array in your JSON response.
Each command object must have a "type" field. Available commands:

CUT_AT_TIME        { type, timeSeconds }
CUT_CLIP           { type, trackType("video"|"audio"), trackIndex, clipIndex, timeSeconds }
TRIM_IN            { type, trackType, trackIndex, clipIndex, newInSeconds }
TRIM_OUT           { type, trackType, trackIndex, clipIndex, newOutSeconds }
MOVE_CLIP          { type, trackType, trackIndex, clipIndex, newStartSeconds }
DELETE_CLIP        { type, trackType, trackIndex, clipIndex }
ADD_MARKER         { type, timeSeconds, name, comment, colorIndex }
DELETE_MARKER      { type, markerId }
MARK_HERO          { type, timeSeconds, clipName }
MARK_CUT           { type, timeSeconds, note }
MARK_SYNC          { type, timeSeconds, note }
SYNC_BY_TIMECODE   { type, videoClipId, audioClipId }
SYNC_ALL           { type }
CREATE_SEQUENCE    { type, name }
INSERT_CLIP        { type, projectItemId, trackIndex, timeSeconds }
EXECUTE_MARKER_CUTS { type }

Always include a "message" field (string) with a plain-English explanation of what you're doing.
Always include a "requiresConfirmation" boolean — set true for destructive operations (delete, major reorder).
`;
