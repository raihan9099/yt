const icons = require('./svg.js');

// ---------- Browser code (serialized into the page via toString) ----------
function client(ICONS, CFG) {
  const $ = (s) => document.querySelector(s);
  const ic = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="${ICONS[n]}"/></svg>`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('yta_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('yta_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const a = $('#audio');
  const S = {
    queue: LS.get('queue', []), idx: LS.get('idx', -1), favs: LS.get('favs', []), hist: LS.get('hist', []),
    lists: LS.get('lists', {}), shuffle: LS.get('shuffle', false), repeat: LS.get('repeat', 0), auto: LS.get('auto', true),
    fmt: LS.get('fmt', 'm4a'), kbps: LS.get('kbps', 192), theme: LS.get('theme', CFG.defaultTheme), accent: LS.get('accent', CFG.accent),
    speed: LS.get('speed', 1), vol: LS.get('vol', 1),
    results: [], tab: 'search', q: '', limit: CFG.searchLimit, loading: false, err: '',
  };
  const KEYS = ['queue', 'idx', 'favs', 'hist', 'lists', 'shuffle', 'repeat', 'auto', 'fmt', 'kbps', 'theme', 'accent', 'speed', 'vol'];
  const save = () => KEYS.forEach((k) => LS.set(k, S[k]));
  const fmtT = (t) => {
    t = Math.floor(t || 0);
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  };
  let toastTimer;
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); };
  const api = async (p) => {
    const r = await fetch(p);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Request failed');
    return j;
  };
  const cur = () => S.queue[S.idx];
  const isFav = (id) => S.favs.some((t) => t.id === id);
  const slim = (t) => ({ id: t.id, title: t.title, channel: t.channel || '', duration: t.duration || 0 });

  // ----- theme -----
  function applyTheme() {
    document.documentElement.dataset.theme = S.theme;
    document.documentElement.style.setProperty('--accent', S.accent);
  }

  // ----- lists -----
  function getList(ctx) {
    if (ctx === 'search') return S.results;
    if (ctx === 'queue') return S.queue;
    if (ctx === 'favs') return S.favs;
    if (ctx === 'hist') return S.hist;
    if (ctx.startsWith('list:')) return S.lists[ctx.slice(5)] || [];
    return [];
  }
  function row(t, i, ctx) {
    const now = cur() && cur().id === t.id ? ' now' : '';
    const thumb = CFG.showThumbnails ? `<img loading="lazy" alt="" src="https://i.ytimg.com/vi/${esc(t.id)}/mqdefault.jpg">` : `<div class="noimg">${ic('music', 28)}</div>`;
    return `<div class="row${now}" data-i="${i}" data-ctx="${esc(ctx)}">
      ${thumb}
      <div class="meta"><b>${esc(t.title)}</b><span>${esc(t.channel)}${t.duration ? ' · ' + fmtT(t.duration) : ''}</span></div>
      <div class="acts">
        <button data-a="play" title="Play">${ic('play')}</button>
        <button data-a="next" title="Play next">${ic('next')}</button>
        <button data-a="add" title="Add to queue">${ic('add')}</button>
        <button data-a="fav" class="${isFav(t.id) ? 'on' : ''}" title="Favorite">${ic('heart')}</button>
        <button data-a="pl" title="Add to playlist">${ic('list')}</button>
        <button data-a="dl" title="Download audio">${ic('download')}</button>
        ${ctx === 'search' ? '' : `<button data-a="rm" title="Remove">${ic('trash')}</button>`}
      </div></div>`;
  }
  function listView(ctx, empty, extra) {
    const l = getList(ctx);
    return (extra || '') + (l.length ? l.map((t, i) => row(t, i, ctx)).join('') : `<p class="empty">${empty}</p>`);
  }

  // ----- views -----
  function render() {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab || (S.tab.startsWith('list:') && b.dataset.tab === 'lists')));
    const v = $('#view');
    if (S.tab === 'search') {
      let h = '';
      if (S.loading) h += '<p class="empty">Searching…</p>';
      else if (S.err) h += `<p class="empty err">${esc(S.err)}</p>`;
      else if (!S.results.length) h += `<p class="empty">${ic('headphones', 56)}<br>Search a song, podcast or paste a YouTube link.<br>Only audio is loaded, never video.</p>`;
      else h += `<div class="bar"><button class="btn" data-a="playall">${ic('play', 16)} Play all</button><button class="btn" data-a="addall">${ic('add', 16)} Queue all</button><button class="btn" data-a="dlall">${ic('download', 16)} Download all</button></div>`;
      h += S.results.map((t, i) => row(t, i, 'search')).join('');
      if (S.results.length && !S.loading) h += `<div class="bar"><button class="btn" data-a="more">Load more</button></div>`;
      v.innerHTML = h;
    } else if (S.tab === 'queue') {
      v.innerHTML = listView('queue', 'Queue is empty.', `<div class="bar"><button class="btn" data-a="clearq">${ic('trash', 16)} Clear</button><button class="btn" data-a="saveq">${ic('list', 16)} Save as playlist</button><button class="btn" data-a="dlall" data-ctx="queue">${ic('download', 16)} Download all</button><button class="btn" data-a="shufq">${ic('shuffle', 16)} Shuffle order</button></div>`);
    } else if (S.tab === 'favs') {
      v.innerHTML = listView('favs', 'No favorites yet. Tap the heart on any track.', `<div class="bar"><button class="btn" data-a="playctx" data-ctx="favs">${ic('play', 16)} Play all</button><button class="btn" data-a="dlall" data-ctx="favs">${ic('download', 16)} Download all</button></div>`);
    } else if (S.tab === 'hist') {
      v.innerHTML = listView('hist', 'Nothing played yet.', `<div class="bar"><button class="btn" data-a="clearh">${ic('trash', 16)} Clear history</button></div>`);
    } else if (S.tab === 'lists') {
      const names = Object.keys(S.lists);
      v.innerHTML = names.length
        ? names.map((n) => `<div class="row pl" data-name="${esc(n)}"><div class="noimg">${ic('list', 28)}</div><div class="meta"><b>${esc(n)}</b><span>${S.lists[n].length} tracks</span></div><div class="acts"><button data-a="openlist">${ic('list')}</button><button data-a="loadlist" title="Play">${ic('play')}</button><button data-a="dellist" title="Delete">${ic('trash')}</button></div></div>`).join('')
        : '<p class="empty">No playlists. Use “Save as playlist” in the Queue tab.</p>';
    } else if (S.tab.startsWith('list:')) {
      const n = S.tab.slice(5);
      v.innerHTML = listView(S.tab, 'Empty playlist.', `<div class="bar"><button class="btn" data-a="playctx" data-ctx="${esc(S.tab)}">${ic('play', 16)} Play all</button><button class="btn" data-a="dlall" data-ctx="${esc(S.tab)}">${ic('download', 16)} Download all</button><b class="ttl">${esc(n)}</b></div>`);
    } else if (S.tab === 'settings') {
      v.innerHTML = `<div class="set">
        <label>Download format <select id="s-fmt"><option value="m4a">Original audio (fast, no conversion)</option><option value="mp3">MP3 (needs ffmpeg)</option></select></label>
        <label>MP3 bitrate <select id="s-kbps">${CFG.mp3Bitrates.map((b) => `<option value="${b}">${b} kbps</option>`).join('')}</select></label>
        <label>Autoplay similar when queue ends <input type="checkbox" id="s-auto"></label>
        <label>Theme <select id="s-theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <label>Accent color <input type="color" id="s-accent"></label>
        <div class="bar"><button class="btn" data-a="export">${ic('download', 16)} Export library</button><button class="btn" data-a="import">${ic('upload', 16)} Import library</button></div>
        <p class="hint">Shortcuts: Space play/pause · ←/→ seek 10s · ↑/↓ volume · N next · P previous · M mute · F favorite · S shuffle · R repeat · [ / ] speed · / search</p></div>`;
      $('#s-fmt').value = S.fmt; $('#s-kbps').value = String(S.kbps); $('#s-auto').checked = S.auto; $('#s-theme').value = S.theme; $('#s-accent').value = S.accent;
    }
  }

  // ----- player -----
  function updatePlayer() {
    const t = cur();
    $('#np-title').textContent = t ? t.title : 'Nothing playing';
    $('#np-ch').textContent = t ? t.channel : '';
    $('#np-img').src = t && CFG.showThumbnails ? `https://i.ytimg.com/vi/${t.id}/default.jpg` : 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    $('#b-play').innerHTML = ic(a.paused ? 'play' : 'pause', 28);
    $('#b-fav').classList.toggle('on', !!t && isFav(t.id));
    $('#b-shuf').classList.toggle('on', S.shuffle);
    $('#b-rep').classList.toggle('on', S.repeat > 0);
    $('#b-rep').dataset.badge = S.repeat === 2 ? '1' : '';
    document.title = t ? t.title + ' · ' + CFG.appName : CFG.appName;
    if (t && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.channel, artwork: [{ src: `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }] });
    }
  }
  function playIdx(i) {
    if (i < 0 || i >= S.queue.length) return;
    S.idx = i;
    const t = cur();
    a.src = '/api/stream/' + t.id;
    a.playbackRate = S.speed;
    a.play().catch(() => {});
    S.hist = [slim(t)].concat(S.hist.filter((h) => h.id !== t.id)).slice(0, 200);
    save(); updatePlayer(); render();
  }
  function playList(list, i) { S.queue = list.map(slim); playIdx(i); }
  async function related() {
    const t = cur(); if (!t) return false;
    try {
      const q = (t.channel + ' ' + t.title.split(/[-–|(\[]/)[0]).trim();
      const j = await api('/api/search?q=' + encodeURIComponent(q) + '&limit=15');
      const have = new Set(S.queue.map((x) => x.id));
      const fresh = j.results.filter((x) => !have.has(x.id)).slice(0, 6);
      if (!fresh.length) return false;
      S.queue = S.queue.concat(fresh); save(); return true;
    } catch (e) { return false; }
  }
  async function next(fromEnd) {
    if (!S.queue.length) return;
    let n;
    if (S.shuffle && S.queue.length > 1) { do { n = Math.floor(Math.random() * S.queue.length); } while (n === S.idx); }
    else n = S.idx + 1;
    if (n >= S.queue.length) {
      if (S.repeat === 1) n = 0;
      else if (fromEnd && S.auto && (await related())) n = S.idx + 1;
      else { if (fromEnd) { a.pause(); updatePlayer(); } return; }
    }
    playIdx(n);
  }
  function prev() {
    if (a.currentTime > 4) { a.currentTime = 0; return; }
    playIdx(S.idx > 0 ? S.idx - 1 : 0);
  }
  const toggle = () => { if (!cur()) return; a.paused ? a.play().catch(() => {}) : a.pause(); };
  const toggleFav = (t) => {
    if (!t) return;
    S.favs = isFav(t.id) ? S.favs.filter((f) => f.id !== t.id) : [slim(t)].concat(S.favs);
    save(); updatePlayer(); render();
  };

  // ----- downloads -----
  function download(t) {
    const u = `/api/download/${t.id}?format=${S.fmt}&kbps=${S.kbps}&title=${encodeURIComponent(t.title)}`;
    const el = document.createElement('a');
    el.href = u; el.download = ''; document.body.appendChild(el); el.click(); el.remove();
    toast('Download started: ' + t.title.slice(0, 40));
  }
  function downloadMany(list) {
    if (list.length > 10 && !confirm('Download ' + list.length + ' tracks one after another?')) return;
    list.forEach((t, i) => setTimeout(() => download(t), i * 1800));
  }

  // ----- search -----
  const idFrom = (q) => { const m = q.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || q.match(/^([\w-]{11})$/); return m ? m[1] : null; };
  async function doSearch(q, limit) {
    S.tab = 'search'; S.q = q; S.err = ''; S.loading = true; render();
    try {
      const id = idFrom(q.trim());
      if (id) {
        const t = await api('/api/info/' + id);
        S.results = [t]; S.loading = false; render();
        S.queue = S.queue.concat([t]); playIdx(S.queue.length - 1);
        return;
      }
      const j = await api('/api/search?q=' + encodeURIComponent(q) + '&limit=' + limit);
      S.results = j.results; S.limit = limit;
      if (!j.results.length) S.err = 'No results.';
    } catch (e) { S.err = e.message; }
    S.loading = false; render();
  }

  // ----- events -----
  $('#view').addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const rowEl = b.closest('.row');
    const ctx = (rowEl && rowEl.dataset.ctx) || b.dataset.ctx || S.tab;
    const i = rowEl ? Number(rowEl.dataset.i) : -1;
    const list = getList(ctx);
    const t = list[i];
    const act = b.dataset.a;
    if (act === 'play') { ctx === 'queue' ? playIdx(i) : playList(list, i); }
    else if (act === 'next') { S.queue.splice(S.idx + 1, 0, slim(t)); save(); toast('Plays next'); render(); }
    else if (act === 'add') { S.queue.push(slim(t)); save(); toast('Added to queue'); if (S.idx < 0) playIdx(0); }
    else if (act === 'fav') toggleFav(t);
    else if (act === 'dl') download(t);
    else if (act === 'pl') {
      const n = prompt('Add to playlist (new or existing name):', Object.keys(S.lists)[0] || 'My playlist');
      if (n && n.trim()) { const k = n.trim(); S.lists[k] = (S.lists[k] || []).filter((x) => x.id !== t.id).concat([slim(t)]); save(); toast('Saved to ' + k); }
    }
    else if (act === 'rm') {
      if (ctx === 'queue') { S.queue.splice(i, 1); if (i < S.idx) S.idx--; else if (i === S.idx) S.idx = Math.min(S.idx, S.queue.length - 1); }
      else if (ctx === 'favs') S.favs.splice(i, 1);
      else if (ctx === 'hist') S.hist.splice(i, 1);
      else if (ctx.startsWith('list:')) S.lists[ctx.slice(5)].splice(i, 1);
      save(); render();
    }
    else if (act === 'playall') { if (S.results.length) playList(S.results, 0); }
    else if (act === 'playctx') { if (list.length) playList(list, 0); }
    else if (act === 'addall') { S.queue = S.queue.concat(S.results.map(slim)); save(); toast('Queued ' + S.results.length); if (S.idx < 0) playIdx(0); }
    else if (act === 'dlall') downloadMany(ctx === 'search' || !list.length ? S.results : list);
    else if (act === 'more') doSearch(S.q, S.limit + CFG.searchLimit);
    else if (act === 'clearq') { S.queue = []; S.idx = -1; a.pause(); a.removeAttribute('src'); save(); updatePlayer(); render(); }
    else if (act === 'shufq') {
      const c = cur(); const rest = S.queue.filter((x) => !c || x.id !== c.id);
      for (let k = rest.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
      S.queue = c ? [c].concat(rest) : rest; S.idx = c ? 0 : -1; save(); render();
    }
    else if (act === 'saveq') { const n = prompt('Playlist name:'); if (n && n.trim()) { S.lists[n.trim()] = S.queue.slice(); save(); toast('Playlist saved'); } }
    else if (act === 'clearh') { S.hist = []; save(); render(); }
    else if (act === 'openlist') { S.tab = 'list:' + b.closest('.pl').dataset.name; render(); }
    else if (act === 'loadlist') { const l = S.lists[b.closest('.pl').dataset.name] || []; if (l.length) playList(l, 0); }
    else if (act === 'dellist') { const n = b.closest('.pl').dataset.name; if (confirm('Delete playlist “' + n + '”?')) { delete S.lists[n]; save(); render(); } }
    else if (act === 'export') {
      const blob = new Blob([JSON.stringify({ favs: S.favs, hist: S.hist, lists: S.lists, queue: S.queue }, null, 2)], { type: 'application/json' });
      const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = 'audiotube-library.json'; el.click(); URL.revokeObjectURL(el.href);
    }
    else if (act === 'import') $('#file').click();
  });
  $('#view').addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 's-fmt') S.fmt = e.target.value;
    else if (id === 's-kbps') S.kbps = Number(e.target.value);
    else if (id === 's-auto') S.auto = e.target.checked;
    else if (id === 's-theme') { S.theme = e.target.value; applyTheme(); }
    else if (id === 's-accent') { S.accent = e.target.value; applyTheme(); }
    save();
  });
  $('#file').addEventListener('change', async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      const merge = (x, y) => { const seen = new Set(x.map((t) => t.id)); return x.concat((y || []).filter((t) => t && t.id && !seen.has(t.id))); };
      S.favs = merge(S.favs, j.favs); S.hist = merge(S.hist, j.hist); S.queue = merge(S.queue, j.queue);
      Object.keys(j.lists || {}).forEach((k) => { S.lists[k] = merge(S.lists[k] || [], j.lists[k]); });
      save(); render(); toast('Library imported');
    } catch (err) { toast('Invalid file'); }
    e.target.value = '';
  });
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; render(); }));
  $('#sform').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#q').value.trim(); if (q) doSearch(q, CFG.searchLimit); });
  $('#b-theme').addEventListener('click', () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); });

  // player controls
  $('#b-play').addEventListener('click', toggle);
  $('#b-next').addEventListener('click', () => next(false));
  $('#b-prev').addEventListener('click', prev);
  $('#b-shuf').addEventListener('click', () => { S.shuffle = !S.shuffle; save(); updatePlayer(); });
  $('#b-rep').addEventListener('click', () => { S.repeat = (S.repeat + 1) % 3; save(); updatePlayer(); toast(['Repeat off', 'Repeat all', 'Repeat one'][S.repeat]); });
  $('#b-fav').addEventListener('click', () => toggleFav(cur()));
  $('#b-dl').addEventListener('click', () => { if (cur()) download(cur()); });
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  $('#speed').innerHTML = speeds.map((s) => `<option value="${s}">${s}x</option>`).join('');
  $('#speed').value = String(S.speed);
  $('#speed').addEventListener('change', (e) => { S.speed = Number(e.target.value); a.playbackRate = S.speed; save(); });
  let sleepT, sleepEnd = false;
  $('#sleep').addEventListener('change', (e) => {
    clearTimeout(sleepT); sleepEnd = false;
    const v = Number(e.target.value);
    if (v > 0) { sleepT = setTimeout(() => { a.pause(); toast('Sleep timer: paused'); $('#sleep').value = '0'; }, v * 60000); toast('Sleep in ' + v + ' min'); }
    else if (v === -1) { sleepEnd = true; toast('Will stop after this track'); }
  });
  a.volume = S.vol;
  $('#vol').value = String(S.vol);
  $('#vol').addEventListener('input', (e) => { a.volume = Number(e.target.value); S.vol = a.volume; save(); });
  let dragging = false;
  $('#seek').addEventListener('input', () => { dragging = true; $('#t-cur').textContent = fmtT(($('#seek').value / 1000) * (a.duration || 0)); });
  $('#seek').addEventListener('change', () => { if (a.duration) a.currentTime = ($('#seek').value / 1000) * a.duration; dragging = false; });
  a.addEventListener('timeupdate', () => {
    if (!dragging) { $('#seek').value = a.duration ? (a.currentTime / a.duration) * 1000 : 0; $('#t-cur').textContent = fmtT(a.currentTime); }
    $('#t-dur').textContent = fmtT(a.duration || (cur() && cur().duration));
  });
  a.addEventListener('play', updatePlayer);
  a.addEventListener('pause', updatePlayer);
  a.addEventListener('ended', () => {
    if (sleepEnd) { sleepEnd = false; $('#sleep').value = '0'; toast('Sleep timer: stopped'); return; }
    if (S.repeat === 2) { a.currentTime = 0; a.play(); } else next(true);
  });
  a.addEventListener('error', () => { if (cur()) toast('Could not load audio for this track'); });

  if ('mediaSession' in navigator) {
    const h = (n, f) => { try { navigator.mediaSession.setActionHandler(n, f); } catch (e) {} };
    h('play', () => a.play()); h('pause', () => a.pause());
    h('nexttrack', () => next(false)); h('previoustrack', prev);
    h('seekto', (d) => { a.currentTime = d.seekTime; });
  }

  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (e.target.id === 'q') { if (e.key === 'Escape') e.target.blur(); return; }
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') a.currentTime += 10;
    else if (e.key === 'ArrowLeft') a.currentTime -= 10;
    else if (e.key === 'ArrowUp') { e.preventDefault(); a.volume = Math.min(1, a.volume + 0.05); $('#vol').value = a.volume; S.vol = a.volume; save(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); a.volume = Math.max(0, a.volume - 0.05); $('#vol').value = a.volume; S.vol = a.volume; save(); }
    else if (k === 'n') next(false);
    else if (k === 'p') prev();
    else if (k === 'm') a.muted = !a.muted;
    else if (k === 'f') toggleFav(cur());
    else if (k === 's') { S.shuffle = !S.shuffle; save(); updatePlayer(); }
    else if (k === 'r') $('#b-rep').click();
    else if (e.key === '[' || e.key === ']') {
      const j = Math.max(0, Math.min(speeds.length - 1, speeds.indexOf(S.speed) + (e.key === ']' ? 1 : -1)));
      S.speed = speeds[j]; a.playbackRate = S.speed; $('#speed').value = String(S.speed); save();
    }
    else if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
  });

  applyTheme();
  if (cur()) { a.src = '/api/stream/' + cur().id; a.playbackRate = S.speed; }
  updatePlayer();
  render();
}

// ---------- Page ----------
function renderPage(cfg) {
  const i = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="${icons[n]}"/></svg>`;
  const pub = {
    appName: cfg.appName, accent: cfg.accent, defaultTheme: cfg.defaultTheme, searchLimit: cfg.searchLimit,
    showThumbnails: cfg.showThumbnails !== false, mp3Bitrates: cfg.mp3Bitrates || [128, 192, 320],
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html>
<html lang="en" data-theme="${esc(cfg.defaultTheme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(cfg.appName)}</title>
<style>
:root{--accent:${esc(cfg.accent)};--bg:#0f0f0f;--panel:#181818;--panel2:#242424;--text:#f1f1f1;--mute:#aaa;--line:#2f2f2f}
[data-theme=light]{--bg:#fafafa;--panel:#fff;--panel2:#eee;--text:#111;--mute:#666;--line:#ddd}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.4 system-ui,Segoe UI,Roboto,sans-serif;padding-bottom:150px}
button,select,input{font:inherit;color:inherit}button{background:none;border:0;cursor:pointer;border-radius:50%;width:38px;height:38px;display:inline-grid;place-items:center}
button:hover{background:var(--panel2)}button.on{color:var(--accent)}
header{position:sticky;top:0;z-index:5;background:var(--bg);display:flex;gap:12px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line)}
.logo{display:flex;gap:8px;align-items:center;font-weight:700;font-size:18px;color:var(--accent)}
#sform{flex:1;display:flex;max-width:640px;margin:0 auto}
#q{flex:1;padding:9px 16px;border-radius:20px 0 0 20px;border:1px solid var(--line);background:var(--panel);outline:0}
#q:focus{border-color:var(--accent)}
#sform button{width:56px;border-radius:0 20px 20px 0;border:1px solid var(--line);border-left:0;background:var(--panel2)}
nav{display:flex;gap:6px;overflow:auto;padding:10px 16px;max-width:980px;margin:auto}
.tab{width:auto;height:auto;border-radius:18px;padding:6px 14px;background:var(--panel2);white-space:nowrap;display:flex;gap:6px;align-items:center}
.tab.on{background:var(--text);color:var(--bg)}
main{max-width:980px;margin:auto;padding:0 16px}
.row{display:flex;gap:12px;align-items:center;padding:8px;border-radius:10px}
.row:hover{background:var(--panel)}.row.now{background:var(--panel2);outline:1px solid var(--accent)}
.row img,.noimg{width:128px;height:72px;border-radius:8px;object-fit:cover;background:var(--panel2);flex:none;display:grid;place-items:center;color:var(--mute)}
.meta{flex:1;min-width:0}.meta b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.meta span{color:var(--mute);font-size:13px}
.acts{display:flex;flex-wrap:wrap;justify-content:flex-end;max-width:270px}.acts button{width:34px;height:34px}
.bar{display:flex;gap:8px;flex-wrap:wrap;padding:8px 0;align-items:center}.ttl{margin-left:8px}
.btn{width:auto;height:auto;border-radius:18px;padding:7px 14px;background:var(--panel2);display:inline-flex;gap:6px;align-items:center}
.empty{text-align:center;color:var(--mute);padding:60px 0}.err{color:#ff6b6b}
.set{display:grid;gap:14px;max-width:520px;padding-top:10px}.set label{display:flex;justify-content:space-between;align-items:center;gap:12px}
select,input[type=color]{background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:6px}.hint{color:var(--mute);font-size:13px}
footer{position:fixed;left:0;right:0;bottom:0;background:var(--panel);border-top:1px solid var(--line);padding:8px 16px;z-index:6}
.np{display:flex;gap:12px;align-items:center;max-width:980px;margin:auto}
#np-img{width:48px;height:48px;border-radius:6px;background:var(--panel2);object-fit:cover;flex:none}
.np .meta{max-width:260px}.ctrl{display:flex;align-items:center;gap:2px;margin-left:auto;flex-wrap:wrap;justify-content:flex-end}
#b-play{background:var(--text);color:var(--bg);width:46px;height:46px}
#b-rep{position:relative}#b-rep[data-badge="1"]::after{content:"1";position:absolute;font-size:9px;font-weight:700}
.prog{display:flex;gap:10px;align-items:center;max-width:980px;margin:6px auto 0;font-size:12px;color:var(--mute)}
input[type=range]{accent-color:var(--accent);flex:1;min-width:0}#vol{max-width:90px;flex:none}
#speed,#sleep{padding:4px;font-size:12px}
#toast{position:fixed;left:50%;bottom:130px;transform:translate(-50%,20px);background:var(--text);color:var(--bg);padding:8px 16px;border-radius:20px;opacity:0;pointer-events:none;transition:.25s;z-index:9}
#toast.on{opacity:1;transform:translate(-50%,0)}
@media(max-width:700px){.row img,.noimg{width:84px;height:48px}.acts{max-width:130px}.np .meta{max-width:120px}#vol{display:none}.logo span{display:none}}
</style>
</head>
<body>
<header>
  <div class="logo">${i('headphones', 28)}<span>${esc(cfg.appName)}</span></div>
  <form id="sform"><input id="q" placeholder="Search or paste a YouTube link…  ( / )" autocomplete="off"><button title="Search">${i('search')}</button></form>
  <button id="b-theme" title="Toggle theme">${i('moon')}</button>
</header>
<nav>
  <button class="tab on" data-tab="search">${i('search', 16)} Search</button>
  <button class="tab" data-tab="queue">${i('list', 16)} Queue</button>
  <button class="tab" data-tab="favs">${i('heart', 16)} Favorites</button>
  <button class="tab" data-tab="lists">${i('music', 16)} Playlists</button>
  <button class="tab" data-tab="hist">${i('history', 16)} History</button>
  <button class="tab" data-tab="settings">${i('gear', 16)} Settings</button>
</nav>
<main id="view"></main>
<footer>
  <div class="np">
    <img id="np-img" alt="">
    <div class="meta"><b id="np-title">Nothing playing</b><span id="np-ch"></span></div>
    <div class="ctrl">
      <button id="b-shuf" title="Shuffle (S)">${i('shuffle')}</button>
      <button id="b-prev" title="Previous (P)">${i('prev', 24)}</button>
      <button id="b-play" title="Play/Pause (Space)">${i('play', 28)}</button>
      <button id="b-next" title="Next (N)">${i('next', 24)}</button>
      <button id="b-rep" title="Repeat (R)">${i('repeat')}</button>
      <button id="b-fav" title="Favorite (F)">${i('heart')}</button>
      <button id="b-dl" title="Download audio">${i('download')}</button>
      <select id="speed" title="Speed"></select>
      <select id="sleep" title="Sleep timer"><option value="0">Sleep: off</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option><option value="60">60 min</option><option value="90">90 min</option><option value="-1">End of track</option></select>
    </div>
  </div>
  <div class="prog"><span id="t-cur">0:00</span><input id="seek" type="range" min="0" max="1000" value="0"><span id="t-dur">0:00</span>${i('volume', 16)}<input id="vol" type="range" min="0" max="1" step="0.01" value="1"></div>
</footer>
<audio id="audio" preload="none"></audio>
<input id="file" type="file" accept="application/json" hidden>
<div id="toast"></div>
<script>(${client.toString()})(${JSON.stringify(icons)}, ${JSON.stringify(pub)});</script>
</body>
</html>`;
}

module.exports = { renderPage };
