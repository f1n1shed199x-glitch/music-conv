/**
 * Pure Web-Standard Music Search & Metadata Engine.
 * Runs identically inside Cloudflare Pages Functions (Edge) AND Node.js 22 local dev.
 * Zero Node-only imports (no fs, crypto, child_process) — 100% Web Fetch API.
 */

export interface EdgeTrackMeta {
  trackNumber: number;
  title: string;
  artist: string;
  durationSec: number;
}

export interface EdgeAlbumCandidate {
  id: string;
  source: 'itunes' | 'musicbrainz';
  title: string;
  artist: string;
  year: string;
  trackCount: number;
  genre: string;
  coverUrl: string | null;
  tracks?: EdgeTrackMeta[];
}

export interface EdgeLyricCandidate {
  title: string;
  artist: string;
  matchedSnippet: string;
  searchQuery: string;
}

export interface EdgeOnlineSong {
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

export const MAX_AUDIO_PROXY_BYTES = 45 * 1024 * 1024;
const USER_AGENT = 'LeDieArchive/1.0.0 (CloudflarePages; senior-audio-archiver)';

const ALLOWED_COVER_HOSTS = new Set([
  'is1-ssl.mzstatic.com',
  'is2-ssl.mzstatic.com',
  'is3-ssl.mzstatic.com',
  'is4-ssl.mzstatic.com',
  'is5-ssl.mzstatic.com',
  'mzstatic.com',
  'coverartarchive.org',
  'archive.org',
  'upload.wikimedia.org',
  'api.audius.co',
]);

const QUERY_ALIASES: Array<[string, string[]]> = [
  ['柴可夫斯基', ['Tchaikovsky']],
  ['伏尔塔瓦河', ['Vltava', 'Die Moldau', 'Moldau Smetana']],
  ['莫斯科郊外的晚上', ['Podmoskovnye Vechera', 'Moscow Nights', 'Midnight in Moscow']],
  ['红梅花开', ['Oy tsvetet kalina', 'Tsvetet kalina', 'Ой цветет калина', 'Kalina']],
  ['红莓花儿开', ['Oy tsvetet kalina', 'Tsvetet kalina', 'Ой цветет калина', 'Kalina']],
  ['喀秋莎', ['Katyusha']],
  ['天鹅湖', ['Swan Lake Tchaikovsky']],
  ['胡桃夹子', ['Nutcracker Tchaikovsky']],
  ['邓丽君', ['Teresa Teng']],
  ['鄧麗君', ['Teresa Teng']],
  ['蔡琴', ['Tsai Chin']],
  ['费玉清', ['Fei Yu-ching']],
  ['周杰伦', ['Jay Chou']],
  ['张学友', ['Jacky Cheung']],
  ['贝多芬', ['Beethoven']],
  ['肖邦', ['Chopin']],
  ['莫扎特', ['Mozart']],
  ['巴赫', ['Bach']],
  ['维瓦尔第', ['Vivaldi']],
  ['舒伯特', ['Schubert']],
  ['德彪西', ['Debussy']],
  ['德沃夏克', ['Dvorak']],
  ['斯美塔那', ['Smetana']],
  ['古筝', ['Guzheng']],
  ['二胡', ['Erhu']],
  ['琵琶', ['Pipa']],
  ['京剧', ['Peking Opera']],
  ['钢琴', ['Piano']],
  ['小提琴', ['Violin']],
  ['交响曲', ['Symphony']],
  ['田园', ['Pastoral']],
  ['茉莉花', ['Mo Li Hua', 'Jasmine Flower']],
  ['梁祝', ['Butterfly Lovers']],
  ['二泉映月', ['Erquan Yingyue']],
  ['送别', ['Dreaming of Home and Mother']],
  ['友谊地久天长', ['Auld Lang Syne']],
];

interface CuratedLyricEntry {
  title: string;
  artist: string;
  searchHint: string;
  lyrics: string;
}

const CURATED_CLASSIC_LYRICS: CuratedLyricEntry[] = [
  {
    title: '莫斯科郊外的晚上',
    artist: '苏联经典民歌',
    searchHint: '莫斯科郊外的晚上',
    lyrics: '深夜花园里四处静悄悄只有风儿在轻轻唱夜色多么好心儿多爽朗在这迷人的晚上小河静静流微微泛波浪水面映着银色月光',
  },
  {
    title: '红梅花开',
    artist: '苏联经典民歌',
    searchHint: '红梅花开',
    lyrics: '田野小河边红莓花儿开有一位少年真使我心爱可是我不能对他表白满怀的心腹话儿没法讲出来红梅花开',
  },
  {
    title: '喀秋莎',
    artist: '苏联经典民歌',
    searchHint: '喀秋莎',
    lyrics: '正当梨花开遍了天涯河上飘着柔漫的轻纱喀秋莎站在峻峭的岸上歌声好像明媚的春光',
  },
  {
    title: '被遗忘的时光',
    artist: '蔡琴',
    searchHint: '蔡琴 被遗忘的时光',
    lyrics: '是谁在敲打我窗是谁在撩动琴弦那一段被遗忘的时光渐渐地回升出我心坎记忆中那欢乐的情景慢慢地浮现在我的脑海',
  },
  {
    title: '渡口',
    artist: '蔡琴',
    searchHint: '蔡琴 渡口',
    lyrics: '让我与你握别再轻轻抽出我的手知道思念从此生根浮云白日山川庄严温柔让我与你握别再轻轻抽出我的手年华从此停顿热泪在心中汇成河流',
  },
  {
    title: '月亮代表我的心',
    artist: '邓丽君',
    searchHint: '邓丽君 月亮代表我的心',
    lyrics: '你问我爱你有多深我爱你有几分我的情也真我的爱也真月亮代表我的心轻轻的一个吻已经打动我的心深深的一段情教我思念到如今',
  },
  {
    title: '但愿人长久',
    artist: '邓丽君',
    searchHint: '邓丽君 但愿人长久',
    lyrics: '明月几时有把酒问青天不知天上宫阙今夕是何年我欲乘风归去唯恐琼楼玉宇高处不胜寒但愿人长久千里共婵娟',
  },
  {
    title: '甜蜜蜜',
    artist: '邓丽君',
    searchHint: '邓丽君 甜蜜蜜',
    lyrics: '甜蜜蜜你笑得甜蜜蜜好像花儿开在春风里开在春风里在哪里在哪里见过你你的笑容这样熟悉我一时想不起啊在梦里',
  },
  {
    title: '小城故事',
    artist: '邓丽君',
    searchHint: '邓丽君 小城故事',
    lyrics: '小城故事多充满喜和乐若是你到小城来收获特别多看似一幅画听像一首歌人生境界真善美这里已包括',
  },
  {
    title: '我只在乎你',
    artist: '邓丽君',
    searchHint: '邓丽君 我只在乎你',
    lyrics: '如果没有遇见你我将会是在哪里日子过得怎么样人生是否要珍惜任时光匆匆流去我只在乎你心甘情愿感染你的气息',
  },
  {
    title: '一剪梅',
    artist: '费玉清',
    searchHint: '费玉清 一剪梅',
    lyrics: '真情像草原广阔层层风雨不能阻隔总有云开日出时候万丈阳光照耀你我雪花飘飘北风萧萧天地一片苍茫一剪寒梅傲立雪中只为伊人飘香',
  },
  {
    title: '送别',
    artist: '李叔同',
    searchHint: '送别',
    lyrics: '长亭外古道边芳草碧连天晚风拂柳笛声残夕阳山外山天之涯地之角知交半零落一壶浊酒尽余欢今宵别梦寒',
  },
  {
    title: '茉莉花',
    artist: '中国经典民歌',
    searchHint: '茉莉花',
    lyrics: '好一朵美丽的茉莉花好一朵美丽的茉莉花芬芳美丽满枝桠又香又白人人夸让我来将你摘下送给别人家茉莉花呀茉莉花',
  },
  {
    title: '我的祖国',
    artist: '郭兰英',
    searchHint: '我的祖国 郭兰英',
    lyrics: '一条大河波浪宽风吹稻花香两岸我家就在岸上住听惯了艄公的号子看惯了船上的白帆这是美丽的祖国是我生长的地方',
  },
  {
    title: '让我们荡起双桨',
    artist: '经典合唱',
    searchHint: '让我们荡起双桨',
    lyrics: '让我们荡起双桨小船儿推开波浪海面倒映着美丽的白塔四周环绕着绿树红墙小船儿轻轻飘荡在水中迎面吹来了凉爽的风',
  },
  {
    title: '难忘今宵',
    artist: '李谷一',
    searchHint: '难忘今宵 李谷一',
    lyrics: '难忘今宵难忘今宵不论天涯与海角神州万里同怀抱共祝愿祖国好祖国好告别今宵告别今宵不论新友与故交明年春来再相邀青山在人未老',
  },
  {
    title: '夕阳红',
    artist: '佟铁鑫',
    searchHint: '夕阳红 佟铁鑫',
    lyrics: '最美不过夕阳红温馨又从容夕阳是晚开的花夕阳是陈年的酒夕阳是迟到的爱夕阳是未了的情',
  },
  {
    title: '大海啊故乡',
    artist: '朱明瑛',
    searchHint: '大海啊故乡',
    lyrics: '小时候妈妈对我讲大海就是我故乡海边出生海里成长大海啊大海是我生活的地方海风吹海浪涌随我漂流四方',
  },
  {
    title: '军港之夜',
    artist: '苏小明',
    searchHint: '军港之夜 苏小明',
    lyrics: '军港的夜啊静悄悄海浪把战舰轻轻地摇年轻的水兵头枕着波涛睡梦中露出甜美的微笑海风你轻轻地吹海浪你轻轻地摇',
  },
  {
    title: '康定情歌',
    artist: '经典民歌',
    searchHint: '康定情歌',
    lyrics: '跑马溜溜的山上一朵溜溜的云哟端端溜溜的照在康定溜溜的城哟月亮弯弯康定溜溜的城哟李家溜溜的大姐人才溜溜的好哟',
  },
  {
    title: '滚滚长江东逝水',
    artist: '杨洪基',
    searchHint: '滚滚长江东逝水 杨洪基',
    lyrics: '滚滚长江东逝水浪花淘尽英雄是非成败转头空青山依旧在几度夕阳红白发渔樵江渚上惯看秋月春风一壶浊酒喜相逢古今多少事都付笑谈中',
  },
  {
    title: '友谊地久天长',
    artist: '经典民歌',
    searchHint: '友谊地久天长',
    lyrics: '怎能忘记旧日朋友心中能不怀想旧日朋友岂能相忘友谊地久天长友谊万岁朋友友谊万岁举杯痛饮同声歌颂友谊地久天长',
  },
  {
    title: '草原上升起不落的太阳',
    artist: '吴雁泽',
    searchHint: '草原上升起不落的太阳',
    lyrics: '蓝蓝的天上白云飘白云下面马儿跑挥动鞭儿响四方百鸟齐飞翔要是有人来问我这是什么地方我就骄傲地告诉他这是我的家乡',
  },
];

function isSafeHttpsHost(rawUrl: unknown, matcher: (hostname: string) => boolean): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!matcher(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeCoverUrl(rawUrl: unknown): string | null {
  return isSafeHttpsHost(
    rawUrl,
    (host) =>
      ALLOWED_COVER_HOSTS.has(host) ||
      host.endsWith('.mzstatic.com') ||
      host.endsWith('.coverartarchive.org') ||
      host.endsWith('.archive.org') ||
      host.endsWith('.audius.co') ||
      host.endsWith('.audius.org') ||
      host.endsWith('.jamendo.com')
  );
}

export function sanitizeAudioUrl(rawUrl: unknown): string | null {
  return isSafeHttpsHost(
    rawUrl,
    (host) =>
      host === 'archive.org' ||
      host.endsWith('.archive.org') ||
      host === 'upload.wikimedia.org' ||
      host === 'api.audius.co' ||
      host.endsWith('.audius.co') ||
      host.endsWith('.audius.org') ||
      host === 'cdn.freesound.org' ||
      host === 'prod-1.storage.jamendo.com' ||
      host.endsWith('.jamendo.com')
  );
}

async function fetchJsonWithTimeout<T>(
  url: string,
  extraHeaders: Record<string, string> = {},
  timeoutMs = 6000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        ...extraHeaders,
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllowedAudioStream(initialUrl: string): Promise<Response> {
  let currentUrl = initialUrl;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    for (let hops = 0; hops < 5; hops++) {
      const safe = sanitizeAudioUrl(currentUrl);
      if (!safe) throw new Error('BLOCKED_AUDIO_HOST');

      const resp = await fetch(safe, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'audio/*, application/ogg, application/octet-stream;q=0.9',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) throw new Error('INVALID_REDIRECT');
        currentUrl = new URL(location, safe).toString();
        continue;
      }
      return resp;
    }
    throw new Error('TOO_MANY_REDIRECTS');
  } finally {
    clearTimeout(timer);
  }
}

/* ===========================
 * FUZZY LYRIC RECOGNITION
 * =========================== */

function normalizeForFuzzy(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s,，。！？、；：“”‘’"'()（）【】《》—\-·.~!?:;]/g, '')
    .trim();
}

function computeFuzzyOverlap(queryNorm: string, lyricNorm: string): number {
  if (!queryNorm || !lyricNorm) return 0;
  if (lyricNorm.includes(queryNorm)) return 1.0;

  if (queryNorm.length >= 4) {
    let hits = 0;
    const total = queryNorm.length - 1;
    for (let i = 0; i < total; i++) {
      if (lyricNorm.includes(queryNorm.slice(i, i + 2))) hits++;
    }
    const score = hits / total;
    if (score >= 0.45) return score;
  }

  let charHits = 0;
  for (const ch of queryNorm) {
    if (lyricNorm.includes(ch)) charHits++;
  }
  return (charHits / queryNorm.length) * 0.55;
}

function searchCuratedLyrics(query: string): EdgeLyricCandidate[] {
  const norm = normalizeForFuzzy(query);
  if (norm.length < 4) return [];

  const matches: Array<{ entry: CuratedLyricEntry; score: number }> = [];
  for (const entry of CURATED_CLASSIC_LYRICS) {
    if (norm === normalizeForFuzzy(entry.title)) continue;
    const score = computeFuzzyOverlap(norm, normalizeForFuzzy(entry.lyrics));
    if (score >= 0.52) matches.push({ entry, score });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 3).map(({ entry }) => ({
    title: entry.title,
    artist: entry.artist,
    matchedSnippet: entry.lyrics.slice(0, 30),
    searchQuery: entry.searchHint,
  }));
}

export async function edgeLookupLyrics(query: string): Promise<EdgeLyricCandidate[]> {
  const trimmed = query.trim().slice(0, 120);
  if (trimmed.length < 3) return [];

  try {
    const data = await fetchJsonWithTimeout<{
      result?: {
        songs?: Array<{
          name?: string;
          artists?: Array<{ name?: string }>;
          lyrics?: { txt?: string };
        }>;
      };
    }>(
      `https://music.163.com/api/search/get?type=1006&limit=5&s=${encodeURIComponent(trimmed)}`,
      { Referer: 'https://music.163.com/' },
      4000
    );

    const songs = Array.isArray(data?.result?.songs) ? data.result.songs : [];
    return songs
      .filter((s) => typeof s.name === 'string' && s.name.trim().length > 0)
      .slice(0, 4)
      .map((s) => {
        const title = String(s.name).trim();
        const artist = Array.isArray(s.artists)
          ? s.artists
              .map((a) => (typeof a?.name === 'string' ? a.name.trim() : ''))
              .filter(Boolean)
              .slice(0, 2)
              .join(' / ')
          : '';
        const rawTxt = typeof s.lyrics?.txt === 'string' ? s.lyrics.txt : '';
        const matchedLine = rawTxt
          .split(/\r?\n/)
          .map((l) => l.replace(/\[[^\]]*\]/g, '').trim())
          .find((l) => l.length >= 4 && !/^(作词|作曲|编曲|演唱|制作)/.test(l));
        return {
          title,
          artist,
          matchedSnippet: (matchedLine || '').slice(0, 32),
          searchQuery: artist ? `${artist} ${title}` : title,
        };
      });
  } catch {
    return [];
  }
}

async function resolveFuzzyLyrics(query: string): Promise<EdgeLyricCandidate[]> {
  const trimmed = query.trim();
  const norm = normalizeForFuzzy(trimmed);
  if (norm.length < 4) return [];

  for (const [zh] of QUERY_ALIASES) {
    if (norm === normalizeForFuzzy(zh)) return [];
  }

  const curated = searchCuratedLyrics(trimmed);
  if (curated.length > 0) return curated;

  const remote = await edgeLookupLyrics(trimmed);
  const seen = new Set<string>();
  const deduped: EdgeLyricCandidate[] = [];
  for (const item of remote) {
    const key = normalizeForFuzzy(item.title);
    if (!key || key === norm || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped.slice(0, 4);
}

/* ===========================
 * ALBUM METADATA LOOKUP
 * =========================== */

export async function edgeSearchAlbums(query: string, trackCountHint = 0) {
  const trimmed = query.trim().slice(0, 120);
  if (!trimmed) {
    return { query: '', results: [], sources: { itunes: false, musicbrainz: false } };
  }

  const searchItunes = async (): Promise<EdgeAlbumCandidate[]> => {
    const encoded = encodeURIComponent(trimmed);
    const data = await fetchJsonWithTimeout<{ results?: Array<Record<string, unknown>> }>(
      `https://itunes.apple.com/search?term=${encoded}&entity=album&country=CN&lang=zh_cn&limit=8`
    );
    let items = Array.isArray(data?.results) ? data.results : [];
    if (items.length === 0) {
      const fb = await fetchJsonWithTimeout<{ results?: Array<Record<string, unknown>> }>(
        `https://itunes.apple.com/search?term=${encoded}&entity=album&limit=8`
      );
      items = Array.isArray(fb?.results) ? fb.results : [];
    }
    return items
      .filter((item) => item.collectionId && item.collectionName)
      .map((item) => {
        const rawArt =
          typeof item.artworkUrl100 === 'string'
            ? item.artworkUrl100.replace('100x100bb', '600x600bb')
            : null;
        return {
          id: String(item.collectionId),
          source: 'itunes' as const,
          title: String(item.collectionName),
          artist: String(item.artistName || '未知演唱者'),
          year: typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 4) : '',
          trackCount: Number(item.trackCount) || 0,
          genre: String(item.primaryGenreName || '经典音乐'),
          coverUrl: sanitizeCoverUrl(rawArt),
        };
      });
  };

  const searchMb = async (): Promise<EdgeAlbumCandidate[]> => {
    const data = await fetchJsonWithTimeout<{ releases?: Array<Record<string, unknown>> }>(
      `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(trimmed)}&fmt=json&limit=6`
    );
    const releases = Array.isArray(data?.releases) ? data.releases : [];
    return releases
      .filter((rel) => typeof rel.id === 'string' && typeof rel.title === 'string')
      .map((rel) => {
        const credits = Array.isArray(rel['artist-credit']) ? rel['artist-credit'] : [];
        const artist =
          credits
            .map((c: Record<string, unknown>) => (typeof c.name === 'string' ? c.name : ''))
            .filter(Boolean)
            .join(' / ') || '未知演唱者';
        const mbid = String(rel.id);
        return {
          id: mbid,
          source: 'musicbrainz' as const,
          title: String(rel.title),
          artist,
          year: typeof rel.date === 'string' ? rel.date.slice(0, 4) : '',
          trackCount: Number(rel['track-count']) || 0,
          genre: 'MusicBrainz 国际乐库',
          coverUrl: sanitizeCoverUrl(`https://coverartarchive.org/release/${mbid}/front-500`),
        };
      });
  };

  const [itunesRes, mbRes] = await Promise.allSettled([searchItunes(), searchMb()]);
  const combined: EdgeAlbumCandidate[] = [];
  if (itunesRes.status === 'fulfilled') combined.push(...itunesRes.value);
  if (mbRes.status === 'fulfilled') combined.push(...mbRes.value);

  const seen = new Set<string>();
  const deduped = combined.filter((alb) => {
    const key = `${alb.title.toLowerCase()}::${alb.artist.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (trackCountHint > 0) {
    deduped.sort((a, b) => {
      const diffA = a.trackCount > 0 ? Math.abs(a.trackCount - trackCountHint) : 999;
      const diffB = b.trackCount > 0 ? Math.abs(b.trackCount - trackCountHint) : 999;
      return diffA - diffB;
    });
  }

  return {
    query: trimmed,
    results: deduped.slice(0, 10),
    sources: {
      itunes: itunesRes.status === 'fulfilled',
      musicbrainz: mbRes.status === 'fulfilled',
    },
  };
}

export async function edgeGetAlbumDetails(
  source: 'itunes' | 'musicbrainz',
  id: string
): Promise<EdgeAlbumCandidate | null> {
  if (source === 'itunes') {
    if (!/^\d{4,16}$/.test(id)) return null;
    const urls = [
      `https://itunes.apple.com/lookup?id=${id}&entity=song&country=CN&lang=zh_cn`,
      `https://itunes.apple.com/lookup?id=${id}&entity=song&country=TW`,
      `https://itunes.apple.com/lookup?id=${id}&entity=song`,
    ];
    let albumEntry: Record<string, unknown> | undefined;
    let songEntries: Array<Record<string, unknown>> = [];

    for (const url of urls) {
      try {
        const data = await fetchJsonWithTimeout<{ results?: Array<Record<string, unknown>> }>(url);
        const results = Array.isArray(data?.results) ? data.results : [];
        const foundAlbum = results.find((r) => r.wrapperType === 'collection');
        const foundSongs = results.filter(
          (r) => r.wrapperType === 'track' && (r.kind === 'song' || typeof r.trackName === 'string')
        );
        if (foundAlbum && !albumEntry) albumEntry = foundAlbum;
        if (foundSongs.length > 0) {
          albumEntry = foundAlbum || albumEntry;
          songEntries = foundSongs;
          break;
        }
      } catch {
        // Next region
      }
    }

    if (!albumEntry) return null;
    songEntries.sort((a, b) => {
      const discDiff = (Number(a.discNumber) || 1) - (Number(b.discNumber) || 1);
      if (discDiff !== 0) return discDiff;
      return (Number(a.trackNumber) || 0) - (Number(b.trackNumber) || 0);
    });

    const rawArt =
      typeof albumEntry.artworkUrl100 === 'string'
        ? albumEntry.artworkUrl100.replace('100x100bb', '600x600bb')
        : null;

    const tracks: EdgeTrackMeta[] = songEntries.map((song, idx) => ({
      trackNumber: idx + 1,
      title: String(song.trackName || `第 ${idx + 1} 首`),
      artist: String(song.artistName || albumEntry?.artistName || '未知演唱者'),
      durationSec: Math.max(1, Math.round((Number(song.trackTimeMillis) || 210000) / 1000)),
    }));

    return {
      id: String(albumEntry.collectionId),
      source: 'itunes',
      title: String(albumEntry.collectionName || '未命名专辑'),
      artist: String(albumEntry.artistName || '未知演唱者'),
      year: typeof albumEntry.releaseDate === 'string' ? albumEntry.releaseDate.slice(0, 4) : '',
      trackCount: tracks.length || Number(albumEntry.trackCount) || 0,
      genre: String(albumEntry.primaryGenreName || '经典音乐'),
      coverUrl: sanitizeCoverUrl(rawArt),
      tracks,
    };
  }

  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const rel = await fetchJsonWithTimeout<Record<string, unknown>>(
    `https://musicbrainz.org/ws/2/release/${id}?inc=recordings+artists&fmt=json`
  );
  if (!rel || typeof rel.title !== 'string') return null;

  const credits = Array.isArray(rel['artist-credit']) ? rel['artist-credit'] : [];
  const albumArtist =
    credits
      .map((c: Record<string, unknown>) => (typeof c.name === 'string' ? c.name : ''))
      .filter(Boolean)
      .join(' / ') || '未知演唱者';

  const media = Array.isArray(rel.media) ? rel.media : [];
  const tracks: EdgeTrackMeta[] = [];
  let seq = 1;
  for (const medium of media) {
    const mediumTracks = Array.isArray((medium as Record<string, unknown>).tracks)
      ? ((medium as Record<string, unknown>).tracks as Array<Record<string, unknown>>)
      : [];
    for (const tr of mediumTracks) {
      const lengthMs =
        Number(tr.length) ||
        Number((tr.recording as Record<string, unknown> | undefined)?.length) ||
        210000;
      const trCredits = Array.isArray(tr['artist-credit']) ? tr['artist-credit'] : [];
      const trArtist =
        trCredits
          .map((c: Record<string, unknown>) => (typeof c.name === 'string' ? c.name : ''))
          .filter(Boolean)
          .join(' / ') || albumArtist;
      tracks.push({
        trackNumber: seq++,
        title: String(tr.title || `第 ${seq - 1} 首`),
        artist: trArtist,
        durationSec: Math.max(1, Math.round(lengthMs / 1000)),
      });
    }
  }

  return {
    id,
    source: 'musicbrainz',
    title: String(rel.title),
    artist: albumArtist,
    year: typeof rel.date === 'string' ? rel.date.slice(0, 4) : '',
    trackCount: tracks.length,
    genre: 'MusicBrainz 国际乐库',
    coverUrl: sanitizeCoverUrl(`https://coverartarchive.org/release/${id}/front-500`),
    tracks,
  };
}

/* ===========================
 * FULL-WEB AUDIO SEARCH (Edge-Safe Subrequest Budget <= 15)
 * =========================== */

function getAudioExt(name: string): string {
  const m = name.toLowerCase().match(/\.(flac|wav|mp3|ogg|m4a|opus)$/);
  return m ? m[1] : '';
}

function formatPriority(ext: string): number {
  switch (ext) {
    case 'flac':
      return 6;
    case 'wav':
      return 5;
    case 'm4a':
      return 4;
    case 'mp3':
      return 3;
    case 'ogg':
    case 'opus':
      return 2;
    default:
      return 0;
  }
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function cleanTrackDisplayTitle(
  fileName: string,
  metaTitle?: unknown,
  albumTitle?: string
): string {
  let candidate = '';
  if (typeof metaTitle === 'string' && metaTitle.trim().length > 1) {
    candidate = metaTitle.trim();
  } else {
    const base = fileName.split('/').pop() || fileName;
    candidate = base
      .replace(/\.[^/.]+$/, '')
      .replace(/^\d+[\s._-]+/, '')
      .replace(/_/g, ' ')
      .trim();
  }

  const isGeneric =
    !candidate ||
    /^\d{1,3}$/.test(candidate) ||
    /^(track|audio|song|disc|cd)\s*\d*$/i.test(candidate);
  if (isGeneric && albumTitle && albumTitle.trim()) {
    const numMatch = (candidate || fileName).match(/(\d{1,2})/);
    return numMatch ? `${albumTitle.trim()} - 第 ${Number(numMatch[1])} 曲` : albumTitle.trim();
  }
  return candidate || albumTitle?.trim() || '未命名曲目';
}

function expandSearchQueries(rawQuery: string): string[] {
  const trimmed = rawQuery.trim();
  const queries: string[] = [trimmed];
  for (const [zh, aliases] of QUERY_ALIASES) {
    if (trimmed.includes(zh)) {
      for (const alias of aliases) {
        if (!queries.includes(alias)) queries.push(alias);
      }
    }
  }
  return queries;
}

async function searchArchive(queryTerms: string[]): Promise<EdgeOnlineSong[]> {
  const cleanedTerms = queryTerms
    .map((t) => t.replace(/[()[\]{}"\\]/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 4);
  if (cleanedTerms.length === 0) return [];

  const titleClauses = cleanedTerms.map((t) => `title:"${t}"`).join(' OR ');
  const textClauses = cleanedTerms.map((t) => `(${t})`).join(' OR ');

  const titleSearchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    `(${titleClauses}) AND mediatype:(audio) AND NOT access-restricted-item:true`
  )}&fl[]=identifier,title,creator,year&sort[]=downloads+desc&rows=4&output=json`;

  const generalSearchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
    `(${textClauses}) AND mediatype:(audio) AND NOT access-restricted-item:true`
  )}&fl[]=identifier,title,creator,year&sort[]=downloads+desc&rows=5&output=json`;

  const [titleRes, generalRes] = await Promise.allSettled([
    fetchJsonWithTimeout<{ response?: { docs?: Array<Record<string, unknown>> } }>(titleSearchUrl, {}, 5000),
    fetchJsonWithTimeout<{ response?: { docs?: Array<Record<string, unknown>> } }>(generalSearchUrl, {}, 5000),
  ]);

  const docsMap = new Map<string, Record<string, unknown>>();
  for (const res of [titleRes, generalRes]) {
    if (res.status !== 'fulfilled') continue;
    const docs = res.value?.response?.docs || [];
    for (const d of docs) {
      const id = typeof d.identifier === 'string' ? d.identifier.trim() : '';
      if (id && !docsMap.has(id)) docsMap.set(id, d);
    }
  }

  // Cap to 5 items so Cloudflare Pages Functions stays well under the 50-subrequest limit
  const docs = Array.from(docsMap.values()).slice(0, 5);
  const tokens = cleanedTerms
    .join(' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const itemResults = await Promise.allSettled(
    docs.map(async (doc): Promise<EdgeOnlineSong[]> => {
      const identifier = typeof doc.identifier === 'string' ? doc.identifier.trim() : '';
      if (!identifier || !/^[A-Za-z0-9._-]+$/.test(identifier)) return [];

      const metaData = await fetchJsonWithTimeout<{ result?: Array<Record<string, unknown>> }>(
        `https://archive.org/metadata/${encodeURIComponent(identifier)}/files`,
        {},
        4500
      );

      const files = Array.isArray(metaData?.result) ? metaData.result : [];
      const playable = files.filter((f) => {
        if (f.private === 'true' || f.private === true) return false;
        const name = typeof f.name === 'string' ? f.name : '';
        if (!getAudioExt(name)) return false;
        const size = Number(f.size) || 0;
        return size > 25000 && size <= MAX_AUDIO_PROXY_BYTES;
      });
      if (playable.length === 0) return [];

      const byStem = new Map<string, Record<string, unknown>>();
      for (const f of playable) {
        const name = String(f.name);
        const stem = name.replace(/\.[^/.]+$/, '').toLowerCase();
        const existing = byStem.get(stem);
        if (!existing || formatPriority(getAudioExt(name)) > formatPriority(getAudioExt(String(existing.name)))) {
          byStem.set(stem, f);
        }
      }

      const scored = Array.from(byStem.values()).map((f) => {
        const hay = `${String(f.name)} ${String(f.title || '')} ${String(f.creator || '')}`.toLowerCase();
        let matchScore = 0;
        for (const tk of tokens) {
          if (hay.includes(tk)) matchScore += 12;
        }
        matchScore += formatPriority(getAudioExt(String(f.name)));
        const dur = Number(f.length) || 0;
        if (dur >= 60 && dur <= 900) matchScore += 2;
        return { f, matchScore };
      });
      scored.sort((a, b) => b.matchScore - a.matchScore);
      const picked = scored.slice(0, 4).map((s) => s.f);

      const creatorRaw = doc.creator;
      const docArtist = Array.isArray(creatorRaw)
        ? String(creatorRaw[0] || '')
        : typeof creatorRaw === 'string'
        ? creatorRaw.trim()
        : '';
      const albumTitle = typeof doc.title === 'string' ? doc.title.trim() : identifier;
      const docYear =
        typeof doc.year === 'string' || typeof doc.year === 'number'
          ? String(doc.year).slice(0, 4)
          : '';
      const coverUrl = sanitizeCoverUrl(`https://archive.org/services/img/${encodeURIComponent(identifier)}`);

      const tracksOut: EdgeOnlineSong[] = [];
      for (const chosen of picked) {
        const fileName = String(chosen.name);
        const ext = getAudioExt(fileName).toUpperCase();
        const dlUrl = `https://archive.org/download/${encodeURIComponent(
          identifier
        )}/${fileName.split('/').map(encodeURIComponent).join('/')}`;
        const safeUrl = sanitizeAudioUrl(dlUrl);
        if (!safeUrl) continue;

        const trackArtist =
          (typeof chosen.creator === 'string' && chosen.creator.trim()) || docArtist || '经典演奏版';
        const title = cleanTrackDisplayTitle(fileName, chosen.title, albumTitle);
        const isLossless = ext === 'FLAC' || ext === 'WAV';

        tracksOut.push({
          id: `archive-${identifier}-${simpleHash(fileName)}`,
          source: 'archive',
          title,
          artist: trackArtist,
          album: albumTitle,
          year: docYear,
          durationSec: Math.max(10, Math.round(Number(chosen.length) || 210)),
          coverUrl,
          audioUrl: safeUrl,
          sourceFormat: ext,
          audioKindLabel: isLossless ? `完整无损原轨 (${ext})` : `完整音轨 (${ext})`,
          isFullTrack: true,
          fileSizeBytes: Number(chosen.size) || undefined,
        });
      }
      return tracksOut;
    })
  );

  const combined: EdgeOnlineSong[] = [];
  for (const r of itemResults) {
    if (r.status === 'fulfilled') combined.push(...r.value);
  }
  return combined.slice(0, 14);
}

async function searchWikimedia(searchTerm: string): Promise<EdgeOnlineSong[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    `${searchTerm} filetype:audio`
  )}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json&origin=*`;

  const data = await fetchJsonWithTimeout<{
    query?: { pages?: Record<string, Record<string, unknown>> };
  }>(url, {}, 5000);

  const pages = Object.values(data?.query?.pages || {});
  const results: EdgeOnlineSong[] = [];
  for (const page of pages) {
    const infoList = Array.isArray(page.imageinfo) ? page.imageinfo : [];
    const info = infoList[0] as Record<string, unknown> | undefined;
    if (!info) continue;
    const rawUrl = typeof info.url === 'string' ? info.url.split('?')[0] : '';
    const safeUrl = sanitizeAudioUrl(rawUrl);
    const size = Number(info.size) || 0;
    if (!safeUrl || size < 180000 || size > MAX_AUDIO_PROXY_BYTES) continue;

    const ext = getAudioExt(rawUrl).toUpperCase() || 'OGG';
    const rawTitle = String(page.title || '')
      .replace(/^File:/i, '')
      .replace(/\.[^/.]+$/, '')
      .replace(/_/g, ' ')
      .trim();

    if (
      /^[a-z]{2,3}(-[a-z]{2,4})?-/i.test(rawTitle) ||
      /\b(pronunciation|spoken|variant\s*\d+)\b/i.test(rawTitle)
    ) {
      continue;
    }

    const extMeta = (info.extmetadata || {}) as Record<string, { value?: string }>;
    const rawArtist = (extMeta.Artist?.value || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);

    results.push({
      id: `wikimedia-${String(page.pageid || rawTitle)}`,
      source: 'wikimedia',
      title: rawTitle || '古典经典音频',
      artist: rawArtist || '经典演奏版',
      album: '全网公开音频',
      year: '',
      durationSec: Math.max(30, Math.round(size / 22000)),
      coverUrl: null,
      audioUrl: safeUrl,
      sourceFormat: ext,
      audioKindLabel:
        ext === 'FLAC' || ext === 'WAV' ? `完整无损原轨 (${ext})` : `完整音轨 (${ext})`,
      isFullTrack: true,
      fileSizeBytes: size,
    });
  }
  return results.slice(0, 6);
}

async function searchOpenverse(searchTerm: string): Promise<EdgeOnlineSong[]> {
  const data = await fetchJsonWithTimeout<{ results?: Array<Record<string, unknown>> }>(
    `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(searchTerm)}&page_size=8`,
    {},
    5000
  );
  const items = Array.isArray(data?.results) ? data.results : [];
  const songs: EdgeOnlineSong[] = [];
  for (const item of items) {
    const safeUrl = sanitizeAudioUrl(item.url);
    if (!safeUrl) continue;
    const durationMs = Number(item.duration) || 0;
    const durationSec = durationMs > 0 ? Math.max(10, Math.round(durationMs / 1000)) : 120;
    if (durationSec < 20) continue;
    const ext =
      typeof item.filetype === 'string' && item.filetype.trim()
        ? item.filetype.trim().toUpperCase()
        : getAudioExt(safeUrl).toUpperCase() || 'MP3';

    songs.push({
      id: `openverse-${String(item.id)}`,
      source: 'openverse',
      title: String(item.title || '开放音频曲目'),
      artist: String(item.creator || '演奏者'),
      album: String(
        item.audio_set
          ? (item.audio_set as Record<string, unknown>).title || '全网公开曲目'
          : '全网公开曲目'
      ),
      year: '',
      durationSec,
      coverUrl: sanitizeCoverUrl(item.thumbnail),
      audioUrl: safeUrl,
      sourceFormat: ext,
      audioKindLabel: `完整音轨 (${ext})`,
      isFullTrack: true,
    });
  }
  return songs.slice(0, 6);
}

async function searchAudius(searchTerm: string): Promise<EdgeOnlineSong[]> {
  const data = await fetchJsonWithTimeout<{ data?: Array<Record<string, unknown>> }>(
    `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
      searchTerm
    )}&app_name=LeDieArchive`,
    {},
    5000
  );
  const items = Array.isArray(data?.data) ? data.data : [];
  const songs: EdgeOnlineSong[] = [];
  for (const item of items) {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) continue;
    const durationSec = Number(item.duration) || 0;
    if (durationSec < 25) continue;

    const streamUrl = `https://api.audius.co/v1/tracks/${encodeURIComponent(
      id
    )}/stream?app_name=LeDieArchive`;
    const safeUrl = sanitizeAudioUrl(streamUrl);
    if (!safeUrl) continue;

    const user = (item.user || {}) as Record<string, unknown>;
    const artwork = (item.artwork || {}) as Record<string, unknown>;
    const releaseDate = typeof item.release_date === 'string' ? item.release_date : '';

    songs.push({
      id: `audius-${id}`,
      source: 'audius',
      title: String(item.title || '未命名曲目'),
      artist: String(user.name || user.handle || '音乐人'),
      album: String(item.genre || '全网流媒体音轨'),
      year: releaseDate.slice(0, 4) || '',
      durationSec: Math.round(durationSec),
      coverUrl: sanitizeCoverUrl(artwork['480x480'] || artwork['150x150']),
      audioUrl: safeUrl,
      sourceFormat: 'MP3',
      audioKindLabel: '完整音轨 (MP3)',
      isFullTrack: true,
    });
  }
  return songs.slice(0, 6);
}

export async function edgeSearchSongs(query: string) {
  const trimmed = query.trim().slice(0, 120);
  if (!trimmed) {
    return { query: '', lyricMatch: null, lyricCandidates: [], results: [] };
  }

  const lyricCandidates = await resolveFuzzyLyrics(trimmed);
  const lyricMatch = lyricCandidates[0] || null;

  const rawTerms: string[] = [];
  if (lyricMatch) {
    rawTerms.push(...expandSearchQueries(lyricMatch.title));
    if (lyricMatch.artist) rawTerms.push(...expandSearchQueries(lyricMatch.artist));
  }
  rawTerms.push(...expandSearchQueries(trimmed));

  const queryTerms = Array.from(new Set(rawTerms.filter(Boolean))).slice(0, 6);
  const preferredForeignTerm =
    queryTerms.find((t) => /^[A-Za-z0-9\s.'-]+$/.test(t)) || queryTerms[0] || trimmed;

  const [archiveRes, wikiRes, openverseRes, audiusRes] = await Promise.allSettled([
    searchArchive(queryTerms),
    searchWikimedia(preferredForeignTerm),
    searchOpenverse(preferredForeignTerm),
    searchAudius(lyricMatch ? lyricMatch.title : trimmed),
  ]);

  const combined: EdgeOnlineSong[] = [];
  if (archiveRes.status === 'fulfilled') combined.push(...archiveRes.value);
  if (wikiRes.status === 'fulfilled') combined.push(...wikiRes.value);
  if (openverseRes.status === 'fulfilled') combined.push(...openverseRes.value);
  if (audiusRes.status === 'fulfilled') combined.push(...audiusRes.value);

  const seenUrls = new Set<string>();
  const deduped = combined.filter((item) => {
    const key = item.audioUrl.toLowerCase();
    if (seenUrls.has(key)) return false;
    seenUrls.add(key);
    return true;
  });

  const relevanceTokens = queryTerms
    .join(' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scoreItem = (item: EdgeOnlineSong): number => {
    const titleHay = `${item.title} ${item.album}`.toLowerCase();
    const artistHay = item.artist.toLowerCase();
    let score = 0;
    for (const tk of relevanceTokens) {
      if (titleHay.includes(tk)) score += 20;
      else if (artistHay.includes(tk)) score += 10;
    }
    if (item.sourceFormat === 'FLAC' || item.sourceFormat === 'WAV') score += 6;
    if (item.durationSec >= 90) score += 2;
    return score;
  };

  deduped.sort((a, b) => {
    const diff = scoreItem(b) - scoreItem(a);
    if (diff !== 0) return diff;
    return b.durationSec - a.durationSec;
  });

  return {
    query: trimmed,
    lyricMatch,
    lyricCandidates,
    results: deduped.slice(0, 20),
  };
}
