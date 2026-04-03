# Claude Editor — Premiere Pro Plugin

An AI assistant editor panel for Premiere Pro, powered by Claude. Chat naturally to cut, trim, reorder, sync audio, and interpret marker notes directly on your timeline.

---

## Installation

### Requirements
- Adobe Premiere Pro 2024+ (UXP v7+)
- Anthropic API key (console.anthropic.com)

### Steps

1. **Enable UXP Developer Mode in Premiere**
   - Premiere Pro → Preferences → General → Enable Developer Mode (or via UXP Developer Tool)

2. **Open UXP Developer Tool**
   - Window → Extensions → UXP Developer Tool
   - (Install from Adobe Exchange if not present)

3. **Load the plugin**
   - In UXP Developer Tool → Add Plugin → select this folder's `manifest.json`
   - Click "Load"

4. **Open the panel**
   - Window → Extensions → Claude Editor

5. **Add your API key**
   - Click ⚙ (settings) or paste key in the setup bar
   - Key is stored locally in the plugin only

---

## What It Can Do

### Timeline Operations
- Cut clips at any timecode
- Trim in/out points
- Move and reorder clips
- Delete clips (with confirmation)
- Insert project bin items at specific times

### Marker Intelligence
- Read all sequence markers and interpret editor notes
- Execute cuts from "CUT" or "remove" markers
- Flag hero takes, sync points, problems
- Add colored markers programmatically

### Audio Sync
**Timecode-based** (fully automated)
- Matches dual-system audio to video when both share timecode source (jam sync)

**Scene/Take metadata** (semi-automated)
- Matches by embedded Scene/Take fields — common in properly labeled ARRI, RED, Sony FX footage
- Works with naming conventions: `A002_C003`, `Scene01_Take02`, `S1T2`

**Filename heuristic** (fallback)
- Extracts roll codes from filenames for loose matching

### NOT Supported (V2 Roadmap)
- Visual slate detection (requires external CV service)
- Waveform/audio fingerprint sync (requires external audio processing server)
- Multicam sequence auto-creation

---

## Quick Commands

| Button | Sends |
|--------|-------|
| Sync Audio | `Sync all audio to video by timecode` |
| Read Markers | `Show me all markers and what they mean` |
| Execute Cuts | `Execute all cut markers on the timeline` |
| Rough Cut | `Assemble a rough cut from hero takes` |
| Timeline Status | `What is on my timeline right now?` |

---

## Example Prompts

```
Cut the interview clip at 00:01:23:12 and trim the head by 2 seconds

Sync all audio from scene 3 to the camera footage

I have markers labeled "CUT HERE" — execute all of them

Move the B-roll after the second interview clip

Show me which clips don't have matching audio

Add a hero take marker at 00:02:15:00 for the wide shot
```

---

## File Structure

```
premiere-claude-plugin/
├── manifest.json       UXP plugin manifest (Premiere 2024+)
├── index.html          Panel UI + orchestration
├── src/
│   ├── premiere.js     All ppro.* API bindings
│   ├── claude.js       Claude API integration + context builder
│   ├── commands.js     Command parser & executor
│   ├── sync.js         Timecode/slate sync logic
│   └── markers.js      Marker intelligence
└── README.md
```

---

## Architecture Notes

Every message to Claude includes a **fresh snapshot of the active sequence state** — all tracks, clips with timecodes and IDs, and all markers with interpreted intent tags. Claude responds with a structured JSON object containing a natural language message + an array of executable commands.

Destructive operations (delete, major reorders) are flagged `requiresConfirmation: true` and shown with an Execute/Cancel prompt before anything touches the timeline.

---

## Waveform Sync (V2 — External Service)

To add visual slate detection or waveform-based sync, you'd run a local Python service:

```python
# sync_server.py sketch
# Uses librosa for audio fingerprinting
# Accepts video + audio paths, returns frame-accurate offset in milliseconds
# Plugin calls localhost:5000/sync with clip paths
```

The plugin architecture already has the hook for this in `sync.js` — it's a drop-in addition.
