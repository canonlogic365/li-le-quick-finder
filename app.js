(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var finder = null, data = null, pub = 'all';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function pubName(i) { return data.pubs[i][0]; }

  function chapterLabel(c) {
    var key = c[1];
    if (key === 'o') return 'Overview';
    if (key === 'g') return 'Glossary';
    if (key === 'm') return 'Chapter map';
    if (key.charAt(0) === 'a') return 'Appendix ' + key.slice(1);
    return 'Chapter ' + key.slice(1);
  }
  function chapterTitle(c) {
    var key = c[1];
    for (var i = 0; i < data.chapters.length; i++) {
      var ch = data.chapters[i];
      if (ch[0] === c[0] && ch[1] === key) return ch[3];
    }
    return '';
  }
  function paraLabel(c) {
    var p = c[2];
    if (!p || p === 'Overview' || p === 'Glossary') return '';
    if (/^(Chapter|Appendix) /.test(p)) return '';
    return 'para ' + p;
  }

  // highlight query words (raw forms and simple variants) in escaped text
  function highlight(text, query) {
    var safe = esc(text);
    var words = String(query).toLowerCase().match(/[a-z0-9][a-z0-9\-]*/g) || [];
    var stems = {};
    words.forEach(function (w) {
      if (w.length < 3) return;
      var st = LIFinder.stem(w);
      if (st.length >= 3) stems[st] = 1;
    });
    var syn = { licinstr: ['license instructor', 'license instructors'], licexam: ['license examiner', 'license examiners'], nvd: ['night vision device', 'night vision devices', 'nvd'], bn: ['battalion'], bde: ['brigade'] };
    var keys = Object.keys(stems);
    if (!keys.length) return safe;
    return safe.replace(/[A-Za-z0-9][A-Za-z0-9\-]*/g, function (w) {
      var lw = w.toLowerCase();
      var st = LIFinder.stem(lw);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (st === k || (k.length >= 4 && lw.indexOf(k) === 0)) return '<mark>' + w + '</mark>';
      }
      return w;
    });
  }

  function snippet(text, query, len) {
    if (text.length <= len) return text;
    var words = String(query).toLowerCase().match(/[a-z]{4,}/g) || [];
    var lower = text.toLowerCase(), best = -1;
    for (var i = 0; i < words.length; i++) {
      var k = lower.indexOf(LIFinder.stem(words[i]).slice(0, 5));
      if (k >= 0 && (best < 0 || k < best)) best = k;
    }
    var start = best > 60 ? best - 60 : 0;
    var out = text.slice(start, start + len);
    if (start > 0) out = '...' + out;
    if (start + len < text.length) out = out + '...';
    return out;
  }

  function basePara(p) {
    var m = p.match(/^(\d+-\d+|[A-Z]-\d+)/);
    return m ? m[1] : p;
  }

  // full paragraph: all chunks that belong to the same numbered paragraph
  function fullParagraph(idx) {
    var c = data.chunks[idx];
    var base = basePara(c[2]);
    if (!/^(\d+-\d+|[A-Z]-\d+)$/.test(base)) return [{ p: c[2], t: c[4] }];
    var out = [];
    for (var i = 0; i < data.chunks.length; i++) {
      var d = data.chunks[i];
      if (d[0] === c[0] && d[1] === c[1] && basePara(d[2]) === base && d[1] !== 'm' && d[1] !== 'o') out.push({ p: d[2], t: d[4] });
    }
    return out.length ? out : [{ p: c[2], t: c[4] }];
  }

  function renderResults(res, query) {
    var box = $('results');
    if (!res.results.length) {
      box.innerHTML = '<div class="result">No matching passages. Try fewer words, or switch the filter to All.</div>';
      return;
    }
    var html = '';
    res.results.forEach(function (r, n) {
      var c = r.chunk;
      var ct = chapterTitle(c);
      var meta = pubName(c[0]) + ' | ' + chapterLabel(c) + (ct ? ': ' + ct : '') + (paraLabel(c) ? ' | ' + paraLabel(c) : '');
      var full = fullParagraph(r.idx).map(function (x) {
        var lab = /^(\d|[A-Z]-)/.test(x.p) ? '<span class="pl">' + esc(x.p) + '</span> ' : '';
        return '<p>' + lab + highlight(x.t, query) + '</p>';
      }).join('');
      html += '<article class="result">' +
        '<div class="meta">' + (n + 1) + '. ' + esc(meta) + '</div>' +
        (c[3] ? '<div class="head">' + esc(c[3]) + '</div>' : '') +
        '<p class="snip">' + highlight(snippet(c[4], query, 320), query) + '</p>' +
        '<details><summary>Show full paragraph</summary><div class="full">' + full + '</div></details>' +
        '</article>';
    });
    box.innerHTML = html;
  }

  function renderChoices(parsed, res) {
    var box = $('choice-box');
    if (parsed.choices.length < 2 || !res.results.length) { box.hidden = true; box.innerHTML = ''; return; }
    var rc = finder.rankChoices(parsed.question, parsed.choices, res.pool);
    var yesNo = parsed.choices.every(function (c) { return /^(yes|no|true|false)\b/i.test(c.text.trim()); });
    var html = '';
    if (yesNo) {
      html = '<h2>Yes/No question</h2><p class="small">Keyword matching cannot judge yes/no choices. Read the top passage below for the rule.</p>';
    } else {
      html = '<h2>Best match: ' + esc(rc.best.key) + '. ' + esc(rc.best.text) + '<span class="tag ' + rc.confidence + '">' + rc.confidence + ' confidence</span></h2>' +
        '<ol>' + rc.ranked.map(function (x) { return '<li>' + esc(x.key) + '. ' + esc(x.text) + '</li>'; }).join('') + '</ol>' +
        '<p class="small">Ranked by keyword matching against the top passages. Check the paragraph before you pick.</p>';
    }
    box.innerHTML = html;
    box.hidden = false;
  }

  function run() {
    if (!finder) return;
    var text = $('q').value.trim();
    if (!text) { $('results').innerHTML = ''; $('choice-box').hidden = true; return; }
    var parsed = LIFinder.parseInput(text);
    var t0 = performance.now();
    var res = finder.search(parsed.question || text, { pub: pub, topN: 5 });
    renderChoices(parsed, res);
    renderResults(res, parsed.question || text);
    $('status').textContent = res.results.length ? 'Top ' + res.results.length + ' passages for: "' + (parsed.question || text) + '" (' + Math.round(performance.now() - t0) + ' ms)' : '';
  }

  function renderChapters() {
    var html = '';
    data.pubs.forEach(function (p, pi) {
      html += '<div class="chap"><h3>' + esc(p[0]) + ': ' + esc(p[1]) + ' (' + esc(p[2]) + ')</h3><ul>';
      data.chapters.forEach(function (ch) {
        if (ch[0] !== pi || ch[1] === 'g') return;
        var label = ch[1].charAt(0) === 'a' ? 'Appendix ' + ch[2] : 'Chapter ' + ch[2];
        html += '<li><a href="#" data-q="What chapter covers ' + esc(ch[3]) + '?" data-pub="' + pi + '">' + esc(label) + '</a>: ' + esc(ch[3]) + '</li>';
      });
      html += '</ul></div>';
    });
    $('chapters').innerHTML = html;
    $('chapters').addEventListener('click', function (e) {
      var a = e.target.closest('a[data-q]');
      if (!a) return;
      e.preventDefault();
      $('q').value = a.getAttribute('data-q');
      setPub(a.getAttribute('data-pub'));
      run();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function setPub(p) {
    pub = p;
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-pub') === String(p));
    });
  }

  $('go').addEventListener('click', run);
  $('clear').addEventListener('click', function () { $('q').value = ''; $('results').innerHTML = ''; $('choice-box').hidden = true; $('status').textContent = ''; $('q').focus(); });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
  var timer = null;
  $('q').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 350); });
  $('filters').addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    setPub(b.getAttribute('data-pub'));
    run();
  });

  fetch('data.json?v=1').then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (d) {
    data = d;
    var t0 = performance.now();
    finder = new LIFinder.Finder(d);
    $('status').textContent = 'Ready. ' + d.chunks.length.toLocaleString() + ' passages loaded (' + Math.round(performance.now() - t0) + ' ms).';
    renderChapters();
    if ($('q').value.trim()) run();
  }).catch(function (err) {
    $('status').textContent = 'Could not load the references (' + err.message + '). Check your connection and reload.';
  });
})();
