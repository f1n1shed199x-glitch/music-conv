import type { AlbumCandidate } from './music';

export interface DesktopCdDriveInfo {
  driveLetter: string;
  volumeLabel: string;
  hasAudioCd: boolean;
  discId: string;
  trackCount: number;
  tracks: Array<{
    trackNumber: number;
    durationSec: number;
  }>;
}

export interface DesktopRippedTrack {
  trackNumber: number;
  fileName: string;
  durationSec: number;
  fileUrl: string;
}

export interface DesktopRippedDiscResult {
  driveLetter: string;
  volumeLabel: string;
  discId: string;
  tracks: DesktopRippedTrack[];
}

export interface DesktopRipProgress {
  track: number;
  total: number;
  percent: number;
}

export interface LedieDesktopBridge {
  isDesktop: boolean;
  platform: string;
  listCdDrives: () => Promise<DesktopCdDriveInfo[]>;
  ripAudioCd: (driveLetter: string) => Promise<DesktopRippedDiscResult>;
  lookupDiscId: (discId: string) => Promise<AlbumCandidate | null>;
  onRipProgress: (listener: (progress: DesktopRipProgress) => void) => () => void;
}

declare global {
  interface Window {
    ledieDesktop?: LedieDesktopBridge;
  }
}
