/* LI/LE Quick Finder search engine: BM25 + stopwords + light stemming + synonyms. Runs in browser and Node. */
(function (root) {
  'use strict';

  var STOP = new Set(('a an the and or but if of to in on at by for with from as is are was were be been being am do does did ' +
    'can could may might must shall should will would this that these those it its they them their there here what which who whom whose ' +
    'when where why how you your yours we our us i me my he she his her not no than then so such into about over under ' +
    'also any all each every some other more most very just only own same too s t don doesn isn aren wasn has have had having ' +
    'please following below above question questions choose select correct option options true false').split(' '));

  var PHRASES = [
    ['licinstr', ['license instructor', 'licensed instructor', 'license instructors', 'licensed instructors', 'licence instructor', 'li', 'lis']],
    ['licexam', ['license examiner', 'licensed examiner', 'license examiners', 'licensed examiners', 'licence examiner', 'le', 'les']],
    ['nvd', ['night vision device', 'night vision devices', 'night-vision device', 'night-vision devices', 'night vision goggle', 'night vision goggles', 'nvg', 'nvgs', 'nvds', 'nvd']],
    ['da348', ['da form 348', 'da 348', 'daform 348', 'da-348']],
    ['of346', ['of 346', 'of form 346', 'optional form 346', 'of346']],
    ['da5984', ['da form 5984-e', 'da form 5984e', 'da 5984', 'da form 5984', '5984-e', '5984e']],
    ['battalion', ['bn', 'battalions']],
    ['brigade', ['bde', 'brigades']],
    ['division', ['div']],
    ['company', ['companies']],
    ['pmcs', ['preventive maintenance checks and services', 'preventative maintenance checks and services', 'pmcs']],
    ['commander', ['cdr', 'commanders', 'commanding officer']],
    ['commercial driver license', ['cdl', 'cdls', 'commercial drivers license', "commercial driver's license"]],
    ['hazmat', ['hazardous material', 'hazardous materials', 'haz mat']],
    ['non tactical vehicle', ['ntv', 'ntvs', 'non-tactical vehicle', 'non-tactical vehicles', 'nontactical vehicle', 'nontactical vehicles']],
    ['all terrain vehicle', ['atv', 'atvs', 'all-terrain vehicle', 'all-terrain vehicles']],
    ['vehicle commander', ['vcs']],
    ['noncommissioned officer', ['nco', 'ncos', 'non-commissioned officer', 'noncommissioned officers', 'non commissioned officer']],
    ['regulation', ['reg', 'regs', 'regulations']],
    ['ground guide', ['ground guides']],
    ['appointment', ['appointments', 'appointed', 'appoint', 'appointing']],
    ['accident', ['accidents', 'mishap', 'mishaps']],
    ['suspension', ['suspend', 'suspended', 'suspending']],
    ['revocation', ['revoke', 'revoked', 'revoking']],
    ['renewal', ['renew', 'renewed', 'renewing', 'renewals']]
  ];

  var PHRASE_MAP = {};
  PHRASES.forEach(function (g) { g[1].forEach(function (p) { PHRASE_MAP[p] = g[0]; }); });
  var PHRASE_KEYS = Object.keys(PHRASE_MAP).sort(function (a, b) { return b.length - a.length; });
  function esc(k) { return k.replace(/[.*+?^$()|[\]\\\/{}]/g, '\\$&').replace(/ /g, '\\s+'); }
  var PHRASE_RE = new RegExp('(^|[^a-z0-9])(' + PHRASE_KEYS.map(esc).join('|') + ')(?=$|[^a-z0-9])', 'g');

  function normalize(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-')
      .replace(/[\u2022\u25aa\u25cf]/g, ' ');
  }

  function applyPhrases(s) {
    var out = s, prev;
    for (var i = 0; i < 2; i++) {
      prev = out;
      out = out.replace(PHRASE_RE, function (m, pre, ph) { return pre + ' ' + PHRASE_MAP[ph.replace(/\s+/g, ' ')] + ' '; });
      if (out === prev) break;
    }
    return out;
  }

  function stem(w) {
    if (w.length <= 3 || /\d/.test(w)) return w;
    if (w.length > 5 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 6 && /ing$/.test(w)) w = w.slice(0, -3);
    else if (w.length > 5 && /ed$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
    if (w.length > 5 && /ion$/.test(w)) w = w.slice(0, -3);
    if (w.length > 4 && /e$/.test(w)) w = w.slice(0, -1);
    return w;
  }

  function tokens(s, keepStops) {
    s = applyPhrases(normalize(s));
    var raw = s.split(/[^a-z0-9\-]+/);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var w = raw[i].replace(/^-+|-+$/g, '');
      if (!w) continue;
      if (!keepStops && STOP.has(w)) continue;
      if (/^[a-z]+-[a-z]+$/.test(w)) {
        out.push(stem(w.replace('-', '')));
        w.split('-').forEach(function (p) { if (p.length > 2 && (keepStops || !STOP.has(p))) out.push(stem(p)); });
        continue;
      }
      out.push(stem(w));
    }
    return out;
  }

  function Finder(data) {
    this.data = data;
    this.docs = data.chunks;
    this.N = this.docs.length;
    this.tf = [];
    this.len = [];
    this.df = {};
    var total = 0;
    for (var i = 0; i < this.N; i++) {
      var c = this.docs[i];
      var tk = tokens((c[3] ? c[3] + '. ' : '') + c[4] + ' ' + this.parentText(i));
      var map = {};
      for (var j = 0; j < tk.length; j++) map[tk[j]] = (map[tk[j]] || 0) + 1;
      this.tf.push(map);
      this.len.push(tk.length);
      total += tk.length;
      for (var k in map) this.df[k] = (this.df[k] || 0) + 1;
    }
    this.avg = total / this.N;
    this.htf = [];
    for (var h = 0; h < this.N; h++) {
      var hm = {};
      tokens(this.docs[h][3] || '').forEach(function (t) { hm[t] = 1; });
      this.htf.push(hm);
    }
  }

  Finder.prototype.parentText = function (i) {
    var c = this.docs[i];
    var m = c[2].match(/^(.+?)(\([a-z0-9]+\)|[a-z])$/);
    if (!m) return '';
    var par = m[1];
    if (!(/[a-z]$/.test(par) || /\)$/.test(par))) return '';
    for (var j = i - 1; j >= 0 && j > i - 40; j--) {
      var d = this.docs[j];
      if (d[0] !== c[0]) break;
      if (d[2] === par) {
        var lead = d[4].split(/(?<=[.:])\s/)[0];
        return lead.slice(0, 90);
      }
    }
    return '';
  };

  Finder.prototype.idf = function (t) {
    var df = this.df[t] || 0;
    return Math.log(1 + (this.N - df + 0.5) / (df + 0.5));
  };

  Finder.prototype.search = function (query, opts) {
    opts = opts || {};
    var pub = (opts.pub === undefined || opts.pub === null || opts.pub === '' || opts.pub === 'all') ? null : Number(opts.pub);
    var topN = opts.topN || 5;
    var q = tokens(query);
    var qset = [], seen = {};
    q.forEach(function (t) { if (!seen[t]) { seen[t] = 1; qset.push(t); } });
    var expand = { requir: ['must'], must: ['requir'] };
    var weights = {};
    qset.forEach(function (t) { weights[t] = 1; });
    qset.slice().forEach(function (t) {
      (expand[t] || []).forEach(function (e) { if (!(e in weights)) { weights[e] = 0.6; qset.push(e); } });
    });
    var k1 = 1.4, b = 0.65;
    var ql = normalize(query);
    var wantsChapter = /\b(chapter|chapters|appendix)\b/.test(ql);
    var wantsReg = /\b(regulation|regulations|reg|regs|publication|publications|manual|circular)\b/.test(ql) && /\b(cover|covers|which|what)\b/.test(ql);
    var scores = [];
    for (var i = 0; i < this.N; i++) {
      var c = this.docs[i];
      if (pub !== null && c[0] !== pub) continue;
      var kind = c[1];
      if (kind === 'm' && !wantsChapter) continue;
      if (kind === 'o' && !(wantsReg || wantsChapter)) continue;
      var tf = this.tf[i], s = 0, matched = 0;
      for (var j = 0; j < qset.length; j++) {
        var t = qset[j], f = tf[t];
        if (!f) continue;
        matched++;
        s += weights[t] * this.idf(t) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * this.len[i] / this.avg));
      }
      var hb = 0;
      for (var hj = 0; hj < qset.length; hj++) if (this.htf[i][qset[hj]]) hb += this.idf(qset[hj]);
      s += 0.0 * hb;
      if (s <= 0) continue;
      var cov = matched / qset.length;
      s *= (0.5 + 0.5 * cov) * (cov > 0.34 ? 1 : 0.6);
      if (kind === 'm' && wantsChapter) s *= 2.2;
      if (kind === 'o' && wantsReg) s *= 2.0;
      scores.push([s, i, matched]);
    }
    scores.sort(function (a, b2) { return b2[0] - a[0]; });
    var self = this;
    var out = scores.slice(0, Math.max(topN, 10)).map(function (x) {
      return { score: x[0], idx: x[1], matched: x[2], chunk: self.docs[x[1]] };
    });
    return { queryTokens: qset, results: out.slice(0, topN), pool: out };
  };

  var CHOICE_RE = /^\(?([A-Da-d]|[1-4])[\.\):](?:\s+|$)(.*)$/;

  function parseInput(text) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    // inline lettered choices on one line: "A. x B. y C. z" or "A) x B) y"
    var expanded = [];
    lines.forEach(function (l) {
      var marks = l.match(/(^|\s)\(?[A-Da-d][\.\)]\s+/g) || [];
      if (marks.length >= 2) {
        l.split(/\s+(?=\(?[A-Da-d][\.\)]\s+\S)/).forEach(function (p) { expanded.push(p.trim()); });
      } else expanded.push(l);
    });
    lines = expanded.filter(Boolean);
    var choices = [], qLines = [];
    lines.forEach(function (l) {
      var m = l.match(CHOICE_RE);
      if (m && qLines.length > 0 && m[2].trim()) choices.push({ key: m[1].toUpperCase(), text: m[2].trim() });
      else qLines.push(l);
    });
    var question = qLines.join(' ');
    if (choices.length < 2) {
      choices = [];
      question = qLines.join(' ');
      // unlabeled choices on their own lines after the question line
      if (qLines.length >= 3 && /\?/.test(qLines[0]) && qLines.slice(1).every(function (l) { return l.length <= 90; })) {
        question = qLines[0];
        qLines.slice(1).forEach(function (l, i) { choices.push({ key: String.fromCharCode(65 + i), text: l.replace(/[\.\?]$/, '') }); });
      } else {
        var qi = question.lastIndexOf('?');
        if (qi >= 0 && qi < question.length - 1) {
          var tail = question.slice(qi + 1).trim();
          var parts = tail.split(/\s*[,;]\s*|\s+or\s+/).map(function (p) { return p.replace(/[\.\?]$/, '').trim(); }).filter(Boolean);
          if (parts.length >= 2 && parts.length <= 6) {
            question = question.slice(0, qi + 1);
            parts.forEach(function (p, i) { choices.push({ key: String.fromCharCode(65 + i), text: p }); });
          }
        }
      }
    }
    return { question: question.trim(), choices: choices };
  }

  function words(s) {
    return normalize(s).replace(/[^a-z0-9\-]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  }
  // count whole-phrase occurrences of choice in text, not counting ones that are part of a longer choice
  function phraseHits(textWords, choiceWords, longerChoices) {
    var n = 0;
    if (!choiceWords.length) return 0;
    for (var i = 0; i + choiceWords.length <= textWords.length; i++) {
      var ok = true;
      for (var j = 0; j < choiceWords.length; j++) if (textWords[i + j] !== choiceWords[j]) { ok = false; break; }
      if (!ok) continue;
      var shadowed = false;
      longerChoices.forEach(function (lc) {
        if (lc.length <= choiceWords.length) return;
        for (var st = Math.max(0, i - (lc.length - 1)); st <= i; st++) {
          if (st + lc.length > textWords.length) continue;
          var m = true;
          for (var k = 0; k < lc.length; k++) if (textWords[st + k] !== lc[k]) { m = false; break; }
          if (m && st <= i && st + lc.length >= i + choiceWords.length) shadowed = true;
        }
      });
      if (!shadowed) n++;
    }
    return n;
  }

  Finder.prototype.rankChoices = function (question, choices, results) {
    var self = this;
    var top = results.slice(0, 5);
    var qWords = words(question);
    var qTok = {};
    tokens(question).forEach(function (t) { qTok[t] = 1; });
    var choiceWords = choices.map(function (c) { return words(c.text); });
    var scored = choices.map(function (ch, ci) {
      var cw = choiceWords[ci];
      var longer = choiceWords.filter(function (o, oi) { return oi !== ci; });
      var ct = tokens(ch.text);
      var ctDistinct = ct.filter(function (t) { return !qTok[t]; });
      var best = 0, bestIdx = -1, total = 0;
      top.forEach(function (r, ri) {
        var c = r.chunk;
        // include parent lead-in and heading for subparagraphs
        var ptxt = normalize((c[3] ? c[3] + '. ' : '') + self.parentText(r.idx) + '. ' + c[4]);
        var sents = ptxt.split(/(?<=[.;:!?])\s+|\s+\u2022\s+/);
        var pset = {};
        tokens(ptxt).forEach(function (t) { pset[t] = 1; });
        var s = 0, hit = 0;
        ctDistinct.forEach(function (t) { if (pset[t]) { hit++; s += self.idf(t); } });
        var cover = ctDistinct.length ? hit / ctDistinct.length : 0;
        s = s * (0.3 + 0.7 * cover);
        var phraseScore = 0;
        sents.forEach(function (sent) {
          var h = phraseHits(words(sent), cw, longer);
          if (!h) return;
          var st = {};
          tokens(sent).forEach(function (t) { st[t] = 1; });
          var qm = 0, qn = 0;
          Object.keys(qTok).forEach(function (t) { qn++; if (st[t]) qm++; });
          var overlap = qn ? qm / qn : 0;
          phraseScore = Math.max(phraseScore, h * (2 + 12 * overlap));
        });
        s += phraseScore;
        s *= (1 - ri * 0.08);
        total += s;
        if (s > best) { best = s; bestIdx = ri; }
      });
      return { key: ch.key, text: ch.text, score: best * 0.7 + total * 0.3, passage: bestIdx };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    var top1 = scored[0], top2 = scored[1];
    var conf = 'low';
    if (top1 && top1.score > 0) {
      var ratio = top2 && top2.score > 0 ? top1.score / top2.score : 99;
      if (ratio >= 1.5 && top1.score >= 5) conf = 'high';
      else if (ratio >= 1.15) conf = 'medium';
    }
    return { ranked: scored, best: top1, confidence: conf };
  };

  var api = { Finder: Finder, tokens: tokens, stem: stem, parseInput: parseInput };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LIFinder = api;
})(typeof window !== 'undefined' ? window : globalThis);
