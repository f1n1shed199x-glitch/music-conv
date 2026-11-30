import type { DiscTrackItem } from '../types/music';

export interface SampleDiscPreset {
  id: string;
  label: string;
  subtitle: string;
  searchQuery: string;
  fallbackAlbum: {
    title: string;
    artist: string;
    year: string;
    genre: string;
  };
  tracks: Array<{
    fallbackTitle: string;
    displayDurationSec: number;
    scaleNotes: number[];
    tempo: number;
  }>;
}

export const SAMPLE_DISCS: SampleDiscPreset[] = [
  {
    id: 'teresa-teng-dandan',
    label: '邓丽君《淡淡幽情》',
    subtitle: '1983 华语声乐名盘 · 6 首经典精选轨',
    searchQuery: '邓丽君 淡淡幽情',
    fallbackAlbum: {
      title: '淡淡幽情',
      artist: '邓丽君',
      year: '1983',
      genre: '经典华语流行',
    },
    tracks: [
      { fallbackTitle: '独上西楼', displayDurationSec: 165, scaleNotes: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], tempo: 0.65 },
      { fallbackTitle: '但愿人长久', displayDurationSec: 244, scaleNotes: [293.66, 329.63, 392.0, 440.0, 523.25, 587.33], tempo: 0.72 },
      { fallbackTitle: '几多愁', displayDurationSec: 212, scaleNotes: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], tempo: 0.68 },
      { fallbackTitle: '芳草无情', displayDurationSec: 184, scaleNotes: [261.63, 329.63, 392.0, 440.0, 523.25, 659.25], tempo: 0.62 },
      { fallbackTitle: '清夜悠悠', displayDurationSec: 171, scaleNotes: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33], tempo: 0.70 },
      { fallbackTitle: '有谁知我此时情', displayDurationSec: 233, scaleNotes: [261.63, 293.66, 349.23, 392.0, 440.0, 523.25], tempo: 0.75 },
    ],
  },
  {
    id: 'tsai-chin-folk',
    label: '蔡琴《民歌蔡琴》',
    subtitle: '1996 发烧试音经典 · 6 首经典精选轨',
    searchQuery: '蔡琴 民歌蔡琴',
    fallbackAlbum: {
      title: '民歌蔡琴',
      artist: '蔡琴',
      year: '1996',
      genre: '经典发烧人声',
    },
    tracks: [
      { fallbackTitle: '被遗忘的时光', displayDurationSec: 221, scaleNotes: [196.0, 220.0, 246.94, 293.66, 329.63, 392.0], tempo: 0.75 },
      { fallbackTitle: '跟你借的幸福', displayDurationSec: 248, scaleNotes: [220.0, 246.94, 293.66, 329.63, 392.0, 440.0], tempo: 0.70 },
      { fallbackTitle: '你的眼神', displayDurationSec: 246, scaleNotes: [174.61, 220.0, 261.63, 293.66, 349.23, 440.0], tempo: 0.72 },
      { fallbackTitle: '恰似你的温柔', displayDurationSec: 259, scaleNotes: [196.0, 246.94, 293.66, 329.63, 392.0, 493.88], tempo: 0.68 },
      { fallbackTitle: '渡口', displayDurationSec: 194, scaleNotes: [164.81, 196.0, 246.94, 293.66, 329.63, 392.0], tempo: 0.78 },
      { fallbackTitle: '出塞曲', displayDurationSec: 238, scaleNotes: [220.0, 261.63, 329.63, 392.0, 440.0, 523.25], tempo: 0.66 },
    ],
  },
  {
    id: 'beethoven-pastoral',
    label: '贝多芬《第六交响曲·田园》',
    subtitle: '古典交响珍藏 · 5 个完整乐章',
    searchQuery: 'Beethoven Symphony No. 6 Pastoral',
    fallbackAlbum: {
      title: '贝多芬第六交响曲「田园」',
      artist: 'Ludwig van Beethoven',
      year: '1977',
      genre: '古典交响乐',
    },
    tracks: [
      { fallbackTitle: '第一乐章：初到乡村的愉快感受', displayDurationSec: 632, scaleNotes: [174.61, 220.0, 261.63, 349.23, 440.0, 523.25], tempo: 0.58 },
      { fallbackTitle: '第二乐章：溪畔景色', displayDurationSec: 748, scaleNotes: [196.0, 246.94, 293.66, 392.0, 493.88, 587.33], tempo: 0.80 },
      { fallbackTitle: '第三乐章：乡民的欢乐聚会', displayDurationSec: 318, scaleNotes: [220.0, 261.63, 329.63, 440.0, 523.25, 659.25], tempo: 0.48 },
      { fallbackTitle: '第四乐章：暴风雨', displayDurationSec: 224, scaleNotes: [146.83, 174.61, 220.0, 293.66, 349.23, 440.0], tempo: 0.42 },
      { fallbackTitle: '第五乐章：牧羊人之歌（雨后感恩）', displayDurationSec: 562, scaleNotes: [174.61, 220.0, 261.63, 349.23, 440.0, 523.25], tempo: 0.72 },
    ],
  },
];

/**
 * Synthesizes a warm, pleasant 6-second 44.1kHz stereo acoustic melody AudioBuffer
 * so the user can genuinely preview, convert to real FLAC/WAV, and verify playback.
 */
function synthesizeWarmMelodyBuffer(
  notes: number[],
  stepSec: number,
  seedOffset: number
): AudioBuffer {
  const sampleRate = 44100;
  const durationSec = 6.0;
  const length = Math.floor(sampleRate * durationSec);
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const buffer = offline.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const melodyPattern = [0, 2, 4, 3, 5, 4, 2, 1, 2, 4, 5, 3];

  for (let nIdx = 0; nIdx < melodyPattern.length; nIdx++) {
    const startSec = nIdx * stepSec;
    if (startSec >= durationSec - 0.2) break;
    const freq = notes[(melodyPattern[nIdx] + seedOffset) % notes.length];
    const harmonyFreq = notes[(melodyPattern[nIdx] + seedOffset + 2) % notes.length] * 0.5;
    const noteDur = Math.min(stepSec * 1.45, durationSec - startSec);
    const startSample = Math.floor(startSec * sampleRate);
    const endSample = Math.min(length, Math.floor((startSec + noteDur) * sampleRate));

    for (let i = startSample; i < endSample; i++) {
      const t = (i - startSample) / sampleRate;
      const attack = Math.min(1, t / 0.035);
      const decay = Math.exp(-t * 2.4);
      const env = attack * decay;

      // Warm electric piano / harp-like harmonics
      const fundamental = Math.sin(2 * Math.PI * freq * t);
      const secondHarm = 0.28 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 4.5);
      const thirdHarm = 0.08 * Math.sin(2 * Math.PI * freq * 3 * t) * Math.exp(-t * 6.0);
      const warmBass = 0.35 * Math.sin(2 * Math.PI * harmonyFreq * t) * Math.exp(-t * 1.6);

      const sampleVal = (fundamental + secondHarm + thirdHarm) * 0.26 * env + warmBass * 0.22 * attack;
      // Gentle stereo width
      const pan = nIdx % 2 === 0 ? 0.56 : 0.44;
      left[i] += sampleVal * pan;
      right[i] += sampleVal * (1 - pan);
    }
  }

  // Smooth fade out at end to prevent clicks
  const fadeSamples = Math.floor(sampleRate * 0.25);
  for (let i = 0; i < fadeSamples; i++) {
    const idx = length - 1 - i;
    const factor = i / fadeSamples;
    left[idx] *= factor;
    right[idx] *= factor;
  }

  return buffer;
}

export function generateSampleDiscTracks(preset: SampleDiscPreset): DiscTrackItem[] {
  return preset.tracks.map((tr, index) => {
    const trackNumber = index + 1;
    const padded = String(trackNumber).padStart(2, '0');
    const audioBuffer = synthesizeWarmMelodyBuffer(tr.scaleNotes, tr.tempo, index);
    return {
      id: `${preset.id}-track-${trackNumber}`,
      trackNumber,
      originalFileName: `Track ${padded}.aiff`,
      // Initially show raw CD track name ("音轨 01") so seniors clearly see the automatic online naming magic happen!
      title: `光盘音轨 ${padded}`,
      artist: '待自动识别',
      durationSec: audioBuffer.duration,
      displayDurationSec: tr.displayDurationSec,
      selected: true,
      audioBuffer,
    };
  });
}
