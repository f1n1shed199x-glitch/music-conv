import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveTab,
  AlbumCandidate,
  AlbumMetadata,
  ArchivedAlbumRecord,
  ConvertedTrackFile,
  DiscTrackItem,
  FontScaleMode,
  OutputAudioFormat,
  WorkflowStep,
} from './types/music';
import type { DesktopCdDriveInfo } from './types/desktop';
import { TopBar } from './components/TopBar';
import { AccessibilityBar } from './components/AccessibilityBar';
import { StepProgressBar } from './components/StepProgressBar';
import { VisualGuideSidebar } from './components/VisualGuideSidebar';
import { Step1ReadDisc } from './components/Step1ReadDisc';
import { Step2MatchMetadata } from './components/Step2MatchMetadata';
import { Step3SaveLossless } from './components/Step3SaveLossless';
import { OnlineSongSearchView } from './components/OnlineSongSearchView';
import { FaqView, LibraryView } from './components/LibraryAndFaqViews';
import { STEP_GUIDES } from './data/guideContent';
import { speakChinese, stopSpeaking } from './utils/voiceGuide';
import {
  cleanRawTrackTitle,
  fetchOnlineAlbumDetails,
  inferSearchQueryFromFiles,
  searchOnlineAlbums,
} from './utils/musicApi';
import {
  buildTrackFileName,
  decodeAudioFileToStandardBuffer,
  encodeAudioBufferByFormat,
} from './utils/losslessAudio';
import {
  generateSampleDiscTracks,
  type SampleDiscPreset,
} from './utils/sampleDiscGenerator';

const LIBRARY_STORAGE_KEY = 'ledie_archived_albums_v1';
const FONT_SCALE_STORAGE_KEY = 'ledie_font_scale_v1';

const AUDIO_EXTENSIONS = new Set([
  '.wav',
  '.aiff',
  '.aif',
  '.flac',
  '.mp3',
  '.m4a',
  '.ogg',
  '.aac',
  '.opus',
]);

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
}

function readAudioFileDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const cleanup = () => {
      URL.revokeObjectURL(url);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(180);
    }, 2500);

    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 180;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      clearTimeout(timer);
      cleanup();
      resolve(180);
    };
    audio.src = url;
  });
}

function loadSavedLibrary(): ArchivedAlbumRecord[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  // Navigation & Accessibility State
  const [activeTab, setActiveTab] = useState<ActiveTab>('ripper');
  const [fontScale, setFontScale] = useState<FontScaleMode>(() => {
    const saved = localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    return saved === 'xlarge' || saved === 'xxlarge' ? saved : 'large';
  });
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Workflow State
  const [currentStep, setCurrentStep] = useState<WorkflowStep>(1);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [readStatusText, setReadStatusText] = useState('');
  const [cdaWarningCount, setCdaWarningCount] = useState(0);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Disc & Metadata State
  const [tracks, setTracks] = useState<DiscTrackItem[]>([]);
  const [album, setAlbum] = useState<AlbumMetadata>({
    title: '未命名音乐光盘',
    artist: '未知演唱者',
    year: '',
    genre: '经典音乐',
    coverUrl: null,
    sourceLabel: '待联网匹配',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isApplyingRelease, setIsApplyingRelease] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<AlbumCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);

  // Audio Export State (FLAC / WAV / MP3)
  const [format, setFormat] = useState<OutputAudioFormat>('flac');
  const [isConverting, setIsConverting] = useState(false);
  const [convertProgress, setConvertProgress] = useState({
    current: 0,
    total: 0,
    currentTitle: '',
  });
  const [convertedFiles, setConvertedFiles] = useState<ConvertedTrackFile[]>([]);
  const [libraryRecords, setLibraryRecords] = useState<ArchivedAlbumRecord[]>(() =>
    loadSavedLibrary()
  );

  const activePresetRef = useRef<SampleDiscPreset | null>(null);
  const convertedUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
    localStorage.setItem(FONT_SCALE_STORAGE_KEY, fontScale);
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      localStorage.removeItem('ledie_high_contrast_dark_v1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(libraryRecords));
    } catch {
      // Ignore storage quota errors
    }
  }, [libraryRecords]);

  const revokeConvertedUrls = useCallback(() => {
    for (const url of convertedUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    convertedUrlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      revokeConvertedUrls();
    };
  }, [revokeConvertedUrls]);

  const handleSpeakText = useCallback((text: string) => {
    speakChinese(text, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  }, []);

  const handleTogglePageSpeak = useCallback(() => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }

    if (activeTab === 'ripper') {
      handleSpeakText(STEP_GUIDES[currentStep].voiceScript);
    } else if (activeTab === 'search') {
      handleSpeakText(
        '这里是全网搜歌与完整音轨提取转换页面。输入曲名、作者或记得的几句歌词，系统会自动全网检索并模糊识别对应曲目，点全网搜歌后即可试听并一键转为无损 FLAC、WAV 或 320k MP3。'
      );
    } else if (activeTab === 'library') {
      handleSpeakText(
        `这里是已存曲库记录，目前一共为您记录了 ${libraryRecords.length} 条已经转换保存的音乐记录。`
      );
    } else {
      handleSpeakText(
        '这里是常见问题解答页面，点开任意一个您关心的问题，就能看到大白话解答并收听语音朗读。'
      );
    }
  }, [activeTab, currentStep, handleSpeakText, isSpeaking, libraryRecords.length]);

  const applyAlbumCandidate = useCallback(
    async (candidate: AlbumCandidate, currentTracks?: DiscTrackItem[]) => {
      setIsApplyingRelease(true);
      setSearchError(null);
      setSelectedCandidateId(candidate.id);
      try {
        const detailed = await fetchOnlineAlbumDetails(candidate.source, candidate.id);
        const sourceName =
          detailed.source === 'itunes'
            ? '已从 iTunes 音乐资料库自动匹配'
            : '已从 MusicBrainz 国际乐库自动匹配';

        setAlbum({
          title: detailed.title,
          artist: detailed.artist,
          year: detailed.year,
          genre: detailed.genre,
          coverUrl: detailed.coverUrl,
          sourceLabel: sourceName,
        });

        const applyToList = (list: DiscTrackItem[]) =>
          list.map((tr, idx) => {
            const matchedMeta = detailed.tracks?.[idx];
            if (!matchedMeta) {
              return { ...tr, artist: detailed.artist };
            }
            return {
              ...tr,
              title: matchedMeta.title,
              artist: matchedMeta.artist || detailed.artist,
              displayDurationSec: matchedMeta.durationSec || tr.displayDurationSec,
            };
          });

        if (currentTracks) {
          setTracks(applyToList(currentTracks));
        } else {
          setTracks((prev) => applyToList(prev));
        }
      } catch (err) {
        setSearchError(
          err instanceof Error ? err.message : '获取完整歌单失败，请换一个版本试试'
        );
      } finally {
        setIsApplyingRelease(false);
      }
    },
    []
  );

  const runOnlineMetadataLookup = useCallback(
    async (
      query: string,
      trackList: DiscTrackItem[],
      fallbackPreset: SampleDiscPreset | null
    ) => {
      const cleanedQuery = query.trim();
      if (!cleanedQuery) return;

      setIsSearching(true);
      setSearchError(null);
      setCandidates([]);
      setSelectedCandidateId(null);

      try {
        const response = await searchOnlineAlbums(cleanedQuery, trackList.length);
        setCandidates(response.results);

        if (response.results.length > 0) {
          await applyAlbumCandidate(response.results[0], trackList);
        } else if (fallbackPreset) {
          setAlbum({
            title: fallbackPreset.fallbackAlbum.title,
            artist: fallbackPreset.fallbackAlbum.artist,
            year: fallbackPreset.fallbackAlbum.year,
            genre: fallbackPreset.fallbackAlbum.genre,
            coverUrl: null,
            sourceLabel: '已自动填入经典唱片资料',
          });
          setTracks(
            trackList.map((tr, idx) => ({
              ...tr,
              title: fallbackPreset.tracks[idx]?.fallbackTitle || tr.title,
              artist: fallbackPreset.fallbackAlbum.artist,
            }))
          );
        } else {
          setSearchError('网上资料库暂未搜到完全匹配的专辑，您可以换个短一点的歌名或歌手名再搜一次。');
        }
      } catch {
        if (fallbackPreset) {
          setAlbum({
            title: fallbackPreset.fallbackAlbum.title,
            artist: fallbackPreset.fallbackAlbum.artist,
            year: fallbackPreset.fallbackAlbum.year,
            genre: fallbackPreset.fallbackAlbum.genre,
            coverUrl: null,
            sourceLabel: '已填入内置经典唱片资料（当前未连上在线乐库）',
          });
          setTracks(
            trackList.map((tr, idx) => ({
              ...tr,
              title: fallbackPreset.tracks[idx]?.fallbackTitle || tr.title,
              artist: fallbackPreset.fallbackAlbum.artist,
            }))
          );
        } else {
          setSearchError('暂时连接不上网上音乐资料库，请检查网络或直接手动修改歌名。');
        }
      } finally {
        setIsSearching(false);
      }
    },
    [applyAlbumCandidate]
  );

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    setStep1Error(null);
    setCdaWarningCount(0);
    activePresetRef.current = null;

    const allFiles = Array.from(fileList);
    const cdaFiles = allFiles.filter((f) => getExtension(f.name) === '.cda');
    const audioFiles = allFiles
      .filter(
        (f) =>
          AUDIO_EXTENSIONS.has(getExtension(f.name)) ||
          (f.type && f.type.startsWith('audio/'))
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));

    if (audioFiles.length === 0) {
      if (cdaFiles.length > 0) {
        setCdaWarningCount(cdaFiles.length);
      } else {
        setStep1Error(
          '这个文件夹里没有找到音乐文件（支持 AIFF、WAV、FLAC、MP3、M4A）。请确认是否选对了光盘或音乐文件夹。'
        );
      }
      return;
    }

    setIsReadingFiles(true);
    setReadStatusText(`正在读取 ${audioFiles.length} 首曲目信息...`);

    try {
      const parsedTracks: DiscTrackItem[] = [];
      for (let i = 0; i < audioFiles.length; i++) {
        const file = audioFiles[i];
        setReadStatusText(`正在读取第 ${i + 1} / ${audioFiles.length} 首：${file.name}`);
        const duration = await readAudioFileDuration(file);
        parsedTracks.push({
          id: `real-${Date.now()}-${i}`,
          trackNumber: i + 1,
          originalFileName: file.name,
          title: cleanRawTrackTitle(file.name, i),
          artist: '待自动识别',
          durationSec: duration,
          displayDurationSec: duration,
          selected: true,
          file,
        });
      }

      revokeConvertedUrls();
      setConvertedFiles([]);
      setTracks(parsedTracks);

      const inferredQuery = inferSearchQueryFromFiles(audioFiles);
      setSearchQuery(inferredQuery);
      setAlbum({
        title: inferredQuery || '我的音乐光盘',
        artist: '待自动识别',
        year: '',
        genre: '经典音乐',
        coverUrl: null,
        sourceLabel: inferredQuery ? '正在联网匹配资料库...' : '请输入歌手或专辑名联网查歌名',
      });
      setCurrentStep(2);

      if (inferredQuery) {
        void runOnlineMetadataLookup(inferredQuery, parsedTracks, null);
      }
    } catch {
      setStep1Error('读取文件时遇到了一点小问题，请重试或换一个文件夹。');
    } finally {
      setIsReadingFiles(false);
      setReadStatusText('');
    }
  };

  const handleRipDesktopDrive = async (drive: DesktopCdDriveInfo) => {
    const bridge = window.ledieDesktop;
    if (!bridge?.isDesktop) return;

    setStep1Error(null);
    setCdaWarningCount(0);
    activePresetRef.current = null;
    setIsReadingFiles(true);
    setReadStatusText(
      `正在直接读取光驱 ${drive.driveLetter.length === 1 ? `${drive.driveLetter}:` : drive.volumeLabel} 的无损原声（共 ${drive.trackCount} 首）...`
    );

    const unsubscribe = bridge.onRipProgress((prog) => {
      setReadStatusText(
        `正在从光驱提取第 ${prog.track} / ${prog.total} 首无损原声（${prog.percent}%）...`
      );
    });

    try {
      const ripped = await bridge.ripAudioCd(drive.driveLetter);
      const parsedTracks: DiscTrackItem[] = [];

      for (let i = 0; i < ripped.tracks.length; i++) {
        const item = ripped.tracks[i];
        setReadStatusText(`正在载入第 ${i + 1} / ${ripped.tracks.length} 首原声文件...`);
        const resp = await fetch(item.fileUrl);
        if (!resp.ok) {
          throw new Error('读取光盘临时音轨失败');
        }
        const blob = await resp.blob();
        const file = new File([blob], item.fileName, { type: 'audio/wav' });
        parsedTracks.push({
          id: `cd-${Date.now()}-${item.trackNumber}`,
          trackNumber: item.trackNumber,
          originalFileName: item.fileName,
          title: `光盘音轨 ${String(item.trackNumber).padStart(2, '0')}`,
          artist: '待自动识别',
          durationSec: item.durationSec,
          displayDurationSec: item.durationSec,
          selected: true,
          file,
        });
      }

      revokeConvertedUrls();
      setConvertedFiles([]);
      setTracks(parsedTracks);
      setCandidates([]);
      setSelectedCandidateId(null);

      // Step 2: Try exact MusicBrainz DiscID auto-recognition first!
      let discMatched = null;
      if (ripped.discId) {
        setReadStatusText('光盘提取完成！正在通过光盘指纹自动精准识别专辑和歌名...');
        discMatched = await bridge.lookupDiscId(ripped.discId).catch(() => null);
      }

      if (discMatched) {
        setAlbum({
          title: discMatched.title,
          artist: discMatched.artist,
          year: discMatched.year,
          genre: discMatched.genre,
          coverUrl: discMatched.coverUrl,
          sourceLabel: '已通过光盘指纹自动精准匹配',
        });
        setSearchQuery(`${discMatched.artist} ${discMatched.title}`.trim());
        setTracks(
          parsedTracks.map((tr, idx) => {
            const matchedMeta = discMatched.tracks?.[idx];
            if (!matchedMeta) return { ...tr, artist: discMatched.artist };
            return {
              ...tr,
              title: matchedMeta.title,
              artist: matchedMeta.artist || discMatched.artist,
              displayDurationSec: matchedMeta.durationSec || tr.displayDurationSec,
            };
          })
        );
        setCurrentStep(2);
      } else {
        const cleanLabel = (ripped.volumeLabel || '').trim();
        const genericLabels = ['audio cd', 'cd', 'cdaudio', 'music'];
        const inferred =
          cleanLabel && !genericLabels.includes(cleanLabel.toLowerCase()) ? cleanLabel : '';
        setSearchQuery(inferred);
        setAlbum({
          title: inferred || '我的音乐光盘',
          artist: '待自动识别',
          year: '',
          genre: '经典音乐',
          coverUrl: null,
          sourceLabel: inferred
            ? '正在联网匹配资料库...'
            : '光盘原声已无损提取！输入歌手或专辑名即可一键配齐歌名',
        });
        setCurrentStep(2);
        if (inferred) {
          void runOnlineMetadataLookup(inferred, parsedTracks, null);
        }
      }
    } catch (err) {
      setStep1Error(
        err instanceof Error
          ? err.message
          : '直接读取光驱失败，请确认光盘已放稳且无严重划痕后重试。'
      );
    } finally {
      unsubscribe();
      setIsReadingFiles(false);
      setReadStatusText('');
    }
  };

  const handleLoadSampleDisc = (preset: SampleDiscPreset) => {
    setStep1Error(null);
    setCdaWarningCount(0);
    setIsReadingFiles(true);
    setReadStatusText(`正在读取示例光盘「${preset.label}」...`);
    activePresetRef.current = preset;

    setTimeout(() => {
      try {
        const sampleTracks = generateSampleDiscTracks(preset);
        revokeConvertedUrls();
        setConvertedFiles([]);
        setTracks(sampleTracks);
        setSearchQuery(preset.searchQuery);
        setAlbum({
          title: '正在识别光盘专辑...',
          artist: '正在联网查询...',
          year: '',
          genre: '经典音乐',
          coverUrl: null,
          sourceLabel: '正在自动连接网上音乐资料库...',
        });
        setCurrentStep(2);
        void runOnlineMetadataLookup(preset.searchQuery, sampleTracks, preset);
      } finally {
        setIsReadingFiles(false);
        setReadStatusText('');
      }
    }, 180);
  };

  const handleStartConvert = async () => {
    const selectedTracks = tracks.filter((t) => t.selected);
    if (selectedTracks.length === 0) return;

    revokeConvertedUrls();
    setConvertedFiles([]);
    setIsConverting(true);
    setConvertProgress({
      current: 0,
      total: selectedTracks.length,
      currentTitle: selectedTracks[0].title,
    });

    const outputs: ConvertedTrackFile[] = [];
    const urls: string[] = [];

    try {
      for (let i = 0; i < selectedTracks.length; i++) {
        const track = selectedTracks[i];
        setConvertProgress({
          current: i + 1,
          total: selectedTracks.length,
          currentTitle: track.title,
        });

        await new Promise((r) => setTimeout(r, 60));

        let audioBuffer = track.audioBuffer;
        if (!audioBuffer && track.file) {
          audioBuffer = await decodeAudioFileToStandardBuffer(track.file);
        }
        if (!audioBuffer) {
          continue;
        }

        const blob = encodeAudioBufferByFormat(
          audioBuffer,
          format,
          track,
          album,
          selectedTracks.length
        );

        const fileName = buildTrackFileName(track.trackNumber, track.title, format);
        const objectUrl = URL.createObjectURL(blob);
        urls.push(objectUrl);

        outputs.push({
          id: `${track.id}-${format}`,
          trackNumber: track.trackNumber,
          title: track.title,
          artist: track.artist || album.artist,
          fileName,
          format,
          sizeBytes: blob.size,
          blob,
          objectUrl,
        });
      }

      convertedUrlsRef.current = urls;
      setConvertedFiles(outputs);

      if (outputs.length > 0) {
        const now = new Date();
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
          2,
          '0'
        )}:${String(now.getMinutes()).padStart(2, '0')}`;

        const newRecord: ArchivedAlbumRecord = {
          id: `arc-${Date.now()}`,
          archivedAt: dateStr,
          albumTitle: album.title,
          artist: album.artist,
          year: album.year,
          format,
          coverUrl: album.coverUrl,
          trackCount: outputs.length,
          totalSizeBytes: outputs.reduce((sum, f) => sum + f.sizeBytes, 0),
          trackTitles: outputs.map((o) => o.title),
        };
        setLibraryRecords((prev) => [newRecord, ...prev]);
      }
    } finally {
      setIsConverting(false);
    }
  };

  const handleResetWorkflow = () => {
    stopSpeaking();
    setIsSpeaking(false);
    revokeConvertedUrls();
    setConvertedFiles([]);
    setTracks([]);
    setCandidates([]);
    setSelectedCandidateId(null);
    setSearchQuery('');
    setSearchError(null);
    setStep1Error(null);
    setCdaWarningCount(0);
    setCurrentStep(1);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F4F2] text-zinc-950 dark:bg-[#0B0B0D] dark:text-[#FAFAFA]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          stopSpeaking();
          setIsSpeaking(false);
          setActiveTab(tab);
        }}
        isSpeaking={isSpeaking}
        onToggleSpeak={handleTogglePageSpeak}
        libraryCount={libraryRecords.length}
      />

      <AccessibilityBar
        fontScale={fontScale}
        onChangeFontScale={setFontScale}
      />

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-5 sm:px-8 py-8">
        {activeTab === 'ripper' && (
          <div className="space-y-7">
            <StepProgressBar
              currentStep={currentStep}
              hasTracks={tracks.length > 0}
              onJumpToStep={(step) => {
                if (step === 1 || tracks.length > 0) {
                  setCurrentStep(step);
                }
              }}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* Dominant Left Workspace (8 cols) */}
              <div className="lg:col-span-8">
                {currentStep === 1 && (
                  <Step1ReadDisc
                    isReadingFiles={isReadingFiles}
                    readStatusText={readStatusText}
                    cdaWarningCount={cdaWarningCount}
                    errorMessage={step1Error}
                    onFilesSelected={handleFilesSelected}
                    onRipDesktopDrive={(drive) => void handleRipDesktopDrive(drive)}
                    onLoadSampleDisc={handleLoadSampleDisc}
                    onDismissCdaWarning={() => setCdaWarningCount(0)}
                    onOpenOnlineSearch={() => setActiveTab('search')}
                  />
                )}

                {currentStep === 2 && (
                  <Step2MatchMetadata
                    tracks={tracks}
                    album={album}
                    searchQuery={searchQuery}
                    onChangeSearchQuery={setSearchQuery}
                    isSearching={isSearching}
                    isApplyingRelease={isApplyingRelease}
                    searchError={searchError}
                    candidates={candidates}
                    selectedCandidateId={selectedCandidateId}
                    onRunSearch={(override) =>
                      void runOnlineMetadataLookup(
                        override ?? searchQuery,
                        tracks,
                        activePresetRef.current
                      )
                    }
                    onSelectCandidate={(cand) => void applyAlbumCandidate(cand)}
                    onUpdateAlbum={(patch) =>
                      setAlbum((prev) => ({
                        ...prev,
                        ...patch,
                        sourceLabel: '已按您的修改更新',
                      }))
                    }
                    onUpdateTrack={(trackId, patch) =>
                      setTracks((prev) =>
                        prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr))
                      )
                    }
                    onToggleAllTracks={(selected) =>
                      setTracks((prev) => prev.map((tr) => ({ ...tr, selected })))
                    }
                    onBack={() => setCurrentStep(1)}
                    onNext={() => {
                      revokeConvertedUrls();
                      setConvertedFiles([]);
                      setCurrentStep(3);
                    }}
                  />
                )}

                {currentStep === 3 && (
                  <Step3SaveLossless
                    tracks={tracks}
                    album={album}
                    format={format}
                    onChangeFormat={(newFmt) => {
                      setFormat(newFmt);
                      if (convertedFiles.length > 0) {
                        revokeConvertedUrls();
                        setConvertedFiles([]);
                      }
                    }}
                    isConverting={isConverting}
                    convertProgress={convertProgress}
                    convertedFiles={convertedFiles}
                    onStartConvert={() => void handleStartConvert()}
                    onBack={() => setCurrentStep(2)}
                    onStartOver={handleResetWorkflow}
                  />
                )}
              </div>

              {/* Right Contextual Visual Panel (4 cols) */}
              <div className="lg:col-span-4 lg:sticky lg:top-6">
                <VisualGuideSidebar
                  currentStep={currentStep}
                  onSpeakStep={handleSpeakText}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'search' && (
          <OnlineSongSearchView
            onArchiveRecordAdded={(record) =>
              setLibraryRecords((prev) => [record, ...prev])
            }
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            records={libraryRecords}
            onDeleteRecord={(id) =>
              setLibraryRecords((prev) => prev.filter((r) => r.id !== id))
            }
            onGoToRipper={() => setActiveTab('ripper')}
            onGoToSearch={() => setActiveTab('search')}
          />
        )}

        {activeTab === 'faq' && <FaqView onSpeakText={handleSpeakText} />}
      </main>

      <footer className="w-full border-t border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#111113] mt-10">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-base text-zinc-600 dark:text-zinc-400">
          <p className="font-semibold text-zinc-900 dark:text-zinc-200">
            乐碟珍藏 · 典雅灰阶无损光盘转存与搜歌助手
          </p>
          <p>
            音频解码与 FLAC / WAV / MP3 转换均在本地完成，保护原盘安全
          </p>
        </div>
      </footer>
    </div>
  );
}
