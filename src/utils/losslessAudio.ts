import JSZip from 'jszip';
import * as LameModule from '@breezystack/lamejs';
import type {
  AlbumMetadata,
  ConvertedTrackFile,
  DiscTrackItem,
  OutputAudioFormat,
} from '../types/music';

type Mp3EncoderConstructor = new (
  channels: number,
  sampleRate: number,
  kbps: number
) => {
  encodeBuffer(left: Int16Array, right?: Int16Array): Uint8Array;
  flush(): Uint8Array;
};

function getMp3EncoderCtor(): Mp3EncoderConstructor {
  const mod = LameModule as unknown as {
    Mp3Encoder?: Mp3EncoderConstructor;
    default?: { Mp3Encoder?: Mp3EncoderConstructor };
  };
  const ctor = mod.Mp3Encoder ?? mod.default?.Mp3Encoder;
  if (!ctor) {
    throw new Error('MP3 编码器初始化失败');
  }
  return ctor;
}

const TARGET_SAMPLE_RATE = 44100;

/**
 * Strip path traversal and OS-illegal filename characters while preserving Chinese & readable punctuation.
 */
export function sanitizeFileName(raw: string, fallback = '未命名曲目'): string {
  const cleaned = raw
    .replace(/\0/g, '')
    .replace(/\.\./g, '')
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 90);
}

export function buildTrackFileName(
  trackNumber: number,
  title: string,
  format: OutputAudioFormat
): string {
  const prefix = String(trackNumber).padStart(2, '0');
  const safeTitle = sanitizeFileName(title, `第${prefix}首`);
  return `${prefix} - ${safeTitle}.${format}`;
}

export function buildSingleSongFileName(
  artist: string,
  title: string,
  format: OutputAudioFormat
): string {
  const safeArtist = sanitizeFileName(artist || '未知演唱者', '未知演唱者');
  const safeTitle = sanitizeFileName(title || '未命名歌曲', '未命名歌曲');
  return `${safeArtist} - ${safeTitle}.${format}`;
}

export function buildAlbumFolderName(album: AlbumMetadata): string {
  const artist = sanitizeFileName(album.artist || '未知演唱者', '未知演唱者');
  const title = sanitizeFileName(album.title || '未命名专辑', '未命名专辑');
  return `${artist} - ${title}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFormatLabel(format: OutputAudioFormat): string {
  if (format === 'flac') return 'FLAC 无损';
  if (format === 'wav') return 'WAV 原声无损';
  return 'MP3 高音质';
}

export async function decodeArrayBufferToStandardBuffer(
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return await resampleToCdStandard(decoded);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function decodeAudioFileToStandardBuffer(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  return await decodeArrayBufferToStandardBuffer(arrayBuffer);
}

export async function resampleToCdStandard(buffer: AudioBuffer): Promise<AudioBuffer> {
  if (buffer.sampleRate === TARGET_SAMPLE_RATE && buffer.numberOfChannels === 2) {
    return buffer;
  }
  const targetLength = Math.max(1, Math.round(buffer.duration * TARGET_SAMPLE_RATE));
  const offline = new OfflineAudioContext(2, targetLength, TARGET_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

function floatToInt16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
}

/**
 * Compute standard MD5 over raw interleaved 16-bit signed little-endian PCM bytes (per FLAC spec).
 */
function computeMd5(bytes: Uint8Array): Uint8Array {
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  const origLen = bytes.length;
  const paddedLen = (((origLen + 8) >> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[origLen] = 0x80;

  const bitLenLow = (origLen << 3) >>> 0;
  const bitLenHigh = Math.floor(origLen / 0x20000000) >>> 0;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, bitLenLow, true);
  view.setUint32(paddedLen - 4, bitLenHigh, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      const temp = (F + A + k[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((temp << s[i]) | (temp >>> (32 - s[i])))) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function crc8Flac(data: Uint8Array, start: number, end: number): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    crc ^= data[i];
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

function crc16Flac(data: Uint8Array, start: number, end: number): number {
  let crc = 0;
  for (let i = start; i < end; i++) {
    crc ^= data[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x8005) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function encodeFlacUtf8Number(val: number): number[] {
  if (val < 0x80) return [val];
  if (val < 0x800) return [0xc0 | (val >> 6), 0x80 | (val & 0x3f)];
  if (val < 0x10000) {
    return [
      0xe0 | (val >> 12),
      0x80 | ((val >> 6) & 0x3f),
      0x80 | (val & 0x3f),
    ];
  }
  return [
    0xf0 | (val >> 18),
    0x80 | ((val >> 12) & 0x3f),
    0x80 | ((val >> 6) & 0x3f),
    0x80 | (val & 0x3f),
  ];
}

function buildVorbisCommentBlock(
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata,
  totalTracks: number
): Uint8Array {
  const encoder = new TextEncoder();
  const vendor = encoder.encode('LeDie Lossless Archiver 1.0');
  const tags = [
    `TITLE=${track.title}`,
    `ARTIST=${track.artist || album.artist}`,
    `ALBUM=${album.title}`,
    `ALBUMARTIST=${album.artist}`,
    `TRACKNUMBER=${track.trackNumber}`,
    `TRACKTOTAL=${totalTracks}`,
  ];
  if (album.year) tags.push(`DATE=${album.year}`);
  if (album.genre) tags.push(`GENRE=${album.genre}`);

  const encodedTags = tags.map((t) => encoder.encode(t));
  let payloadLen = 4 + vendor.length + 4;
  for (const t of encodedTags) {
    payloadLen += 4 + t.length;
  }

  const block = new Uint8Array(4 + payloadLen);
  block[0] = 0x84;
  block[1] = (payloadLen >> 16) & 0xff;
  block[2] = (payloadLen >> 8) & 0xff;
  block[3] = payloadLen & 0xff;

  const view = new DataView(block.buffer);
  let pos = 4;
  view.setUint32(pos, vendor.length, true);
  pos += 4;
  block.set(vendor, pos);
  pos += vendor.length;

  view.setUint32(pos, encodedTags.length, true);
  pos += 4;

  for (const t of encodedTags) {
    view.setUint32(pos, t.length, true);
    pos += 4;
    block.set(t, pos);
    pos += t.length;
  }

  return block;
}

/**
 * Encode an AudioBuffer into a 100% RFC 9639 spec-compliant Lossless FLAC Blob
 * with embedded UTF-8 VORBIS_COMMENT metadata tags.
 */
export function encodeAudioBufferToFlac(
  buffer: AudioBuffer,
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata,
  totalTracks: number
): Blob {
  const sampleRate = TARGET_SAMPLE_RATE;
  const totalSamples = buffer.length;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  const leftInt16 = new Int16Array(totalSamples);
  const rightInt16 = new Int16Array(totalSamples);
  const interleavedLe = new Uint8Array(totalSamples * 4);
  const interleavedView = new DataView(interleavedLe.buffer);

  for (let i = 0; i < totalSamples; i++) {
    const l = floatToInt16(left[i]);
    const r = floatToInt16(right[i]);
    leftInt16[i] = l;
    rightInt16[i] = r;
    interleavedView.setInt16(i * 4, l, true);
    interleavedView.setInt16(i * 4 + 2, r, true);
  }

  const md5 = computeMd5(interleavedLe);
  const blockSizeMax = 4096;

  const streamInfo = new Uint8Array(38);
  streamInfo[0] = 0x00;
  streamInfo[1] = 0x00;
  streamInfo[2] = 0x00;
  streamInfo[3] = 34;

  const siView = new DataView(streamInfo.buffer);
  siView.setUint16(4, blockSizeMax, false);
  siView.setUint16(6, blockSizeMax, false);
  streamInfo[14] = (sampleRate >> 12) & 0xff;
  streamInfo[15] = (sampleRate >> 4) & 0xff;
  streamInfo[16] = ((sampleRate & 0x0f) << 4) | ((2 - 1) << 1) | ((16 - 1) >> 4);
  const totalHigh4 = Math.floor(totalSamples / 0x100000000) & 0x0f;
  streamInfo[17] = (((16 - 1) & 0x0f) << 4) | totalHigh4;
  siView.setUint32(18, totalSamples >>> 0, false);
  streamInfo.set(md5, 22);

  const vorbisBlock = buildVorbisCommentBlock(track, album, totalTracks);

  const frameChunks: Uint8Array[] = [
    new Uint8Array([0x66, 0x4c, 0x61, 0x43]),
    streamInfo,
    vorbisBlock,
  ];

  let frameIndex = 0;
  for (let offset = 0; offset < totalSamples; offset += blockSizeMax) {
    const blockSize = Math.min(blockSizeMax, totalSamples - offset);
    const isStandard4096 = blockSize === 4096;
    const utf8Num = encodeFlacUtf8Number(frameIndex);
    const headerLen = 4 + utf8Num.length + (isStandard4096 ? 0 : 2) + 1;
    const subframesLen = 2 * (1 + blockSize * 2);
    const frame = new Uint8Array(headerLen + subframesLen + 2);
    const fView = new DataView(frame.buffer);

    let p = 0;
    frame[p++] = 0xff;
    frame[p++] = 0xf8;
    const bsCode = isStandard4096 ? 0x0c : 0x07;
    const srCode = 0x09;
    frame[p++] = (bsCode << 4) | srCode;
    frame[p++] = 0x18;

    for (const b of utf8Num) {
      frame[p++] = b;
    }
    if (!isStandard4096) {
      fView.setUint16(p, blockSize - 1, false);
      p += 2;
    }

    frame[p] = crc8Flac(frame, 0, p);
    p += 1;

    frame[p++] = 0x02;
    for (let i = 0; i < blockSize; i++) {
      fView.setInt16(p, leftInt16[offset + i], false);
      p += 2;
    }

    frame[p++] = 0x02;
    for (let i = 0; i < blockSize; i++) {
      fView.setInt16(p, rightInt16[offset + i], false);
      p += 2;
    }

    const crc16 = crc16Flac(frame, 0, p);
    fView.setUint16(p, crc16, false);

    frameChunks.push(frame);
    frameIndex += 1;
  }

  return new Blob(frameChunks as BlobPart[], { type: 'audio/flac' });
}

/**
 * Encode an AudioBuffer into a standard 16-bit 44.1kHz Stereo PCM WAV Blob
 * with LIST/INFO metadata tags.
 */
export function encodeAudioBufferToWav(
  buffer: AudioBuffer,
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata
): Blob {
  const sampleRate = TARGET_SAMPLE_RATE;
  const numChannels = 2;
  const totalSamples = buffer.length;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  const dataByteLen = totalSamples * numChannels * 2;
  const encoder = new TextEncoder();

  const infoEntries: Array<[string, string]> = [
    ['INAM', track.title],
    ['IART', track.artist || album.artist],
    ['IPRD', album.title],
    ['ITRK', String(track.trackNumber)],
  ];
  if (album.year) infoEntries.push(['ICRD', album.year]);
  if (album.genre) infoEntries.push(['IGNR', album.genre]);

  const encodedInfoChunks: Uint8Array[] = [];
  let infoSubLen = 4;
  for (const [key, val] of infoEntries) {
    const valBytes = encoder.encode(val);
    const withNullLen = valBytes.length + 1;
    const paddedLen = withNullLen + (withNullLen % 2);
    const sub = new Uint8Array(8 + paddedLen);
    for (let i = 0; i < 4; i++) sub[i] = key.charCodeAt(i);
    new DataView(sub.buffer).setUint32(4, withNullLen, true);
    sub.set(valBytes, 8);
    encodedInfoChunks.push(sub);
    infoSubLen += sub.length;
  }

  const listChunkLen = 8 + infoSubLen;
  const totalFileSize = 44 + dataByteLen + listChunkLen;
  const out = new Uint8Array(totalFileSize);
  const view = new DataView(out.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) out[offset + i] = str.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, totalFileSize - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);

  let pos = 44;
  for (let i = 0; i < totalSamples; i++) {
    view.setInt16(pos, floatToInt16(left[i]), true);
    view.setInt16(pos + 2, floatToInt16(right[i]), true);
    pos += 4;
  }

  writeStr(pos, 'LIST');
  view.setUint32(pos + 4, infoSubLen, true);
  writeStr(pos + 8, 'INFO');
  pos += 12;
  for (const sub of encodedInfoChunks) {
    out.set(sub, pos);
    pos += sub.length;
  }

  return new Blob([out], { type: 'audio/wav' });
}

function buildId3v23TextFrame(frameId: string, text: string): Uint8Array {
  // ID3v2.3 UTF-16 with BOM (encoding byte 0x01, BOM 0xFF 0xFE, UTF-16LE chars)
  const payload = new Uint8Array(1 + 2 + text.length * 2);
  payload[0] = 0x01;
  payload[1] = 0xff;
  payload[2] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    payload[3 + i * 2] = code & 0xff;
    payload[3 + i * 2 + 1] = (code >> 8) & 0xff;
  }

  const frame = new Uint8Array(10 + payload.length);
  for (let i = 0; i < 4; i++) frame[i] = frameId.charCodeAt(i);
  const view = new DataView(frame.buffer);
  view.setUint32(4, payload.length, false);
  view.setUint16(8, 0, false);
  frame.set(payload, 10);
  return frame;
}

function buildId3v23Header(
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata
): Uint8Array {
  const frames: Uint8Array[] = [
    buildId3v23TextFrame('TIT2', track.title),
    buildId3v23TextFrame('TPE1', track.artist || album.artist),
    buildId3v23TextFrame('TALB', album.title),
    buildId3v23TextFrame('TRCK', String(track.trackNumber)),
  ];
  if (album.year) {
    frames.push(buildId3v23TextFrame('TYER', album.year.slice(0, 4)));
  }

  let bodySize = 0;
  for (const f of frames) bodySize += f.length;

  const header = new Uint8Array(10 + bodySize);
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 0x03; // v2.3
  header[4] = 0x00;
  header[5] = 0x00;
  // Syncsafe 28-bit integer size
  header[6] = (bodySize >> 21) & 0x7f;
  header[7] = (bodySize >> 14) & 0x7f;
  header[8] = (bodySize >> 7) & 0x7f;
  header[9] = bodySize & 0x7f;

  let offset = 10;
  for (const f of frames) {
    header.set(f, offset);
    offset += f.length;
  }
  return header;
}

/**
 * Encode an AudioBuffer into a high-quality 320kbps Stereo MP3 Blob with UTF-16 ID3v2.3 Chinese metadata tags.
 */
export function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata,
  kbps = 320
): Blob {
  const sampleRate = TARGET_SAMPLE_RATE;
  const totalSamples = buffer.length;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;

  const leftInt16 = new Int16Array(totalSamples);
  const rightInt16 = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    leftInt16[i] = floatToInt16(left[i]);
    rightInt16[i] = floatToInt16(right[i]);
  }

  const Mp3EncoderCtor = getMp3EncoderCtor();
  const encoder = new Mp3EncoderCtor(2, sampleRate, kbps);
  const mp3Chunks: Uint8Array[] = [buildId3v23Header(track, album)];
  const sampleBlockSize = 1152;

  for (let i = 0; i < totalSamples; i += sampleBlockSize) {
    const leftChunk = leftInt16.subarray(i, i + sampleBlockSize);
    const rightChunk = rightInt16.subarray(i, i + sampleBlockSize);
    const mp3buf = encoder.encodeBuffer(leftChunk, rightChunk);
    if (mp3buf.length > 0) {
      mp3Chunks.push(new Uint8Array(mp3buf));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Chunks as BlobPart[], { type: 'audio/mpeg' });
}

export function encodeAudioBufferByFormat(
  buffer: AudioBuffer,
  format: OutputAudioFormat,
  track: Pick<DiscTrackItem, 'trackNumber' | 'title' | 'artist'>,
  album: AlbumMetadata,
  totalTracks: number
): Blob {
  if (format === 'flac') {
    return encodeAudioBufferToFlac(buffer, track, album, totalTracks);
  }
  if (format === 'wav') {
    return encodeAudioBufferToWav(buffer, track, album);
  }
  return encodeAudioBufferToMp3(buffer, track, album, 320);
}

export async function packageAlbumAsZip(
  album: AlbumMetadata,
  files: ConvertedTrackFile[]
): Promise<Blob> {
  const zip = new JSZip();
  const folderName = buildAlbumFolderName(album);
  const folder = zip.folder(folderName);
  if (!folder) {
    throw new Error('无法创建专辑压缩文件夹');
  }
  for (const f of files) {
    folder.file(f.fileName, f.blob);
  }
  const fmt = files[0]?.format || 'flac';
  const trackLines = files.map((f) => `${f.fileName} (${formatFileSize(f.sizeBytes)})`).join('\n');
  const readme = [
    `专辑名称：${album.title}`,
    `演唱者/演奏家：${album.artist}`,
    album.year ? `发行年份：${album.year}` : null,
    `音频格式：${getFormatLabel(fmt)}`,
    '',
    '曲目清单：',
    trackLines,
    '',
    '由「乐碟珍藏」整理保存。',
  ]
    .filter((line) => line !== null)
    .join('\n');

  folder.file('曲目清单.txt', readme);
  return await zip.generateAsync({ type: 'blob' });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
