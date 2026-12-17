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
    speed: LS.get('speed', 1), vol: LS.get('vol', 1), mini: LS.get('mini', false),
    results: [], tab: 'home', q: '', limit: CFG.searchLimit, loading: false, err: '',
    feed: {}, catName: '', npOpen: false,
  };
  const KEYS = ['queue', 'idx', 'favs', 'hist', 'lists', 'shuffle', 'repeat', 'auto', 'fmt', 'kbps', 'theme', 'accent', 'speed', 'vol', 'mini'];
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
  const thumb = (id, q) => `https://i.ytimg.com/vi/${id}/${q || 'mqdefault'}.jpg`;

  function applyTheme() {
    document.documentElement.dataset.theme = S.theme;
    document.documentElement.style.setProperty('--accent', S.accent);
    document.body.classList.toggle('mini', S.mini);
  }

  // ----- home feed categories (auto-loaded, infinite scroll) -----
  const forYou = () => {
    const ch = [...new Set(S.hist.map((h) => h.channel).filter(Boolean))].slice(0, 3);
    return ch.length ? ch.join(' ') + ' songs' : null;
  };
  const cats = () => { const c = CFG.categories.slice(); const fy = forYou(); return fy ? [{ name: 'For you', q: fy }].concat(c) : c; };
  const curCat = () => { const c = cats(); return c.find((x) => x.name === S.catName) || c[0]; };
  const feedOf = (c) => S.feed[c.name] || (S.feed[c.name] = { items: [], limit: 0, done: false, loading: false, err: '' });
  async function loadFeed() {
    const c = curCat(); const f = feedOf(c);
    if (f.loading || f.done) return;
    f.loading = true; f.err = ''; if (S.tab === 'home') render();
    const nl = f.limit ? f.limit + CFG.searchLimit : CFG.searchLimit;
    try {
      const j = await api('/api/search?q=' + encodeURIComponent(c.q) + '&limit=' + nl);
      const have = new Set(f.items.map((x) => x.id));
      const fresh = j.results.filter((x) => !have.has(x.id));
      f.items = f.items.concat(fresh); f.limit = nl;
      if (!fresh.length || nl >= 100) f.done = true;
    } catch (e) { f.err = e.message; f.done = true; }
    f.loading = false; if (S.tab === 'home') render();
  }

  // ----- lists -----
  function getList(ctx) {
    if (ctx === 'feed') return feedOf(curCat()).items;
    if (ctx === 'search') return S.results;
    if (ctx === 'queue') return S.queue;
    if (ctx === 'favs') return S.favs;
    if (ctx === 'hist') return S.hist;
    if (ctx.startsWith('list:')) return S.lists[ctx.slice(5)] || [];
    return [];
  }
  const isNow = (t) => cur() && cur().id === t.id;
  const eq = '<span class="eq"><i></i><i></i><i></i></span>';
  function card(t, i, ctx, mini) {
    const img = CFG.showThumbnails ? `<img loading="lazy" alt="" src="${thumb(t.id)}">` : `<div class="noimg">${ic('music', 32)}</div>`;
    return `<div class="card${mini ? ' mini' : ''}${isNow(t) ? ' now' : ''}" data-i="${i}" data-ctx="${ctx}">
      <div class="thumb">${img}${t.duration ? `<span class="dur">${fmtT(t.duration)}</span>` : ''}${isNow(t) && !a.paused ? eq : `<span class="pbtn">${ic('play', 26)}</span>`}</div>
      <div class="cmeta"><b>${esc(t.title)}</b><span>${esc(t.channel)}</span></div>
      ${mini ? '' : `<div class="cacts"><button data-a="fav" class="${isFav(t.id) ? 'on' : ''}" title="Favorite">${ic('heart', 18)}</button><button data-a="add" title="Add to queue">${ic('add', 18)}</button><button data-a="pl" title="Add to playlist">${ic('list', 18)}</button><button data-a="dl" title="Download audio">${ic('download', 18)}</button></div>`}
    </div>`;
  }
  function row(t, i, ctx) {
    const img = CFG.showThumbnails ? `<img loading="lazy" alt="" src="${thumb(t.id)}">` : `<div class="noimg">${ic('music', 28)}</div>`;
    return `<div class="row${isNow(t) ? ' now' : ''}" data-i="${i}" data-ctx="${esc(ctx)}">
      ${img}
      <div class="meta"><b>${esc(t.title)}</b><span>${esc(t.channel)}${t.duration ? ' · ' + fmtT(t.duration) : ''}</span></div>
      <div class="acts">
        <button data-a="play" title="Play">${ic('play')}</button>
        <button data-a="next" title="Play next">${ic('next')}</button>
        <button data-a="add" title="Add to queue">${ic('add')}</button>
        <button data-a="fav" class="${isFav(t.id) ? 'on' : ''}" title="Favorite">${ic('heart')}</button>
        <button data-a="pl" title="Add to playlist">${ic('list')}</button>
        <button data-a="dl" title="Download audio">${ic('download')}</button>
        ${ctx === 'search' || ctx === 'upnext' ? '' : `<button data-a="rm" title="Remove">${ic('trash')}</button>`}
      </div></div>`;
  }
  const skeleton = (n) => Array.from({ length: n }, () => '<div class="card sk"><div class="thumb"></div><div class="cmeta"><b></b><span></span></div></div>').join('');
  function listView(ctx, empty, extra) {
    const l = getList(ctx);
    return (extra || '') + (l.length ? l.map((t, i) => row(t, i, ctx)).join('') : `<p class="empty">${empty}</p>`);
  }

  // ----- views -----
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && S.tab === 'home') loadFeed(); }, { rootMargin: '700px' });
  function render() {
    document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab || (S.tab.startsWith('list:') && b.dataset.tab === 'lists') || (S.tab === 'search' && b.dataset.tab === 'home')));
    const v = $('#view');
    io.disconnect();
    if (S.tab === 'home') {
      const c = curCat(); const f = feedOf(c);
      let h = `<div class="chips">${cats().map((x) => `<button class="chip${x.name === c.name ? ' on' : ''}" data-a="cat" data-name="${esc(x.name)}">${esc(x.name)}</button>`).join('')}</div>`;
      if (S.hist.length) h += `<h3 class="sec">Recently played</h3><div class="strip">${S.hist.slice(0, 12).map((t, i) => card(t, i, 'hist', true)).join('')}</div><h3 class="sec">${esc(c.name)}</h3>`;
      h += `<div class="grid">${f.items.map((t, i) => card(t, i, 'feed')).join('')}${f.loading ? skeleton(f.items.length ? 4 : 12) : ''}</div>`;
      if (f.err) h += `<p class="empty err">${esc(f.err)}<br><button class="btn" data-a="retry">Try again</button></p>`;
      h += '<div id="sentinel"></div>';
      v.innerHTML = h;
      const s = $('#sentinel'); if (s && !f.done) io.observe(s);
    } else if (S.tab === 'search') {
      let h = `<h3 class="sec">Results for “${esc(S.q)}”</h3>`;
      if (S.loading) h += `<div class="grid">${skeleton(8)}</div>`;
      else if (S.err) h += `<p class="empty err">${esc(S.err)}</p>`;
      else if (S.results.length) h += `<div class="bar"><button class="btn pri" data-a="playall">${ic('play', 16)} Play all</button><button class="btn" data-a="addall">${ic('add', 16)} Queue all</button><button class="btn" data-a="dlall">${ic('download', 16)} Download all</button></div>`;
      h += S.results.map((t, i) => row(t, i, 'search')).join('');
      if (S.results.length && !S.loading) h += `<div class="bar"><button class="btn" data-a="more">Load more</button></div>`;
      v.innerHTML = h;
    } else if (S.tab === 'queue') {
      v.innerHTML = listView('queue', 'Your queue is empty. Play something from Home.', `<div class="bar"><button class="btn" data-a="clearq">${ic('trash', 16)} Clear</button><button class="btn" data-a="saveq">${ic('list', 16)} Save as playlist</button><button class="btn" data-a="dlall" data-ctx="queue">${ic('download', 16)} Download all</button><button class="btn" data-a="shufq">${ic('shuffle', 16)} Shuffle order</button></div>`);
    } else if (S.tab === 'favs') {
      v.innerHTML = listView('favs', 'No favorites yet. Tap the heart on any track.', `<div class="bar"><button class="btn pri" data-a="playctx" data-ctx="favs">${ic('play', 16)} Play all</button><button class="btn" data-a="dlall" data-ctx="favs">${ic('download', 16)} Download all</button></div>`);
    } else if (S.tab === 'hist') {
      v.innerHTML = listView('hist', 'Nothing played yet.', `<div class="bar"><button class="btn" data-a="clearh">${ic('trash', 16)} Clear history</button></div>`);
    } else if (S.tab === 'lists') {
      const names = Object.keys(S.lists);
      v.innerHTML = names.length
        ? names.map((n) => `<div class="row pl" data-name="${esc(n)}"><div class="noimg">${ic('list', 28)}</div><div class="meta"><b>${esc(n)}</b><span>${S.lists[n].length} tracks</span></div><div class="acts"><button data-a="openlist" title="Open">${ic('list')}</button><button data-a="loadlist" title="Play">${ic('play')}</button><button data-a="dellist" title="Delete">${ic('trash')}</button></div></div>`).join('')
        : '<p class="empty">No playlists yet. Use “Save as playlist” in the Queue.</p>';
    } else if (S.tab.startsWith('list:')) {
      const n = S.tab.slice(5);
      v.innerHTML = listView(S.tab, 'This playlist is empty.', `<div class="bar"><button class="btn pri" data-a="playctx" data-ctx="${esc(S.tab)}">${ic('play', 16)} Play all</button><button class="btn" data-a="dlall" data-ctx="${esc(S.tab)}">${ic('download', 16)} Download all</button><b class="ttl">${esc(n)}</b></div>`);
    } else if (S.tab === 'settings') {
      v.innerHTML = `<div class="set">
        <label>Download format <select id="s-fmt"><option value="m4a">Original audio (fast, no conversion)</option><option value="mp3">MP3 (needs ffmpeg)</option></select></label>
        <label>MP3 bitrate <select id="s-kbps">${CFG.mp3Bitrates.map((b) => `<option value="${b}">${b} kbps</option>`).join('')}</select></label>
        <label>Autoplay similar tracks when the queue ends <input type="checkbox" id="s-auto"></label>
        <label>Theme <select id="s-theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <label>Accent color <input type="color" id="s-accent"></label>
        <div class="bar"><button class="btn" data-a="export">${ic('download', 16)} Export library</button><button class="btn" data-a="import">${ic('upload', 16)} Import library</button></div>
        <p class="hint">Shortcuts: Space play/pause · ←/→ seek 10s · ↑/↓ volume · N next · P previous · M mute · F favorite · S shuffle · R repeat · [ / ] speed · / search · Esc close player</p></div>`;
      $('#s-fmt').value = S.fmt; $('#s-kbps').value = String(S.kbps); $('#s-auto').checked = S.auto; $('#s-theme').value = S.theme; $('#s-accent').value = S.accent;
    }
    renderNP();
  }

  // ----- now playing panel -----
  function renderNP() {
    const t = cur(); const v = $('#npv');
    const on = S.npOpen && !!t;
    v.classList.toggle('on', on);
    document.body.classList.toggle('noscroll', on);
    if (!on) return;
    const up = S.queue.slice(S.idx + 1, S.idx + 31).map((x, k) => row(x, S.idx + 1 + k, 'queue')).join('');
    v.innerHTML = `<div class="npbg" style="background-image:url(${thumb(t.id, 'hqdefault')})"></div>
      <div class="npin"><button class="npx" data-a="closenp" title="Close (Esc)">${ic('close', 24)}</button>
      <div class="npmain"><img class="art" alt="" src="${thumb(t.id, 'hqdefault')}"><div><h2>${esc(t.title)}</h2><p>${esc(t.channel)}</p>
      <div class="bar"><button class="btn pri" data-a="npdl">${ic('download', 16)} Download</button><button class="btn" data-a="npfav">${ic('heart', 16)} ${isFav(t.id) ? 'Favorited' : 'Favorite'}</button></div></div></div>
      <h3 class="sec">Up next</h3>${up || '<p class="empty">Nothing queued after this. Autoplay will pick similar tracks.</p>'}</div>`;
  }

  // ----- player -----
  function updatePlayer() {
    const t = cur();
    $('#np-title').textContent = t ? t.title : 'Nothing playing';
    $('#np-ch').textContent = t ? t.channel : 'Pick a track to start';
    $('#np-img').src = t && CFG.showThumbnails ? thumb(t.id, 'default') : 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    $('#b-play').innerHTML = ic(a.paused ? 'play' : 'pause', 26);
    $('#b-fav').classList.toggle('on', !!t && isFav(t.id));
    $('#b-shuf').classList.toggle('on', S.shuffle);
    $('#b-rep').classList.toggle('on', S.repeat > 0);
    $('#b-rep').dataset.badge = S.repeat === 2 ? '1' : '';
    document.title = t ? t.title + ' · ' + CFG.appName : CFG.appName;
    if (t && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.channel, artwork: [{ src: thumb(t.id, 'hqdefault'), sizes: '480x360', type: 'image/jpeg' }] });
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
      if (!j.results.length) S.err = 'No results. Try different words.';
    } catch (e) { S.err = e.message; }
    S.loading = false; render();
  }

  // ----- click handling (shared by main view and now-playing panel) -----
  function onAct(e) {
    const b = e.target.closest('[data-a]');
    const el = e.target.closest('.row,.card');
    if (!b && !(el && !el.classList.contains('pl') && !el.classList.contains('sk'))) return;
    const act = b ? b.dataset.a : 'play';
    const ctx = (el && el.dataset.ctx) || (b && b.dataset.ctx) || S.tab;
    const i = el && el.dataset.i != null ? Number(el.dataset.i) : -1;
    const list = getList(ctx);
    const t = list[i];
    if (act === 'play') { if (!t) return; ctx === 'queue' ? playIdx(i) : playList(list, i); }
    else if (act === 'cat') { S.catName = b.dataset.name; render(); loadFeed(); }
    else if (act === 'retry') { const f = feedOf(curCat()); f.done = false; f.err = ''; loadFeed(); }
    else if (act === 'next') { S.queue.splice(S.idx + 1, 0, slim(t)); save(); toast('Plays next'); render(); }
    else if (act === 'add') { S.queue.push(slim(t)); save(); toast('Added to queue'); if (S.idx < 0) playIdx(0); else renderNP(); }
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
    else if (act === 'closenp') { S.npOpen = false; renderNP(); }
    else if (act === 'npdl') { if (cur()) download(cur()); }
    else if (act === 'npfav') toggleFav(cur());
    else if (act === 'export') {
      const blob = new Blob([JSON.stringify({ favs: S.favs, hist: S.hist, lists: S.lists, queue: S.queue }, null, 2)], { type: 'application/json' });
      const el2 = document.createElement('a'); el2.href = URL.createObjectURL(blob); el2.download = 'audiotube-library.json'; el2.click(); URL.revokeObjectURL(el2.href);
    }
    else if (act === 'import') $('#file').click();
  }
  $('#view').addEventListener('click', onAct);
  $('#npv').addEventListener('click', onAct);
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
    } catch (err) { toast('That file is not a valid library export'); }
    e.target.value = '';
  });
  document.querySelectorAll('.nav').forEach((b) => b.addEventListener('click', () => {
    S.tab = b.dataset.tab; S.npOpen = false; render(); window.scrollTo(0, 0);
    if (S.tab === 'home') loadFeed();
  }));
  $('.logo').addEventListener('click', () => { S.tab = 'home'; S.npOpen = false; render(); window.scrollTo(0, 0); });
  $('#b-menu').addEventListener('click', () => { S.mini = !S.mini; save(); applyTheme(); });
  $('#b-theme').addEventListener('click', () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); save(); });
  $('#np-open').addEventListener('click', () => { if (!cur()) return; S.npOpen = !S.npOpen; renderNP(); });

  // search box + suggestions
  const hideSug = () => { $('#sug').style.display = 'none'; };
  const showSug = (l) => {
    const b = $('#sug');
    b.innerHTML = l.map((s) => `<div class="si" data-s="${esc(s)}">${ic('search', 16)}<span>${esc(s)}</span></div>`).join('');
    b.style.display = l.length ? 'block' : 'none';
  };
  let sugT;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(sugT);
    const v = e.target.value.trim();
    if (!v || idFrom(v)) { hideSug(); return; }
    sugT = setTimeout(async () => { try { const j = await api('/api/suggest?q=' + encodeURIComponent(v)); showSug(j.suggestions); } catch (err) {} }, 180);
  });
  $('#q').addEventListener('blur', () => setTimeout(hideSug, 120));
  $('#sug').addEventListener('mousedown', (e) => {
    const s = e.target.closest('.si'); if (!s) return;
    e.preventDefault(); $('#q').value = s.dataset.s; hideSug(); doSearch(s.dataset.s, CFG.searchLimit);
  });
  $('#sform').addEventListener('submit', (e) => { e.preventDefault(); hideSug(); const q = $('#q').value.trim(); if (q) { S.npOpen = false; doSearch(q, CFG.searchLimit); } });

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
  const onState = () => { updatePlayer(); render(); };
  a.addEventListener('play', onState);
  a.addEventListener('pause', onState);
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
    if (e.target.id === 'q') { if (e.key === 'Escape') { hideSug(); e.target.blur(); } return; }
    if (e.key === 'Escape' && S.npOpen) { S.npOpen = false; renderNP(); return; }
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

  // ----- start: the home feed loads by itself -----
  applyTheme();
  if (cur()) { a.src = '/api/stream/' + cur().id; a.playbackRate = S.speed; }
  updatePlayer();
  render();
  loadFeed();
}

// ---------- Page ----------
function renderPage(cfg) {
  const i = (n, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor"><path d="${icons[n]}"/></svg>`;
  const pub = {
    appName: cfg.appName, accent: cfg.accent, defaultTheme: cfg.defaultTheme, searchLimit: cfg.searchLimit,
    showThumbnails: cfg.showThumbnails !== false, mp3Bitrates: cfg.mp3Bitrates || [128, 192, 320],
    categories: cfg.categories && cfg.categories.length ? cfg.categories : [{ name: 'Trending', q: 'trending songs' }],
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html>
<html lang="en" data-theme="${esc(cfg.defaultTheme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(cfg.appName)}</title>
<style>
:root{--accent:${esc(cfg.accent)};--bg:#0b0b0e;--panel:rgba(255,255,255,.05);--panel2:rgba(255,255,255,.10);--text:#f5f5f7;--mute:#9b9ba8;--line:rgba(255,255,255,.09);--glass:rgba(13,13,17,.78);--hdr:60px;--side:208px}
[data-theme=light]{--bg:#f6f6f9;--panel:rgba(0,0,0,.04);--panel2:rgba(0,0,0,.08);--text:#15151b;--mute:#6a6a78;--line:rgba(0,0,0,.10);--glass:rgba(255,255,255,.82)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;color:var(--text);font:15px/1.4 "Segoe UI Variable","Segoe UI",system-ui,-apple-system,Roboto,sans-serif;padding-bottom:128px;background:radial-gradient(900px 480px at 8% -8%,color-mix(in srgb,var(--accent) 18%,transparent),transparent 70%),var(--bg);background-attachment:fixed}
body.noscroll{overflow:hidden}
button,select,input{font:inherit;color:inherit}
button{background:none;border:0;cursor:pointer;border-radius:50%;width:38px;height:38px;display:inline-grid;place-items:center;transition:background .15s,color .15s,transform .1s}
button:hover{background:var(--panel2)}button:active{transform:scale(.94)}button.on{color:var(--accent)}
button:focus-visible,input:focus-visible,select:focus-visible,.card:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
header{position:sticky;top:0;z-index:20;height:var(--hdr);background:var(--glass);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);display:flex;gap:10px;align-items:center;padding:0 16px;border-bottom:1px solid var(--line)}
.logo{display:flex;gap:9px;align-items:center;font-weight:800;font-size:19px;letter-spacing:-.3px;cursor:pointer;white-space:nowrap}
.logo i{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;color:#fff;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 50%,#ffb347))}
.sw{flex:1;max-width:640px;margin:0 auto;position:relative}
#sform{display:flex}
#q{flex:1;min-width:0;padding:10px 18px;border-radius:24px 0 0 24px;border:1px solid var(--line);background:var(--panel);outline:0;transition:border-color .15s,background .15s}
#q:focus{border-color:var(--accent);background:var(--bg)}
#sform button{width:60px;border-radius:0 24px 24px 0;border:1px solid var(--line);border-left:0;background:var(--panel2)}
#sug{display:none;position:absolute;left:0;right:0;top:48px;background:var(--bg);border:1px solid var(--line);border-radius:16px;padding:8px 0;box-shadow:0 18px 50px rgba(0,0,0,.45);z-index:30}
.si{display:flex;gap:12px;align-items:center;padding:9px 18px;cursor:pointer}.si:hover{background:var(--panel2)}
.layout{display:flex;max-width:1600px;margin:auto}
nav.side{position:sticky;top:var(--hdr);align-self:flex-start;width:var(--side);flex:none;padding:12px 10px;display:flex;flex-direction:column;gap:2px;height:calc(100vh - var(--hdr) - 118px);transition:width .2s}
.nav{width:auto;height:auto;border-radius:12px;padding:10px 14px;display:flex;gap:16px;align-items:center;justify-content:flex-start;font-weight:500;white-space:nowrap}
.nav.on{background:var(--panel2);font-weight:700}
body.mini nav.side{width:72px}body.mini .nav{flex-direction:column;gap:4px;font-size:11px;padding:12px 2px;justify-content:center}
main{flex:1;min-width:0;padding:0 20px 20px}
.chips{display:flex;gap:10px;overflow:auto;padding:12px 0;position:sticky;top:var(--hdr);z-index:10;background:linear-gradient(var(--bg) 70%,transparent);scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{width:auto;height:auto;border-radius:10px;padding:7px 16px;background:var(--panel2);white-space:nowrap;font-weight:500}
.chip.on{background:var(--text);color:var(--bg)}
.sec{margin:20px 0 10px;font-size:18px;letter-spacing:-.2px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:24px 16px}
.strip{display:flex;gap:14px;overflow:auto;padding-bottom:6px;scrollbar-width:thin}
.card{cursor:pointer;border-radius:14px;min-width:0}
.thumb{position:relative;aspect-ratio:16/9;border-radius:14px;overflow:hidden;background:var(--panel2)}
.thumb img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .35s}
.card:hover .thumb img{transform:scale(1.05)}
.dur{position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.78);color:#fff;font-size:12px;font-weight:600;padding:2px 6px;border-radius:6px}
.pbtn{position:absolute;inset:0;margin:auto;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 50%,#ffb347));opacity:0;transform:scale(.8);transition:.2s;box-shadow:0 8px 24px rgba(0,0,0,.4)}
.card:hover .pbtn{opacity:1;transform:scale(1)}
.card.now .thumb{outline:2px solid var(--accent);outline-offset:-2px}
.eq{position:absolute;left:8px;bottom:8px;display:flex;gap:3px;align-items:flex-end;height:18px;background:rgba(0,0,0,.7);padding:4px 6px;border-radius:6px}
.eq i{width:3px;background:var(--accent);border-radius:2px;animation:eq 1s infinite ease-in-out;height:100%}
.eq i:nth-child(2){animation-delay:.2s}.eq i:nth-child(3){animation-delay:.4s}
@keyframes eq{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}
.cmeta{padding:10px 2px 0}
.cmeta b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600;line-height:1.3}
.cmeta span{color:var(--mute);font-size:13px}
.cacts{display:flex;gap:0;opacity:0;transition:opacity .15s;margin-top:2px}
.card:hover .cacts,.card:focus-within .cacts{opacity:1}.cacts button{width:32px;height:32px}
@media(hover:none){.cacts{opacity:1}.pbtn{display:none}}
.card.mini{width:176px;flex:none}.card.mini .pbtn{width:40px;height:40px}
.sk .thumb,.sk b,.sk span{background:linear-gradient(90deg,var(--panel) 25%,var(--panel2) 50%,var(--panel) 75%);background-size:200% 100%;animation:sh 1.3s infinite}
.sk b{display:block;height:14px;border-radius:6px;margin-bottom:8px}.sk span{display:block;height:11px;width:60%;border-radius:6px}
@keyframes sh{to{background-position:-200% 0}}
.row{display:flex;gap:14px;align-items:center;padding:8px;border-radius:14px;cursor:pointer}
.row:hover{background:var(--panel)}.row.now{background:var(--panel2)}
.row img,.noimg{width:136px;height:76px;border-radius:10px;object-fit:cover;background:var(--panel2);flex:none;display:grid;place-items:center;color:var(--mute)}
.noimg{width:100%;height:100%}.row .noimg{width:136px;height:76px}
.meta{flex:1;min-width:0}.meta b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.meta span{color:var(--mute);font-size:13px}
.acts{display:flex;flex-wrap:wrap;justify-content:flex-end;max-width:280px}.acts button{width:34px;height:34px}
.bar{display:flex;gap:8px;flex-wrap:wrap;padding:10px 0;align-items:center}.ttl{margin-left:8px}
.btn{width:auto;height:auto;border-radius:20px;padding:8px 16px;background:var(--panel2);display:inline-flex;gap:7px;align-items:center;font-weight:500}
.btn.pri{background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 50%,#ffb347));color:#fff}
.empty{text-align:center;color:var(--mute);padding:50px 0}.err{color:#ff7a7a}
.set{display:grid;gap:14px;max-width:560px;padding-top:14px}.set label{display:flex;justify-content:space-between;align-items:center;gap:12px}
select,input[type=color]{background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:7px}.hint{color:var(--mute);font-size:13px}
footer{position:fixed;left:0;right:0;bottom:0;background:var(--glass);backdrop-filter:blur(22px) saturate(1.4);-webkit-backdrop-filter:blur(22px) saturate(1.4);border-top:1px solid var(--line);padding:8px 16px 10px;z-index:50}
.np{display:flex;gap:12px;align-items:center;max-width:1400px;margin:auto}
.left{display:flex;gap:12px;align-items:center;min-width:0;cursor:pointer;flex:1}
#np-img{width:52px;height:52px;border-radius:10px;background:var(--panel2);object-fit:cover;flex:none}
.left .meta{max-width:320px}.ctrl{display:flex;align-items:center;gap:2px;flex-wrap:wrap;justify-content:flex-end}
#b-play{background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 50%,#ffb347));color:#fff;width:46px;height:46px}
#b-rep{position:relative}#b-rep[data-badge="1"]::after{content:"1";position:absolute;font-size:9px;font-weight:700}
.prog{display:flex;gap:10px;align-items:center;max-width:1400px;margin:6px auto 0;font-size:12px;color:var(--mute)}
input[type=range]{accent-color:var(--accent);flex:1;min-width:0}#vol{max-width:90px;flex:none}
#speed,#sleep{padding:4px;font-size:12px}
#npv{display:none;position:fixed;inset:var(--hdr) 0 0 0;z-index:40;overflow:auto;background:var(--bg);padding-bottom:140px}
#npv.on{display:block}
.npbg{position:absolute;inset:0;background-size:cover;background-position:center;filter:blur(70px) saturate(1.6);opacity:.35;pointer-events:none}
.npin{position:relative;max-width:860px;margin:auto;padding:24px 20px}
.npx{position:absolute;right:12px;top:12px}
.npmain{display:flex;gap:28px;align-items:center;flex-wrap:wrap;padding:20px 0}
.art{width:min(340px,100%);aspect-ratio:1;object-fit:cover;border-radius:20px;box-shadow:0 24px 70px rgba(0,0,0,.5)}
.npmain h2{margin:0 0 6px;font-size:26px;line-height:1.2;letter-spacing:-.4px}.npmain p{margin:0;color:var(--mute)}.npmain>div{flex:1;min-width:220px}
#toast{position:fixed;left:50%;bottom:140px;transform:translate(-50%,20px);background:var(--text);color:var(--bg);padding:9px 18px;border-radius:22px;opacity:0;pointer-events:none;transition:.25s;z-index:99;font-weight:500}
#toast.on{opacity:1;transform:translate(-50%,0)}
@media(max-width:900px){.layout{display:block}nav.side{position:sticky;top:var(--hdr);z-index:15;width:auto;height:auto;flex-direction:row;overflow:auto;padding:8px 12px;background:var(--glass);backdrop-filter:blur(14px);scrollbar-width:none}
.nav,body.mini .nav{flex-direction:row;font-size:14px;padding:8px 14px;gap:8px}body.mini nav.side{width:auto}.chips{top:calc(var(--hdr) + 52px)}#b-menu{display:none}}
@media(max-width:700px){main{padding:0 12px 20px}.grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:18px 10px}.row img,.row .noimg{width:96px;height:54px}.acts{max-width:136px}.left .meta{max-width:130px}#vol,.prog svg{display:none}.logo span{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style>
</head>
<body>
<header>
  <button id="b-menu" title="Collapse menu">${i('menu', 22)}</button>
  <div class="logo"><i>${i('headphones', 20)}</i><span>${esc(cfg.appName)}</span></div>
  <div class="sw"><form id="sform"><input id="q" placeholder="Search songs, podcasts or paste a link   ( / )" autocomplete="off"><button title="Search">${i('search')}</button></form><div id="sug"></div></div>
  <button id="b-theme" title="Switch theme">${i('moon')}</button>
</header>
<div class="layout">
  <nav class="side">
    <button class="nav on" data-tab="home">${i('home', 22)} Home</button>
    <button class="nav" data-tab="queue">${i('list', 22)} Queue</button>
    <button class="nav" data-tab="favs">${i('heart', 22)} Favorites</button>
    <button class="nav" data-tab="lists">${i('music', 22)} Playlists</button>
    <button class="nav" data-tab="hist">${i('history', 22)} History</button>
    <button class="nav" data-tab="settings">${i('gear', 22)} Settings</button>
  </nav>
  <main id="view"></main>
</div>
<div id="npv"></div>
<footer>
  <div class="np">
    <div class="left" id="np-open" title="Open player"><img id="np-img" alt=""><div class="meta"><b id="np-title">Nothing playing</b><span id="np-ch"></span></div></div>
    <div class="ctrl">
      <button id="b-shuf" title="Shuffle (S)">${i('shuffle')}</button>
      <button id="b-prev" title="Previous (P)">${i('prev', 24)}</button>
      <button id="b-play" title="Play/Pause (Space)">${i('play', 26)}</button>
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
