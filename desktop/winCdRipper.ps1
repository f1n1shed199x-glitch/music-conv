param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('list', 'rip')]
  [string]$Action,

  [string]$Drive = '',
  [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$csCode = @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

public static class WinCdAudioRipper {
    private const uint GENERIC_READ = 0x80000000;
    private const uint FILE_SHARE_READ = 0x00000001;
    private const uint FILE_SHARE_WRITE = 0x00000002;
    private const uint OPEN_EXISTING = 3;
    private const uint IOCTL_CDROM_READ_TOC = 0x00024000;
    private const uint IOCTL_CDROM_RAW_READ = 0x0002403E;
    private const int RAW_SECTOR_SIZE = 2352;
    private const int COOKED_SECTOR_SIZE = 2048;
    private const int SECTORS_PER_CHUNK = 20;

    [StructLayout(LayoutKind.Sequential)]
    private struct TRACK_DATA {
        public byte Reserved;
        public byte ControlAdr;
        public byte TrackNumber;
        public byte Reserved1;
        public byte Addr0;
        public byte Addr1;
        public byte Addr2;
        public byte Addr3;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct CDROM_TOC {
        public ushort Length;
        public byte FirstTrack;
        public byte LastTrack;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 100)]
        public TRACK_DATA[] TrackData;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RAW_READ_INFO {
        public long DiskOffset;
        public uint SectorCount;
        public uint TrackMode;
    }

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateFile(
        string lpFileName,
        uint dwDesiredAccess,
        uint dwShareMode,
        IntPtr lpSecurityAttributes,
        uint dwCreationDisposition,
        uint dwFlagsAndAttributes,
        IntPtr hTemplateFile
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DeviceIoControl(
        IntPtr hDevice,
        uint dwIoControlCode,
        IntPtr lpInBuffer,
        uint nInBufferSize,
        IntPtr lpOutBuffer,
        uint nOutBufferSize,
        out uint lpBytesReturned,
        IntPtr lpOverlapped
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private static readonly IntPtr INVALID_HANDLE_VALUE = new IntPtr(-1);

    public class TrackInfo {
        public int TrackNumber;
        public int StartLba;
        public int EndLba;
        public int SectorCount;
        public int DurationSec;
        public int OffsetFrame;
    }

    public class DiscTocInfo {
        public string DriveLetter;
        public string VolumeLabel;
        public bool HasAudioCd;
        public string DiscId;
        public List<TrackInfo> Tracks = new List<TrackInfo>();
    }

    private static int MsfToLba(byte m, byte s, byte f) {
        return ((m * 60 + s) * 75 + f) - 150;
    }

    private static string ComputeMusicBrainzDiscId(int firstTrack, int lastTrack, int leadOutOffset, int[] offsets99) {
        var sb = new StringBuilder();
        sb.Append(firstTrack.ToString("X2"));
        sb.Append(lastTrack.ToString("X2"));
        sb.Append(leadOutOffset.ToString("X8"));
        for (int i = 0; i < 99; i++) {
            sb.Append(offsets99[i].ToString("X8"));
        }
        using (var sha1 = SHA1.Create()) {
            byte[] hash = sha1.ComputeHash(Encoding.ASCII.GetBytes(sb.ToString()));
            return Convert.ToBase64String(hash)
                .Replace('+', '.')
                .Replace('/', '_')
                .Replace('=', '-');
        }
    }

    public static DiscTocInfo ReadToc(string driveLetter) {
        string letter = driveLetter.Trim().TrimEnd(':', '\\').ToUpperInvariant();
        var info = new DiscTocInfo {
            DriveLetter = letter,
            VolumeLabel = "",
            HasAudioCd = false,
            DiscId = ""
        };

        try {
            var di = new DriveInfo(letter + ":\\");
            if (di.IsReady) {
                info.VolumeLabel = di.VolumeLabel ?? "";
            }
        } catch { }

        IntPtr handle = CreateFile(
            "\\\\.\\" + letter + ":",
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            IntPtr.Zero,
            OPEN_EXISTING,
            0,
            IntPtr.Zero
        );

        if (handle == INVALID_HANDLE_VALUE || handle == IntPtr.Zero) {
            return info;
        }

        try {
            int tocSize = Marshal.SizeOf(typeof(CDROM_TOC));
            IntPtr tocPtr = Marshal.AllocHGlobal(tocSize);
            try {
                uint returned = 0;
                bool ok = DeviceIoControl(
                    handle,
                    IOCTL_CDROM_READ_TOC,
                    IntPtr.Zero,
                    0,
                    tocPtr,
                    (uint)tocSize,
                    out returned,
                    IntPtr.Zero
                );
                if (!ok || returned < 4) {
                    return info;
                }

                CDROM_TOC toc = (CDROM_TOC)Marshal.PtrToStructure(tocPtr, typeof(CDROM_TOC));
                int trackCount = toc.LastTrack - toc.FirstTrack + 1;
                if (trackCount <= 0 || trackCount > 99) {
                    return info;
                }

                int[] offsets99 = new int[99];
                int leadOutLba = 0;

                // Collect raw entries (trackCount + 1 including lead-out 0xAA)
                for (int i = 0; i <= trackCount && i < toc.TrackData.Length; i++) {
                    TRACK_DATA td = toc.TrackData[i];
                    int lba = MsfToLba(td.Addr1, td.Addr2, td.Addr3);
                    if (td.TrackNumber == 0xAA) {
                        leadOutLba = lba;
                        break;
                    }
                    if (td.TrackNumber >= 1 && td.TrackNumber <= 99) {
                        offsets99[td.TrackNumber - 1] = lba + 150;
                    }
                }

                int lastAudioTrack = 0;
                int leadOutForAudio = leadOutLba;

                for (int i = 0; i < trackCount && i + 1 < toc.TrackData.Length; i++) {
                    TRACK_DATA cur = toc.TrackData[i];
                    TRACK_DATA next = toc.TrackData[i + 1];
                    bool isDataTrack = (cur.ControlAdr & 0x04) != 0;
                    if (isDataTrack) {
                        // Enhanced CD (CD-Extra): data track at end, adjust lead-out for DiscID
                        if (lastAudioTrack > 0 && leadOutForAudio == leadOutLba) {
                            leadOutForAudio = MsfToLba(cur.Addr1, cur.Addr2, cur.Addr3) - 11400;
                        }
                        continue;
                    }

                    int startLba = MsfToLba(cur.Addr1, cur.Addr2, cur.Addr3);
                    int endLba = MsfToLba(next.Addr1, next.Addr2, next.Addr3);
                    if (endLba <= startLba) continue;

                    int sectors = endLba - startLba;
                    lastAudioTrack = cur.TrackNumber;
                    info.Tracks.Add(new TrackInfo {
                        TrackNumber = cur.TrackNumber,
                        StartLba = startLba,
                        EndLba = endLba,
                        SectorCount = sectors,
                        DurationSec = Math.Max(1, (int)Math.Round(sectors / 75.0)),
                        OffsetFrame = startLba + 150
                    });
                }

                if (info.Tracks.Count > 0) {
                    info.HasAudioCd = true;
                    int firstAudio = info.Tracks[0].TrackNumber;
                    info.DiscId = ComputeMusicBrainzDiscId(
                        firstAudio,
                        lastAudioTrack,
                        Math.Max(150, leadOutForAudio + 150),
                        offsets99
                    );
                }
            } finally {
                Marshal.FreeHGlobal(tocPtr);
            }
        } finally {
            CloseHandle(handle);
        }

        return info;
    }

    public static List<DiscTocInfo> ListDrives() {
        var list = new List<DiscTocInfo>();
        foreach (var d in DriveInfo.GetDrives()) {
            if (d.DriveType == DriveType.CDRom) {
                string letter = d.Name.Substring(0, 1).ToUpperInvariant();
                list.Add(ReadToc(letter));
            }
        }
        return list;
    }

    private static void WriteWavHeader(BinaryWriter bw, uint dataBytes) {
        bw.Write(Encoding.ASCII.GetBytes("RIFF"));
        bw.Write((uint)(36 + dataBytes));
        bw.Write(Encoding.ASCII.GetBytes("WAVE"));
        bw.Write(Encoding.ASCII.GetBytes("fmt "));
        bw.Write((uint)16);          // PCM chunk size
        bw.Write((ushort)1);         // PCM format
        bw.Write((ushort)2);         // Stereo
        bw.Write((uint)44100);       // Sample rate
        bw.Write((uint)(44100 * 4)); // Byte rate
        bw.Write((ushort)4);         // Block align
        bw.Write((ushort)16);        // Bits per sample
        bw.Write(Encoding.ASCII.GetBytes("data"));
        bw.Write(dataBytes);
    }

    public static void RipDiscToWav(string driveLetter, string outDir, Action<int, int, int> onProgress) {
        string letter = driveLetter.Trim().TrimEnd(':', '\\').ToUpperInvariant();
        var toc = ReadToc(letter);
        if (!toc.HasAudioCd || toc.Tracks.Count == 0) {
            throw new Exception("光驱中未检测到音乐 CD 音轨，请确认已放入音乐光盘并等待光驱读盘完成。");
        }

        Directory.CreateDirectory(outDir);

        IntPtr handle = CreateFile(
            "\\\\.\\" + letter + ":",
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            IntPtr.Zero,
            OPEN_EXISTING,
            0,
            IntPtr.Zero
        );

        if (handle == INVALID_HANDLE_VALUE || handle == IntPtr.Zero) {
            throw new Exception("无法打开光驱设备，请检查光驱连接是否正常。");
        }

        int infoSize = Marshal.SizeOf(typeof(RAW_READ_INFO));
        IntPtr infoPtr = Marshal.AllocHGlobal(infoSize);
        int maxBufBytes = SECTORS_PER_CHUNK * RAW_SECTOR_SIZE;
        IntPtr outBufPtr = Marshal.AllocHGlobal(maxBufBytes);
        byte[] managedBuf = new byte[maxBufBytes];

        try {
            int totalTracks = toc.Tracks.Count;
            for (int tIdx = 0; tIdx < totalTracks; tIdx++) {
                TrackInfo tr = toc.Tracks[tIdx];
                string wavPath = Path.Combine(outDir, string.Format("track-{0:D2}.wav", tr.TrackNumber));
                uint totalDataBytes = (uint)((long)tr.SectorCount * RAW_SECTOR_SIZE);

                using (var fs = new FileStream(wavPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536))
                using (var bw = new BinaryWriter(fs)) {
                    WriteWavHeader(bw, totalDataBytes);

                    int currentSector = tr.StartLba;
                    int remaining = tr.SectorCount;
                    int lastReportedPct = -1;

                    while (remaining > 0) {
                        int count = Math.Min(SECTORS_PER_CHUNK, remaining);
                        int bytesNeeded = count * RAW_SECTOR_SIZE;

                        var readInfo = new RAW_READ_INFO {
                            DiskOffset = (long)currentSector * COOKED_SECTOR_SIZE,
                            SectorCount = (uint)count,
                            TrackMode = 2 // CDDA
                        };
                        Marshal.StructureToPtr(readInfo, infoPtr, false);

                        bool ok = false;
                        uint returned = 0;
                        for (int attempt = 0; attempt < 3; attempt++) {
                            ok = DeviceIoControl(
                                handle,
                                IOCTL_CDROM_RAW_READ,
                                infoPtr,
                                (uint)infoSize,
                                outBufPtr,
                                (uint)bytesNeeded,
                                out returned,
                                IntPtr.Zero
                            );
                            if (ok && returned > 0) break;
                        }

                        if (ok && returned > 0) {
                            int copyLen = (int)Math.Min((uint)bytesNeeded, returned);
                            Marshal.Copy(outBufPtr, managedBuf, 0, copyLen);
                            bw.Write(managedBuf, 0, copyLen);
                            if (copyLen < bytesNeeded) {
                                Array.Clear(managedBuf, 0, bytesNeeded - copyLen);
                                bw.Write(managedBuf, 0, bytesNeeded - copyLen);
                            }
                        } else {
                            // Damaged sector fallback: write silence rather than aborting entire disc
                            Array.Clear(managedBuf, 0, bytesNeeded);
                            bw.Write(managedBuf, 0, bytesNeeded);
                        }

                        currentSector += count;
                        remaining -= count;

                        int done = tr.SectorCount - remaining;
                        int pct = (int)Math.Round(done * 100.0 / Math.Max(1, tr.SectorCount));
                        if (pct >= lastReportedPct + 8 || remaining == 0) {
                            lastReportedPct = pct;
                            onProgress(tIdx + 1, totalTracks, pct);
                        }
                    }
                }
            }
        } finally {
            Marshal.FreeHGlobal(infoPtr);
            Marshal.FreeHGlobal(outBufPtr);
            CloseHandle(handle);
        }
    }
}
"@

Add-Type -TypeDefinition $csCode -Language CSharp

if ($Action -eq 'list') {
  $drives = [WinCdAudioRipper]::ListDrives()
  $payload = @()
  foreach ($d in $drives) {
    $tracksOut = @()
    foreach ($t in $d.Tracks) {
      $tracksOut += @{
        trackNumber = $t.TrackNumber
        durationSec = $t.DurationSec
      }
    }
    $payload += @{
      driveLetter = $d.DriveLetter
      volumeLabel = $d.VolumeLabel
      hasAudioCd = $d.HasAudioCd
      discId = $d.DiscId
      trackCount = $d.Tracks.Count
      tracks = $tracksOut
    }
  }
  ConvertTo-Json -InputObject $payload -Depth 5 -Compress
  exit 0
}

if ($Action -eq 'rip') {
  if ($Drive -notmatch '^[A-Za-z]$') {
    throw 'Invalid drive letter'
  }
  if ([string]::IsNullOrWhiteSpace($OutDir)) {
    throw 'OutDir is required'
  }

  $toc = [WinCdAudioRipper]::ReadToc($Drive)
  $callback = [Action[int, int, int]]{
    param($curTrack, $totTracks, $pct)
    $msg = @{
      type = 'progress'
      track = $curTrack
      total = $totTracks
      percent = $pct
    } | ConvertTo-Json -Compress
    Write-Output $msg
  }

  [WinCdAudioRipper]::RipDiscToWav($Drive, $OutDir, $callback)

  $tracksMeta = @()
  foreach ($t in $toc.Tracks) {
    $tracksMeta += @{
      trackNumber = $t.TrackNumber
      durationSec = $t.DurationSec
      fileName = ('track-{0:D2}.wav' -f $t.TrackNumber)
    }
  }

  $doneMsg = @{
    type = 'done'
    driveLetter = $toc.DriveLetter
    volumeLabel = $toc.VolumeLabel
    discId = $toc.DiscId
    tracks = $tracksMeta
  } | ConvertTo-Json -Depth 5 -Compress
  Write-Output $doneMsg
  exit 0
}
