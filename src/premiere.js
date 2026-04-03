/**
 * premiere.js
 * All Premiere Pro UXP/ppro API bindings.
 * This is the single layer that touches the timeline — all other modules call through here.
 */

const ppro = window.require && window.require('premierepro');

// ─── SEQUENCE STATE ───────────────────────────────────────────────────────────

export async function getActiveSequenceState() {
  const app = ppro?.app;
  if (!app) return getMockState(); // dev fallback

  const project = app.project;
  const sequence = project.activeSequence;
  if (!sequence) return null;

  const tracks = [];

  // Video tracks
  for (let v = 0; v < sequence.videoTracks.numTracks; v++) {
    const track = sequence.videoTracks[v];
    const clips = [];
    for (let c = 0; c < track.clips.numItems; c++) {
      const clip = track.clips[c];
      clips.push({
        id: clip.nodeId,
        name: clip.name,
        start: clip.start.seconds,
        end: clip.end.seconds,
        duration: clip.duration.seconds,
        inPoint: clip.inPoint.seconds,
        outPoint: clip.outPoint.seconds,
        mediaPath: clip.projectItem?.treePath || '',
        type: 'video',
        trackIndex: v,
        clipIndex: c,
        timecode: {
          start: clip.start.toString(),
          end: clip.end.toString(),
        },
      });
    }
    tracks.push({ type: 'video', index: v, name: track.name, clips });
  }

  // Audio tracks
  for (let a = 0; a < sequence.audioTracks.numTracks; a++) {
    const track = sequence.audioTracks[a];
    const clips = [];
    for (let c = 0; c < track.clips.numItems; c++) {
      const clip = track.clips[c];
      clips.push({
        id: clip.nodeId,
        name: clip.name,
        start: clip.start.seconds,
        end: clip.end.seconds,
        duration: clip.duration.seconds,
        type: 'audio',
        trackIndex: a,
        clipIndex: c,
        timecode: {
          start: clip.start.toString(),
          end: clip.end.toString(),
        },
      });
    }
    tracks.push({ type: 'audio', index: a, name: track.name, clips });
  }

  // Markers
  const markers = [];
  const seqMarkers = sequence.markers;
  for (let m = 0; m < seqMarkers.numMarkers; m++) {
    const mk = seqMarkers[m];
    markers.push({
      id: mk.guid,
      name: mk.name,
      comment: mk.comment,
      start: mk.start.seconds,
      end: mk.end.seconds,
      type: mk.type, // 0=comment, 1=chapter, 2=segmentation, 3=weblink
      color: mk.colorIndex,
      timecode: mk.start.toString(),
    });
  }

  return {
    sequenceName: sequence.name,
    sequenceId: sequence.guid,
    duration: sequence.end.seconds,
    frameRate: sequence.timebase,
    tracks,
    markers,
    timebase: sequence.timebase,
  };
}

// ─── CUT ─────────────────────────────────────────────────────────────────────

export async function cutClipAtTime(trackType, trackIndex, clipIndex, cutTimeSeconds) {
  const sequence = ppro.app.project.activeSequence;
  const track = trackType === 'video'
    ? sequence.videoTracks[trackIndex]
    : sequence.audioTracks[trackIndex];

  const clip = track.clips[clipIndex];
  const cutTC = secondsToTC(cutTimeSeconds, sequence.timebase);
  clip.razor(cutTC);
  return { success: true, message: `Cut clip "${clip.name}" at ${cutTimeSeconds}s` };
}

export async function cutAllTracksAtTime(cutTimeSeconds) {
  const sequence = ppro.app.project.activeSequence;
  const tc = secondsToTC(cutTimeSeconds, sequence.timebase);
  sequence.razor(tc);
  return { success: true, message: `Razor cut all tracks at ${cutTimeSeconds}s` };
}

// ─── TRIM ─────────────────────────────────────────────────────────────────────

export async function trimClipIn(trackType, trackIndex, clipIndex, newInSeconds) {
  const sequence = ppro.app.project.activeSequence;
  const track = trackType === 'video'
    ? sequence.videoTracks[trackIndex]
    : sequence.audioTracks[trackIndex];

  const clip = track.clips[clipIndex];
  const newIn = secondsToTC(newInSeconds, sequence.timebase);
  clip.inPoint = newIn;
  return { success: true, message: `Trimmed in-point of "${clip.name}" to ${newInSeconds}s` };
}

export async function trimClipOut(trackType, trackIndex, clipIndex, newOutSeconds) {
  const sequence = ppro.app.project.activeSequence;
  const track = trackType === 'video'
    ? sequence.videoTracks[trackIndex]
    : sequence.audioTracks[trackIndex];

  const clip = track.clips[clipIndex];
  const newOut = secondsToTC(newOutSeconds, sequence.timebase);
  clip.outPoint = newOut;
  return { success: true, message: `Trimmed out-point of "${clip.name}" to ${newOutSeconds}s` };
}

// ─── MOVE / REORDER ──────────────────────────────────────────────────────────

export async function moveClipToTime(trackType, trackIndex, clipIndex, newStartSeconds) {
  const sequence = ppro.app.project.activeSequence;
  const track = trackType === 'video'
    ? sequence.videoTracks[trackIndex]
    : sequence.audioTracks[trackIndex];

  const clip = track.clips[clipIndex];
  const newStart = secondsToTC(newStartSeconds, sequence.timebase);
  clip.start = newStart;
  return { success: true, message: `Moved "${clip.name}" to ${newStartSeconds}s` };
}

// ─── DELETE ──────────────────────────────────────────────────────────────────

export async function deleteClip(trackType, trackIndex, clipIndex) {
  const sequence = ppro.app.project.activeSequence;
  const track = trackType === 'video'
    ? sequence.videoTracks[trackIndex]
    : sequence.audioTracks[trackIndex];

  const clip = track.clips[clipIndex];
  const name = clip.name;
  clip.remove(false, false); // ripple=false, aligned=false
  return { success: true, message: `Deleted "${name}"` };
}

// ─── MARKERS ─────────────────────────────────────────────────────────────────

export async function addMarker(timeSeconds, name, comment = '', colorIndex = 0) {
  const sequence = ppro.app.project.activeSequence;
  const tc = secondsToTC(timeSeconds, sequence.timebase);
  const marker = sequence.markers.createMarker(tc);
  marker.name = name;
  marker.comment = comment;
  marker.colorIndex = colorIndex;
  return { success: true, message: `Added marker "${name}" at ${timeSeconds}s` };
}

export async function deleteMarker(markerId) {
  const sequence = ppro.app.project.activeSequence;
  for (let m = 0; m < sequence.markers.numMarkers; m++) {
    const mk = sequence.markers[m];
    if (mk.guid === markerId) {
      sequence.markers.deleteMarker(mk);
      return { success: true, message: `Deleted marker "${mk.name}"` };
    }
  }
  return { success: false, message: `Marker not found: ${markerId}` };
}

// ─── SYNC ─────────────────────────────────────────────────────────────────────

export async function getBinItems(binPath = '/') {
  const project = ppro.app.project;
  const items = [];

  function walkBin(bin, path) {
    for (let i = 0; i < bin.children.numItems; i++) {
      const item = bin.children[i];
      if (item.type === 1) { // bin
        walkBin(item, `${path}${item.name}/`);
      } else {
        items.push({
          id: item.nodeId,
          name: item.name,
          path: `${path}${item.name}`,
          type: item.type,
          mediaPath: item.getMediaPath ? item.getMediaPath() : '',
          timecode: item.getStartTimecode ? item.getStartTimecode() : null,
          duration: item.getDuration ? item.getDuration().seconds : null,
          metadata: {
            scene: item.getProjectMetadata ? parseMetaField(item, 'Scene') : '',
            take: item.getProjectMetadata ? parseMetaField(item, 'Take') : '',
            roll: item.getProjectMetadata ? parseMetaField(item, 'Camera Roll') : '',
          }
        });
      }
    }
  }

  walkBin(project.rootItem, '/');
  return items;
}

export async function insertClipAtTime(projectItemId, trackIndex, timeSeconds) {
  const project = ppro.app.project;
  const sequence = project.activeSequence;
  const item = findProjectItem(project, projectItemId);
  if (!item) return { success: false, message: 'Project item not found' };

  const tc = secondsToTC(timeSeconds, sequence.timebase);
  sequence.videoTracks[trackIndex].insertClip(item, tc);
  return { success: true, message: `Inserted "${item.name}" at ${timeSeconds}s` };
}

// ─── AUDIO SYNC (Timecode-based) ──────────────────────────────────────────────

export async function syncAudioByTimecode(videoClipId, audioClipId) {
  const sequence = ppro.app.project.activeSequence;
  let videoClip = null, audioClip = null;

  for (let v = 0; v < sequence.videoTracks.numTracks; v++) {
    const track = sequence.videoTracks[v];
    for (let c = 0; c < track.clips.numItems; c++) {
      if (track.clips[c].nodeId === videoClipId) videoClip = track.clips[c];
    }
  }
  for (let a = 0; a < sequence.audioTracks.numTracks; a++) {
    const track = sequence.audioTracks[a];
    for (let c = 0; c < track.clips.numItems; c++) {
      if (track.clips[c].nodeId === audioClipId) audioClip = track.clips[c];
    }
  }

  if (!videoClip || !audioClip) {
    return { success: false, message: 'Could not find one or both clips for sync' };
  }

  // Align audio start to match video start timecode
  const videoStartTC = videoClip.start;
  const videoMediaTC = videoClip.inPoint;
  const offset = videoMediaTC.ticks - videoStartTC.ticks;

  // Move audio clip so its media timecode aligns
  const audioMediaTC = audioClip.inPoint;
  const newAudioStart = secondsToTC(
    (audioMediaTC.ticks - offset) / sequence.timebase,
    sequence.timebase
  );
  audioClip.start = newAudioStart;

  return {
    success: true,
    message: `Synced "${audioClip.name}" to "${videoClip.name}" via timecode`
  };
}

// ─── NEW SEQUENCE ─────────────────────────────────────────────────────────────

export async function createNewSequence(name, presetPath = null) {
  const project = ppro.app.project;
  const seq = presetPath
    ? project.createNewSequenceFromPreset(presetPath, name)
    : project.createNewSequence(name);
  return { success: true, sequenceId: seq.guid, name: seq.name };
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function secondsToTC(seconds, timebase) {
  // Returns a Tick Time object compatible with ppro API
  const ticks = Math.round(seconds * timebase);
  return ppro.TickTime.fromTicks(ticks);
}

function findProjectItem(project, id) {
  function search(bin) {
    for (let i = 0; i < bin.children.numItems; i++) {
      const item = bin.children[i];
      if (item.nodeId === id) return item;
      if (item.type === 1) {
        const found = search(item);
        if (found) return found;
      }
    }
    return null;
  }
  return search(project.rootItem);
}

function parseMetaField(item, field) {
  try {
    const meta = item.getProjectMetadata();
    const match = meta.match(new RegExp(`<dc:${field}>([^<]+)<`));
    return match ? match[1] : '';
  } catch { return ''; }
}

// Dev mock for testing outside Premiere
function getMockState() {
  return {
    sequenceName: 'DEV_MOCK_SEQUENCE',
    sequenceId: 'mock-001',
    duration: 120,
    frameRate: 24,
    timebase: 254016000000 / 24,
    tracks: [
      {
        type: 'video', index: 0, name: 'V1', clips: [
          { id: 'c1', name: 'Interview_A001_C001.mp4', start: 0, end: 30, duration: 30, type: 'video', trackIndex: 0, clipIndex: 0, timecode: { start: '00:00:00:00', end: '00:00:30:00' } },
          { id: 'c2', name: 'Broll_A002_C001.mp4', start: 30, end: 60, duration: 30, type: 'video', trackIndex: 0, clipIndex: 1, timecode: { start: '00:00:30:00', end: '00:01:00:00' } },
        ]
      },
      {
        type: 'audio', index: 0, name: 'A1', clips: [
          { id: 'a1', name: 'SoundRoll_A001.wav', start: 0, end: 30, duration: 30, type: 'audio', trackIndex: 0, clipIndex: 0, timecode: { start: '00:00:00:00', end: '00:00:30:00' } },
        ]
      }
    ],
    markers: [
      { id: 'm1', name: 'HERO TAKE', comment: 'Use this line — best delivery', start: 5, end: 5, type: 0, color: 1, timecode: '00:00:05:00' },
      { id: 'm2', name: 'CUT HERE', comment: 'Remove the flub', start: 22, end: 22, type: 0, color: 2, timecode: '00:00:22:00' },
    ]
  };
}
