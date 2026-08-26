(function () {
  'use strict';

  var PLUGIN          = 'voice_catalog_buttons';
  var CACHE_KEY       = 'voice_catalog_buttons_v2';
  var SUCCESS_TTL     = 6 * 60 * 60 * 1000;
  var EMPTY_TTL       = 30 * 60 * 1000;
  var CACHE_LIMIT     = 50;
  var MAX_SOURCES     = 10;
  var MAX_DEPTH       = 2;
  var REQUEST_TIMEOUT = 9000;

  function clean(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }

  function detectQuality(value) {
    var t = clean(value).toLowerCase();
    var q = /(?:2160p?|\b4k\b)/.test(t) ? 2160
      : /1080p?/.test(t) ? 1080
      : /720p?/.test(t) ? 720
      : /480p?/.test(t) ? 480 : 0;
    return { quality: q, hdr: /\bhdr\b/.test(t) };
  }

  function normalizeVoice(value) {
    var raw = clean(value);
    var isOrig = /\b(?:original|english|eng)\b|оригінал|оригинал|англій|англий/i.test(raw);
    var isUk   = /україн|украин|\bukr?\b|\bua\b/i.test(raw);
    var label  = clean(raw
      .replace(/(?:2160p?|\b4k\b|1080p?|720p?|480p?|\bhdr\b)/ig, '')
      .replace(/^\s*[-–—|,;:/]+|[-–—|,;:/]+\s*$/g, ''));
    return {
      label: isOrig ? 'Original' : (label || 'Без позначення'),
      language: isUk ? 'uk' : (isOrig ? 'en' : 'other')
    };
  }

  function displayLabel(g) {
    var s = g.quality === 2160 ? '4K' : (g.quality ? g.quality + 'p' : '');
    if (s && g.hdr) s += ' HDR';
    return g.label + (s ? ' — ' + s : '');
  }

  function voiceKey(c) {
    return (c.language || 'other') + ':' + clean(c.voice || c.label).toLowerCase();
  }

  function groupItems(list) {
    var map = {};
    (list || []).forEach(function (item) {
      if (!item) return;
      var voice = normalizeVoice(item.voice || item.label || item.text || item.name || item.title);
      var q = detectQuality([item.quality, item.maxquality, item.text, item.label, item.name].join(' '));
      var key = voiceKey(voice);

      if (!map[key]) {
        map[key] = {
          label: voice.label,
          language: voice.language,
          quality: 0,
          hdr: false,
          candidates: []
        };
      }
      var g = map[key];
      g.candidates.push({
        voice: voice.label,
        language: voice.language,
        quality: q.quality,
        hdr: q.hdr,
        url: item.url || item.link || item.file || '',
        balanser: item.balanser || item.source || '',
        selection: item.selection || null,
        root: !!item.root,
        raw: item
      });

      if (q.quality > g.quality) {
        g.quality = q.quality;
        g.hdr = q.hdr;
      } else if (q.quality === g.quality && q.hdr) {
        g.hdr = true;
      }
    });

    var order = { uk: 0, other: 1, en: 2 };
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) {
        var ra = order[a.language] != null ? order[a.language] : 1;
        var rb = order[b.language] != null ? order[b.language] : 1;
        if (ra !== rb) return ra - rb;
        if (b.quality !== a.quality) return b.quality - a.quality;
        if (!!b.hdr !== !!a.hdr) return b.hdr ? 1 : -1;
        return a.label.localeCompare(b.label);
      });
  }

  function getStore() {
    var s = Lampa.Storage.get(CACHE_KEY, { entries: {} });
    if (!s || typeof s !== 'object' || !s.entries) s = { entries: {} };
    return s;
  }

  function cacheGet(id) {
    try {
      var store = getStore();
      var e = store.entries[id];
      if (!e) return null;
      var ttl = e.empty ? EMPTY_TTL : SUCCESS_TTL;
      if (Date.now() - e.savedAt >= ttl) {
        delete store.entries[id];
        Lampa.Storage.set(CACHE_KEY, store);
        return null;
      }
      return JSON.parse(JSON.stringify(e.value));
    } catch (e) {
