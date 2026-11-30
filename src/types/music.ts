export type OutputAudioFormat = 'flac' | 'wav' | 'mp3';

export type FontScaleMode = 'large' | 'xlarge' | 'xxlarge';

export type ActiveTab = 'ripper' | 'search' | 'library' | 'faq';

export type WorkflowStep = 1 | 2 | 3;

export interface LyricMatchCandidate {
  title: string;
  artist: string;
  searchQuery: string;
  matchedSnippet?: string;
}

export interface AlbumTrackMeta {
  trackNumber: number;
  title: string;
  artist: string;
  durationSec: number;
}

export interface AlbumCandidate {
  id: string;
  source: 'itunes' | 'musicbrainz';
  title: string;
  artist: string;
  year: string;
  trackCount: number;
  genre: string;
  coverUrl: string | null;
  tracks?: AlbumTrackMeta[];
}

export interface OnlineSongResult {
  id: string;
  source: 'archive' | 'wikimedia' | 'openverse' | 'audius';
  title: string;
  artist: string;
  album: string;
  year: string;
  durationSec: number;
  coverUrl: string | null;
  audioUrl: string;
  sourceFormat: string;
  audioKindLabel: string;
  isFullTrack: boolean;
  fileSizeBytes?: number;
}

export interface DiscTrackItem {
  id: string;
  trackNumber: number;
  originalFileName: string;
  title: string;
  artist: string;
  durationSec: number;
  displayDurationSec: number;
  selected: boolean;
  file?: File;
  audioBuffer?: AudioBuffer;
}

export interface AlbumMetadata {
  title: string;
  artist: string;
  year: string;
  genre: string;
  coverUrl: string | null;
  sourceLabel: string;
}

export interface ConvertedTrackFile {
  id: string;
  trackNumber: number;
  title: string;
  artist: string;
  fileName: string;
  format: OutputAudioFormat;
  sizeBytes: number;
  blob: Blob;
  objectUrl: string;
}

export interface ArchivedAlbumRecord {
  id: string;
  archivedAt: string;
  albumTitle: string;
  artist: string;
  year: string;
  format: OutputAudioFormat;
  coverUrl: string | null;
  trackCount: number;
  totalSizeBytes: number;
  trackTitles: string[];
}
