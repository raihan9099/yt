const express = require('express');
const { execFile, spawn } = require('child_process');
const http = require('http');
const https = require('https');
const settings = require('./setting.json');
const cookie = require('./data/cookie.js');
const { renderPage } = require('./ui-render.js');

const app = express();
const ID_RE = /^[\w-]{11}$/;
const streamCache = new Map(); // id -> { url, title, channel, duration, exp }
const searchCache = new Map(); // key -> { results, exp }

// ---------- yt-dlp helpers (audio only, never downloads video) ----------
function ytdlp(args) {
  return new Promise((resolve, reject) => {
    execFile(
      settings.ytdlpPath,
      [...cookie.args(settings), '--no-warnings', ...args],
      { maxBuffer: 64 * 1024 * 1024, timeout: 45000 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || err.message).split('\n').filter(Boolean).pop() || 'yt-dlp failed';
          return reject(new Error(msg.includes('ENOENT') ? 'yt-dlp not found. Install it and check ytdlpPath in setting.json' : msg));
        }
        resolve(stdout);
      }
    );
  });
}

async function resolveAudio(id) {
  const hit = streamCache.get(id);
  if (hit && hit.exp > Date.now()) return hit;
  const out = await ytdlp([
    '-f', 'bestaudio[ext=m4a]/bestaudio',
    '--no-playlist',
    '--print', '%(title)s|||%(uploader)s|||%(duration)s|||%(urls)s',
    'https://www.youtube.com/watch?v=' + id,
  ]);
  const [title, channel, duration, urls] = out.trim().split('|||');
  const url = (urls || '').split('\n')[0];
  if (!url) throw new Error('No audio stream found for this video');
  const v = { title, channel, duration: Number(duration) || 0, url, exp: Date.now() + settings.streamCacheMinutes * 60000 };
  streamCache.set(id, v);
  return v;
}

// ---------- proxy with Range support so seeking works ----------
function proxy(req, res, url, extraHeaders, hops = 0) {
  if (hops > 5) return res.status(502).end();
  const lib = url.startsWith('https') ? https : http;
  const headers = { 'User-Agent': 'Mozilla/5.0' };
  if (req.headers.range) headers.Range = req.headers.range;
  const up = lib.get(url, { headers }, (r) => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location) {
      r.resume();
      return proxy(req, res, r.headers.location, extraHeaders, hops + 1);
    }
    const h = {};
    for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) if (r.headers[k]) h[k] = r.headers[k];
    res.writeHead(r.statusCode, { ...h, ...extraHeaders });
    r.pipe(res);
  });
  up.on('error', () => (res.headersSent ? res.end() : res.status(502).json({ error: 'Upstream error' })));
  res.on('close', () => up.destroy());
}

const safeName = (s) => String(s || 'audio').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'audio';
const fail = (res, e, code = 500) => res.status(code).json({ error: e.message || String(e) });

// ---------- routes ----------
app.disable('x-powered-by');

app.get('/', (req, res) => res.type('html').send(renderPage(settings)));

app.get('/api/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 200);
    if (!q) return res.json({ results: [] });
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || settings.searchLimit, 1), 100);
    const key = q.toLowerCase() + '|' + limit;
    const hit = searchCache.get(key);
    if (hit && hit.exp > Date.now()) return res.json({ results: hit.results });
    const out = await ytdlp(['--flat-playlist', '-J', `ytsearch${limit}:${q}`]);
    const results = (JSON.parse(out).entries || [])
      .filter((e) => e && ID_RE.test(e.id))
      .map((e) => ({ id: e.id, title: e.title, channel: e.channel || e.uploader || '', duration: e.duration || 0 }));
    searchCache.set(key, { results, exp: Date.now() + 5 * 60000 });
    res.json({ results });
  } catch (e) { fail(res, e); }
});

app.get('/api/suggest', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (!q) return res.json({ suggestions: [] });
  https
    .get('https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=' + encodeURIComponent(q), { headers: { 'User-Agent': 'Mozilla/5.0' } }, (r) => {
      let d = '';
      r.setEncoding('utf8');
      r.on('data', (c) => (d += c));
      r.on('end', () => {
        try { res.json({ suggestions: (JSON.parse(d)[1] || []).slice(0, 8) }); } catch (e) { res.json({ suggestions: [] }); }
      });
    })
    .on('error', () => res.json({ suggestions: [] }));
});

app.get('/api/info/:id', async (req, res) => {
  try {
    if (!ID_RE.test(req.params.id)) return fail(res, new Error('Bad video id'), 400);
    const v = await resolveAudio(req.params.id);
    res.json({ id: req.params.id, title: v.title, channel: v.channel, duration: v.duration });
  } catch (e) { fail(res, e); }
});

app.get('/api/stream/:id', async (req, res) => {
  try {
    if (!ID_RE.test(req.params.id)) return fail(res, new Error('Bad video id'), 400);
    const v = await resolveAudio(req.params.id);
    proxy(req, res, v.url, { 'Cache-Control': 'no-store' });
  } catch (e) { fail(res, e); }
});

app.get('/api/download/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (!ID_RE.test(id)) return fail(res, new Error('Bad video id'), 400);
    const v = await resolveAudio(id);
    const name = safeName(req.query.title || v.title);
    const fmt = req.query.format === 'mp3' ? 'mp3' : 'm4a';

    if (fmt === 'mp3') {
      const kbps = (settings.mp3Bitrates || [192]).includes(Number(req.query.kbps)) ? Number(req.query.kbps) : 192;
      const ff = spawn(settings.ffmpegPath, [
        '-hide_banner', '-loglevel', 'error', '-user_agent', 'Mozilla/5.0',
        '-i', v.url, '-vn', '-c:a', 'libmp3lame', '-b:a', kbps + 'k', '-f', 'mp3', 'pipe:1',
      ]);
      ff.on('error', () => (res.headersSent ? res.end() : fail(res, new Error('ffmpeg not found. Install it or choose original audio format'))));
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.mp3"; filename*=UTF-8''${encodeURIComponent(name)}.mp3`);
      ff.stdout.pipe(res);
      res.on('close', () => ff.kill('SIGKILL'));
      return;
    }

    // Original audio stream (usually m4a/AAC or webm/opus), no conversion needed
    const isWebm = /mime=audio%2Fwebm/.test(v.url);
    const ext = isWebm ? 'webm' : 'm4a';
    delete req.headers.range;
    proxy(req, res, v.url, {
      'Content-Disposition': `attachment; filename="${name}.${ext}"; filename*=UTF-8''${encodeURIComponent(name)}.${ext}`,
    });
  } catch (e) { fail(res, e); }
});

app.listen(settings.port, settings.host, () => {
  console.log(`${settings.appName} running at http://${settings.host === '0.0.0.0' ? 'localhost' : settings.host}:${settings.port}`);
});
