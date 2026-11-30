const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const edgeEngine = require('./musicEdgeEngine.cjs');

let mainWindow = null;
let localServer = null;
let serverPort = 0;

// Active temporary rip session storage (cleaned up automatically)
let activeRipSession = {
  token: '',
  dir: '',
  files: new Map(), // trackNumber -> absolutePath
};

function cleanupActiveRipDir() {
  if (activeRipSession.dir && fs.existsSync(activeRipSession.dir)) {
    try {
      fs.rmSync(activeRipSession.dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
  activeRipSession = { token: '', dir: '', files: new Map() };
}

function getDistDir() {
  // Packaged app bundles dist inside app resources; dev run uses ../dist
  const packagedDist = path.join(__dirname, 'dist');
  if (fs.existsSync(path.join(packagedDist, 'index.html'))) {
    return packagedDist;
  }
  return path.resolve(__dirname, '..', 'dist');
}

function getWinRipperScriptPath() {
  // Unpacked outside asar so powershell.exe can execute it directly
  const unpacked = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'winCdRipper.ps1');
  if (fs.existsSync(unpacked)) {
    return unpacked;
  }
  return path.join(__dirname, 'winCdRipper.ps1');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

function startLocalLoopbackServer() {
  return new Promise((resolve, reject) => {
    const distDir = getDistDir();

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const pathname = reqUrl.pathname;

        // 1. Serve securely tokenized ripped CD track files to renderer
        if (pathname === '/api/desktop/rip-file') {
          const token = reqUrl.searchParams.get('token') || '';
          const trackNum = Number(reqUrl.searchParams.get('track') || 0);
          if (
            !activeRipSession.token ||
            token !== activeRipSession.token ||
            !activeRipSession.files.has(trackNum)
          ) {
            sendJson(res, 404, { error: 'Track not found' });
            return;
          }
          const filePath = activeRipSession.files.get(trackNum);
          const stat = fs.statSync(filePath);
          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'audio/wav',
            'Content-Length': String(stat.size),
            'Cache-Control': 'no-store',
          });
          fs.createReadStream(filePath).pipe(res);
          return;
        }

        // 2. Music API routes (shared with Cloudflare Pages Functions)
        if (pathname === '/api/music/search') {
          const q = (reqUrl.searchParams.get('q') || '').trim();
          const trackCount = Math.max(0, Math.min(99, Number(reqUrl.searchParams.get('trackCount')) || 0));
          const result = await edgeEngine.edgeSearchAlbums(q, trackCount);
          sendJson(res, 200, result);
          return;
        }

        if (pathname === '/api/music/release') {
          const source = reqUrl.searchParams.get('source');
          const id = (reqUrl.searchParams.get('id') || '').trim();
          if (source !== 'itunes' && source !== 'musicbrainz') {
            sendJson(res, 400, { error: '无效的数据源' });
            return;
          }
          const album = await edgeEngine.edgeGetAlbumDetails(source, id);
          if (!album) {
            sendJson(res, 404, { error: '未找到该专辑详细曲目' });
            return;
          }
          sendJson(res, 200, { album });
          return;
        }

        if (pathname === '/api/music/search-songs') {
          const q = (reqUrl.searchParams.get('q') || '').trim();
          const result = await edgeEngine.edgeSearchSongs(q);
          sendJson(res, 200, result);
          return;
        }

        if (pathname === '/api/music/lyrics') {
          const q = (reqUrl.searchParams.get('q') || '').trim();
          const candidates = await edgeEngine.edgeLookupLyrics(q);
          sendJson(res, 200, { candidates });
          return;
        }

        if (pathname === '/api/music/audio-proxy') {
          const safeUrl = edgeEngine.sanitizeAudioUrl(reqUrl.searchParams.get('url'));
          if (!safeUrl) {
            sendJson(res, 400, { error: '无效或不受支持的音频来源地址' });
            return;
          }
          const upstream = await edgeEngine.fetchAllowedAudioStream(safeUrl);
          if (!upstream.ok || !upstream.body) {
            sendJson(res, 502, { error: '暂无法读取该在线音轨' });
            return;
          }
          const contentLen = Number(upstream.headers.get('content-length') || 0);
          if (contentLen > edgeEngine.MAX_AUDIO_PROXY_BYTES) {
            sendJson(res, 413, { error: '音频文件过大（超过 45MB 限制）' });
            return;
          }
          const headers = {
            'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg',
            'Cache-Control': 'public, max-age=600',
            'X-Content-Type-Options': 'nosniff',
          };
          if (contentLen > 0) headers['Content-Length'] = String(contentLen);
          res.writeHead(200, headers);
          await pipeline(Readable.fromWeb(upstream.body), res);
          return;
        }

        // 3. Serve static frontend files from dist/
        const cleanPath = decodeURIComponent(pathname).replace(/^\/+/, '');
        let targetFile = path.resolve(distDir, cleanPath || 'index.html');
        if (!targetFile.startsWith(distDir)) {
          sendJson(res, 403, { error: 'Forbidden' });
          return;
        }
        if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
          targetFile = path.join(distDir, 'index.html');
        }
        const ext = path.extname(targetFile).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        });
        fs.createReadStream(targetFile).pipe(res);
      } catch {
        if (!res.headersSent) {
          sendJson(res, 500, { error: 'Internal error' });
        }
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      serverPort = typeof addr === 'object' && addr ? addr.port : 0;
      localServer = server;
      resolve(serverPort);
    });
  });
}

/* ===========================
 * OPTICAL DRIVE IPC HANDLERS
 * =========================== */

function listWindowsCdDrives() {
  return new Promise((resolve) => {
    const scriptPath = getWinRipperScriptPath();
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-Action', 'list'],
      { windowsHide: true, maxBuffer: 2 * 1024 * 1024, timeout: 15000 },
      (err, stdout) => {
        if (err || !stdout || !stdout.trim()) {
          resolve([]);
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

function listMacCdDrives() {
  const drives = [];
  if (!fs.existsSync('/Volumes')) return drives;
  for (const name of fs.readdirSync('/Volumes')) {
    const volPath = path.join('/Volumes', name);
    try {
      const entries = fs.readdirSync(volPath);
      const aiffFiles = entries
        .filter((f) => /\.(aiff|aif)$/i.test(f))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (aiffFiles.length > 0) {
        drives.push({
          driveLetter: volPath,
          volumeLabel: name,
          hasAudioCd: true,
          discId: '',
          trackCount: aiffFiles.length,
          tracks: aiffFiles.map((_, idx) => ({ trackNumber: idx + 1, durationSec: 210 })),
        });
      }
    } catch {
      // skip inaccessible volumes
    }
  }
  return drives;
}

ipcMain.handle('cd:list-drives', async () => {
  if (process.platform === 'win32') {
    return await listWindowsCdDrives();
  }
  if (process.platform === 'darwin') {
    return listMacCdDrives();
  }
  return [];
});

ipcMain.handle('cd:rip-disc', async (event, driveLetter) => {
  cleanupActiveRipDir();

  // macOS: direct AIFF files from mounted Audio CD volume
  if (process.platform === 'darwin') {
    const volPath = String(driveLetter || '');
    if (!volPath.startsWith('/Volumes/') || volPath.includes('..')) {
      throw new Error('无效的光盘路径');
    }
    const entries = fs
      .readdirSync(volPath)
      .filter((f) => /\.(aiff|aif)$/i.test(f))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const token = crypto.randomBytes(16).toString('hex');
    const fileMap = new Map();
    const tracks = entries.map((fname, idx) => {
      const trackNum = idx + 1;
      fileMap.set(trackNum, path.join(volPath, fname));
      return {
        trackNumber: trackNum,
        fileName: fname,
        durationSec: 210,
        fileUrl: `/api/desktop/rip-file?token=${token}&track=${trackNum}`,
      };
    });
    activeRipSession = { token, dir: '', files: fileMap };
    return {
      driveLetter: volPath,
      volumeLabel: path.basename(volPath),
      discId: '',
      tracks,
    };
  }

  // Windows: direct raw CDDA sector extraction via native DeviceIoControl
  if (process.platform !== 'win32') {
    throw new Error('当前系统请使用“打开光盘或音乐文件夹”导入音轨');
  }

  const cleanLetter = String(driveLetter || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!/^[A-Z]$/.test(cleanLetter)) {
    throw new Error('无效的光驱盘符');
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledie-cd-'));
  const scriptPath = getWinRipperScriptPath();

  return await new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-Action',
        'rip',
        '-Drive',
        cleanLetter,
        '-OutDir',
        tempDir,
      ],
      { windowsHide: true }
    );

    let lineBuf = '';
    let stderrText = '';
    let donePayload = null;

    child.stdout.on('data', (chunk) => {
      lineBuf += chunk.toString('utf8');
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.type === 'progress') {
            event.sender.send('cd:rip-progress', {
              track: parsed.track,
              total: parsed.total,
              percent: parsed.percent,
            });
          } else if (parsed.type === 'done') {
            donePayload = parsed;
          }
        } catch {
          // ignore non-JSON lines
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrText += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {}
      reject(new Error(`启动光驱读取失败：${err.message}`));
    });

    child.on('close', (code) => {
      if (lineBuf.trim()) {
        try {
          const parsed = JSON.parse(lineBuf.trim());
          if (parsed.type === 'done') donePayload = parsed;
        } catch {}
      }

      if (code !== 0 || !donePayload || !Array.isArray(donePayload.tracks)) {
        try {
          fs.rmSync(tempDir, { recursive: true, force: true });
        } catch {}
        reject(
          new Error(
            stderrText.trim()
              ? `光驱读取未完成，请确认光盘无严重划痕后重试。`
              : '光驱中未检测到可提取的音乐 CD 音轨。'
          )
        );
        return;
      }

      const token = crypto.randomBytes(16).toString('hex');
      const fileMap = new Map();
      const tracks = donePayload.tracks.map((tr) => {
        const fullPath = path.join(tempDir, path.basename(tr.fileName));
        fileMap.set(tr.trackNumber, fullPath);
        return {
          trackNumber: tr.trackNumber,
          fileName: tr.fileName,
          durationSec: tr.durationSec || 210,
          fileUrl: `/api/desktop/rip-file?token=${token}&track=${tr.trackNumber}`,
        };
      });

      activeRipSession = { token, dir: tempDir, files: fileMap };
      resolve({
        driveLetter: cleanLetter,
        volumeLabel: donePayload.volumeLabel || '',
        discId: donePayload.discId || '',
        tracks,
      });
    });
  });
});

ipcMain.handle('cd:lookup-discid', async (_event, discId) => {
  const cleanId = String(discId || '').trim();
  if (!/^[A-Za-z0-9._-]{20,40}$/.test(cleanId)) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch(
        `https://musicbrainz.org/ws/2/discid/${encodeURIComponent(
          cleanId
        )}?inc=recordings+artists&fmt=json`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'LeDieArchive/1.0.0 (WindowsDesktop; senior-audio-archiver)',
          },
          signal: controller.signal,
        }
      );
      if (!resp.ok) return null;
      const data = await resp.json();
      const releases = Array.isArray(data?.releases) ? data.releases : [];
      if (releases.length === 0) return null;

      const rel = releases[0];
      const credits = Array.isArray(rel['artist-credit']) ? rel['artist-credit'] : [];
      const albumArtist =
        credits
          .map((c) => (typeof c?.name === 'string' ? c.name : ''))
          .filter(Boolean)
          .join(' / ') || '未知演唱者';

      const media = Array.isArray(rel.media) ? rel.media : [];
      const matchedMedium =
        media.find(
          (m) => Array.isArray(m.discs) && m.discs.some((d) => d.id === cleanId)
        ) || media[0];

      const rawTracks = Array.isArray(matchedMedium?.tracks) ? matchedMedium.tracks : [];
      const tracks = rawTracks.map((tr, idx) => {
        const trCredits = Array.isArray(tr['artist-credit']) ? tr['artist-credit'] : [];
        const trArtist =
          trCredits
            .map((c) => (typeof c?.name === 'string' ? c.name : ''))
            .filter(Boolean)
            .join(' / ') || albumArtist;
        const lenMs = Number(tr.length) || Number(tr.recording?.length) || 210000;
        return {
          trackNumber: idx + 1,
          title: String(tr.title || `第 ${idx + 1} 首`),
          artist: trArtist,
          durationSec: Math.max(1, Math.round(lenMs / 1000)),
        };
      });

      return {
        id: String(rel.id || cleanId),
        source: 'musicbrainz',
        title: String(rel.title || '未命名专辑'),
        artist: albumArtist,
        year: typeof rel.date === 'string' ? rel.date.slice(0, 4) : '',
        trackCount: tracks.length,
        genre: '光盘指纹精准识别',
        coverUrl: rel.id
          ? `https://coverartarchive.org/release/${encodeURIComponent(rel.id)}/front-500`
          : null,
        tracks,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
});

async function createMainWindow() {
  const port = await startLocalLoopbackServer();
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    title: '乐碟珍藏 — 无损光盘转存与搜歌助手',
    backgroundColor: '#F4F4F2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  void createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  cleanupActiveRipDir();
  if (localServer) {
    localServer.close();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
