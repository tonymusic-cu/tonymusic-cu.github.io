(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6L18 18V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.7l6.8-4M8.6 13.3l6.8 4"/></svg>'
  };

  function el(tag, attrs) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = v; // solo iconos propios
        else if (k === 'style') e.style.cssText = v;
        else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
        else if (v !== false && v != null) e.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c != null) e.appendChild(c.nodeType ? c : document.createTextNode(c));
    }
    return e;
  }

  var data = null, genres = {}, state = { genre: 'all', q: '', artist: null };
  var queue = [], idx = -1, seeking = false;
  var audio = $('#audio');

  function grad(gid) {
    var g = genres[gid];
    var c = g ? g.colors : ['#ff2d87', '#ff8a00'];
    return { c1: c[0], c2: c[1], css: 'linear-gradient(135deg,' + c[0] + ',' + c[1] + ')' };
  }
  function fmt(t) {
    if (!isFinite(t)) return '0:00';
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function norm(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function filename(song) {
    return (song.artist + ' - ' + song.title + '.mp3').replace(/[\\/:*?"<>|]/g, '');
  }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function visible() {
    var q = norm(state.q.trim());
    return data.songs.filter(function (s) {
      if (state.genre !== 'all' && s.genre !== state.genre) return false;
      if (state.artist && s.artist !== state.artist) return false;
      if (q && norm(s.title + ' ' + s.artist).indexOf(q) === -1) return false;
      return true;
    }).sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
  }

  function coverEl(song, cls) {
    var g = grad(song.genre);
    var c = el('div', { class: 'cover ' + (cls || ''), style: 'background:' + g.css },
      el('span', { text: (song.title || '?').charAt(0).toUpperCase() }));
    if (song.cover) {
      var img = el('img', { src: song.cover, alt: '', loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', function () { img.remove(); });
      c.appendChild(img);
    }
    return c;
  }

  /* ---------- render ---------- */
  function renderHero() {
    var h = $('#hero');
    h.textContent = '';
    var s = data.songs.slice().sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); })[0];
    if (!s) { h.style.background = grad().css; h.appendChild(el('h1', { text: data.site.name })); return; }
    var g = grad(s.genre);
    h.style.background = g.css;
    h.appendChild(el('div', { class: 'tagline', text: data.site.tagline }));
    h.appendChild(el('span', { class: 'tag', text: 'Lo último' }));
    h.appendChild(el('h1', { text: s.title }));
    h.appendChild(el('div', { class: 'by', text: s.artist }));
    h.appendChild(el('div', { class: 'row' },
      el('button', { class: 'btn', html: ICONS.play + ' Escuchar', onclick: function () { playSong(s, visibleOrAll(s)); } }),
      el('a', { class: 'btn ghost', href: s.file, download: filename(s), html: ICONS.down + ' Descargar' })
    ));
  }
  function visibleOrAll(s) {
    var list = visible();
    return list.indexOf(s) > -1 ? list : data.songs.slice();
  }

  function renderGenres() {
    var nav = $('#genres');
    nav.textContent = '';
    var all = [{ id: 'all', name: 'Todos' }].concat(data.genres);
    all.forEach(function (g) {
      var b = el('button', {
        class: 'chip' + (state.genre === g.id ? ' on' : ''), text: g.name,
        style: g.colors ? '--c1:' + g.colors[0] + ';--c2:' + g.colors[1] : '',
        onclick: function () { state.genre = g.id; update(); }
      });
      nav.appendChild(b);
    });
  }

  function renderSongs() {
    var list = visible();
    var box = $('#songs');
    box.textContent = '';
    list.forEach(function (s) {
      var g = grad(s.genre);
      var gname = genres[s.genre] ? genres[s.genre].name : s.genre;
      var card = el('article', { class: 'card', 'data-id': s.id, style: '--c1:' + g.c1 + ';--c2:' + g.c2 });
      var cover = coverEl(s);
      cover.appendChild(el('button', {
        class: 'pl', 'aria-label': 'Reproducir ' + s.title, html: ICONS.play,
        onclick: function () { toggleSong(s, list); }
      }));
      card.appendChild(cover);
      card.appendChild(el('span', { class: 't', text: s.title }));
      card.appendChild(el('span', { class: 'a', text: s.artist }));
      card.appendChild(el('div', { class: 'meta' },
        el('span', { class: 'badge', text: gname }),
        el('div', { class: 'acts' },
          el('a', { class: 'icon-btn', href: s.file, download: filename(s), 'aria-label': 'Descargar ' + s.title, html: ICONS.down }),
          el('button', { class: 'icon-btn', 'aria-label': 'Compartir ' + s.title, html: ICONS.share, onclick: function () { share(s); } })
        )
      ));
      box.appendChild(card);
    });
    $('#empty').hidden = list.length > 0;
    var filtered = state.genre !== 'all' || state.artist || state.q;
    $('#clear').hidden = !filtered;
    var title = 'Canciones';
    if (state.artist) title = state.artist;
    else if (state.genre !== 'all') title = genres[state.genre].name;
    $('#songsTitle').textContent = title;
    markPlaying();
  }

  function renderArtists() {
    var box = $('#artists');
    box.textContent = '';
    var map = {};
    data.songs.forEach(function (s) {
      var a = map[s.artist] || (map[s.artist] = { name: s.artist, n: 0, genre: s.genre });
      a.n++;
    });
    Object.keys(map).sort().forEach(function (k) {
      var a = map[k], g = grad(a.genre);
      box.appendChild(el('button', {
        class: 'artist' + (state.artist === a.name ? ' on' : ''),
        onclick: function () {
          state.artist = state.artist === a.name ? null : a.name;
          update();
          if (state.artist) $('#songsTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
        el('div', { class: 'av', style: 'background:' + g.css, text: a.name.charAt(0).toUpperCase() }),
        el('span', { text: a.name }),
        el('small', { text: a.n + (a.n === 1 ? ' canción' : ' canciones') })
      ));
    });
  }

  function update() { renderGenres(); renderSongs(); renderArtists(); }

  /* ---------- reproductor ---------- */
  function current() { return queue[idx]; }

  function playSong(song, list) {
    queue = list && list.length ? list : [song];
    idx = queue.indexOf(song);
    if (idx < 0) { queue = [song]; idx = 0; }
    load(song);
    audio.play().catch(function () { toast('No se pudo reproducir'); });
  }
  function toggleSong(song, list) {
    if (current() === song) { audio.paused ? audio.play() : audio.pause(); }
    else playSong(song, list);
  }
  function load(song) {
    audio.src = song.file;
    $('#player').hidden = false;
    $('#pTitle').textContent = song.title;
    $('#pArtist').textContent = song.artist;
    var pc = $('#pCover');
    var nc = coverEl(song, 'mini');
    pc.className = nc.className; pc.style.cssText = nc.style.cssText; pc.textContent = '';
    while (nc.firstChild) pc.appendChild(nc.firstChild);
    var dl = $('#pDl'); dl.href = song.file; dl.setAttribute('download', filename(song));
    $('#seek').value = 0; $('#tCur').textContent = '0:00'; $('#tDur').textContent = '0:00';
    if ('mediaSession' in navigator && window.MediaMetadata) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title, artist: song.artist, album: data.site.name,
        artwork: song.cover ? [{ src: song.cover }] : []
      });
    }
    history.replaceState(null, '', '#c=' + encodeURIComponent(song.id));
    markPlaying();
  }
  function step(d) {
    if (!queue.length) return;
    idx = (idx + d + queue.length) % queue.length;
    load(queue[idx]);
    audio.play().catch(function () {});
  }
  function markPlaying() {
    var cur = current();
    var cards = document.querySelectorAll('.card');
    for (var i = 0; i < cards.length; i++) {
      var on = cur && cards[i].getAttribute('data-id') === cur.id;
      cards[i].classList.toggle('playing', !!on);
      var b = cards[i].querySelector('.pl');
      if (b) b.innerHTML = on && !audio.paused ? ICONS.pause : ICONS.play;
    }
    $('#play').innerHTML = audio.paused ? ICONS.play : ICONS.pause;
    $('#play').setAttribute('aria-label', audio.paused ? 'Reproducir' : 'Pausa');
  }

  function share(song) {
    var url = location.origin + location.pathname + '#c=' + encodeURIComponent(song.id);
    var text = song.title + ' - ' + song.artist + ' en ' + data.site.name;
    if (navigator.share) {
      navigator.share({ title: text, text: text, url: url }).catch(function () {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast('Enlace copiado'); });
    } else { toast(url); }
  }

  /* ---------- eventos ---------- */
  audio.addEventListener('play', markPlaying);
  audio.addEventListener('pause', markPlaying);
  audio.addEventListener('ended', function () { step(1); });
  audio.addEventListener('loadedmetadata', function () { $('#tDur').textContent = fmt(audio.duration); });
  audio.addEventListener('timeupdate', function () {
    $('#tCur').textContent = fmt(audio.currentTime);
    if (!seeking && audio.duration) $('#seek').value = Math.round(audio.currentTime / audio.duration * 1000);
  });
  $('#seek').addEventListener('input', function () { seeking = true; $('#tCur').textContent = fmt(this.value / 1000 * audio.duration); });
  $('#seek').addEventListener('change', function () {
    if (audio.duration) audio.currentTime = this.value / 1000 * audio.duration;
    seeking = false;
  });
  $('#play').addEventListener('click', function () { if (current()) audio.paused ? audio.play() : audio.pause(); });
  $('#prev').addEventListener('click', function () { step(-1); });
  $('#next').addEventListener('click', function () { step(1); });
  $('#pShare').addEventListener('click', function () { if (current()) share(current()); });
  $('#q').addEventListener('input', function () { state.q = this.value; renderSongs(); });
  $('#clear').addEventListener('click', function () { state = { genre: 'all', q: '', artist: null }; $('#q').value = ''; update(); });
  $('#logo').addEventListener('click', function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('previoustrack', function () { step(-1); });
    navigator.mediaSession.setActionHandler('nexttrack', function () { step(1); });
  }

  /* ---------- inicio ---------- */
  $('#prev').innerHTML = ICONS.prev;
  $('#next').innerHTML = ICONS.next;
  $('#play').innerHTML = ICONS.play;
  $('#pDl').innerHTML = ICONS.down;
  $('#pShare').innerHTML = ICONS.share;
  $('#year').textContent = '© ' + new Date().getFullYear();

  fetch('musica.json').then(function (r) { return r.json(); }).then(function (d) {
    data = d;
    document.title = d.site.name + ' · Música cubana nueva';
    document.querySelector('.logo').textContent = d.site.name;
    d.genres.forEach(function (g) { genres[g.id] = g; });
    var msg = 'Hola, quiero publicar mi música en ' + d.site.name;
    $('#wa').href = 'https://wa.me/' + d.site.whatsapp + '?text=' + encodeURIComponent(msg);
    renderHero();
    update();
    var m = location.hash.match(/c=([^&]+)/);
    if (m) {
      var id = decodeURIComponent(m[1]);
      var s = d.songs.filter(function (x) { return x.id === id; })[0];
      if (s) { queue = visible(); idx = queue.indexOf(s); load(s); }
    }
  }).catch(function () {
    $('#hero').textContent = 'No se pudo cargar el catálogo.';
  });
})();
