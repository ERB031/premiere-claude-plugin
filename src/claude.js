/**
 * claude.js
 * Claude API integration — builds context from sequence state, sends messages,
 * parses structured responses.
 */

import { getActiveSequenceState } from './premiere.js';
import { summarizeMarkersForPrompt } from './markers.js';
import { COMMAND_SCHEMA } from './commands.js';

const CLAUDE_API = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-20250514';

// ─── SYSTEM PROMPT ────────────────────────────────────────────────────────────

function buildSystemPrompt(sequenceState) {
  const tracks = sequenceState?.tracks || [];
  const videoTracks = tracks.filter(t => t.type === 'video');
  const audioTracks = tracks.filter(t => t.type === 'audio');

  const trackSummary = [
    ...videoTracks.map(t => {
      const clips = t.clips.map((c, i) =>
        `    [${i}] "${c.name}" | ${c.timecode.start}→${c.timecode.end} | id:${c.id}`
      ).join('\n');
      return `  Video Track ${t.index} (${t.name}):\n${clips || '    (empty)'}`;
    }),
    ...audioTracks.map(t => {
      const clips = t.clips.map((c, i) =>
        `    [${i}] "${c.name}" | ${c.timecode.start}→${c.timecode.end} | id:${c.id}`
      ).join('\n');
      return `  Audio Track ${t.index} (${t.name}):\n${clips || '    (empty)'}`;
    }),
  ].join('\n');

  const markerSummary = summarizeMarkersForPrompt(sequenceState?.markers || []);

  return `You are an expert assistant editor working inside Adobe Premiere Pro. You have direct control over the active timeline and help the editor make cuts, trim clips, reorder footage, sync audio to video, and interpret marker notes.

You are precise, efficient, and speak like a seasoned assistant editor — not a chatbot. When the editor asks you to do something, you do it. When something is ambiguous, you ask one clear question. You never over-explain.

## CURRENT SEQUENCE STATE
Sequence: ${sequenceState?.sequenceName || 'No active sequence'}
Duration: ${sequenceState?.duration ? `${sequenceState.duration.toFixed(2)}s` : 'unknown'}
Frame Rate: ${sequenceState?.frameRate || 'unknown'} fps

${trackSummary}

${markerSummary}

## RESPONSE FORMAT
Always respond with a JSON object (no markdown, no backticks) with these fields:
{
  "message": "Plain English explanation of what you did or are about to do",
  "requiresConfirmation": false,
  "commands": []
}

If you need clarification before acting, set commands to [] and ask in message.
If the action is destructive (deletes clips, major reorder), set requiresConfirmation: true.

## COMMAND REFERENCE
${COMMAND_SCHEMA}

## NOTES ON SLATE SYNC
Timecode-based sync: reliable when camera and audio recorder share timecode source.
Scene/take metadata sync: works when clips are labeled (e.g., A002_C003, Scene01_Take02).
Filename matching: fallback — extracts roll codes from filenames.
Visual/waveform sync: NOT available in this version. Requires external service.

## ASSISTANT EDITOR CONVENTIONS
- "Selects" = hero takes flagged with orange markers
- "NG" or "no good" = bad takes to cut
- "A-roll" = primary interview/dialogue footage
- "B-roll" = cutaway / supporting footage
- Rough cut: assemble selects in scene/take order
- When in doubt about a destructive action, flag it for confirmation`;
}

// ─── SEND MESSAGE ─────────────────────────────────────────────────────────────

export async function sendMessage(apiKey, conversationHistory, userMessage) {
  // Refresh sequence state on every message — timeline may have changed
  const sequenceState = await getActiveSequenceState();
  const systemPrompt = buildSystemPrompt(sequenceState);

  const response = await fetch(CLAUDE_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1500,
      system: systemPrompt,
      messages: [
        ...conversationHistory,
        { role: 'user', content: userMessage }
      ],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error?.message || `API error ${response.status}`);
  }

  const data = await response.json();
  const rawText = data.content?.[0]?.text || '{}';

  // Parse JSON response from Claude
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Claude responded in plain text — wrap it
    parsed = { message: rawText, commands: [], requiresConfirmation: false };
  }

  return { parsed, sequenceState, rawText };
}
