// Finds events (practices, games, meetings...) with their dates and times in the text of an
// email, such as a team update from Blast or a school newsletter.
//
// extractEvents(text, now) -> [{ title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', end, where,
//                                guessed, cancelled }]
// Words like "tomorrow" or "Monday" are read relative to the email's own Date/Sent line
// when the pasted text has one, otherwise relative to now.
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

  const KEYWORD = /\b(practices?|games?|matche?s?|meets?|scrimmages?|tournaments?|tourney|rehearsals?|meetings?|lifts?|lifting|weights|conditioning|tryouts?|film|bus(?:es)?|departs?|departure|leave|dismissal|banquet|fundraiser|picture day|photos?|concert|performance|competition|recital|workouts?|walk-?through|shoot-?around|mass|retreat|party|dinner|pick-?up|drop-?off|senior night|game day|team meal|study hall|tutoring|exam|test|quiz|deadline|due|registration|physicals?|camp|clinic|jamboree|invitational|playoffs?|championship|ceremony|assembly|orientation|open house|parent night|conferences?|appointments?|interviews?|field trip|trip|pep rally|rally|dance|prom|homecoming|festival|show|signing|carpool|ride|warm-?ups?)\b/i;
  const EVENING = /\b(game|match|meet|night|concert|banquet|dinner|performance|tonight|evening|recital|ceremony|jamboree|championship|playoff)/i;
  const MORNING = /\b(morning|lift|lifting|weights|conditioning|before school|breakfast|a\.?m\b)/i;
  const CANCEL = /\b(cancel+ed|cancel+ing|postponed|no (practice|school|game|lift|meeting)|called off|rescheduled)\b/i;
  const WD = '(next\\s+|this\\s+)?(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\\b\\.?';
  const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';

  // Date and time patterns, matched against one line or sentence at a time.
  const RX = {
    rel: /\b(today|tonight|this (?:morning|afternoon|evening)|tomorrow|tmrw)\b/i,
    num: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
    monthDay: new RegExp('\\b' + MON + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?', 'i'),
    dayMonth: new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MON + '\\b', 'i'),
    weekday: new RegExp('\\b' + WD, 'i'),
    range: /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d/])/i,
    time: /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\b(\d{1,2}):(\d{2})\b(?!\s*\/)|\b(noon|midnight)\b/i
  };

  function findDate(s, ref) {
    let m;
    if ((m = s.match(RX.rel))) {
      const w = m[1].toLowerCase();
      return { date: w.startsWith('tom') || w === 'tmrw' ? addDays(ref, 1) : new Date(ref), text: m[0] };
    }
    const fix = (mon, day, year) => {
      if (mon < 0 || mon > 11 || day < 1 || day > 31) return null;
      const d = new Date(ref); d.setHours(12, 0, 0, 0);
      d.setFullYear(year ? (year < 100 ? 2000 + year : year) : ref.getFullYear(), mon, day);
      if (!year && d < addDays(ref, -45)) d.setFullYear(d.getFullYear() + 1);   // "1/5" written in December
      return d;
    };
    if ((m = s.match(RX.num))) { const d = fix(+m[1] - 1, +m[2], m[3] ? +m[3] : 0); if (d) return { date: d, text: m[0] }; }
    if ((m = s.match(RX.monthDay))) { const d = fix(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], m[3] ? +m[3] : 0); if (d) return { date: d, text: m[0] }; }
    if ((m = s.match(RX.dayMonth))) { const d = fix(MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1], 0); if (d) return { date: d, text: m[0] }; }
    if ((m = s.match(RX.weekday))) {
      let add = (DAYS.indexOf(m[2].toLowerCase()) - ref.getDay() + 7) % 7;
      if (m[1] && /next/i.test(m[1]) && add === 0) add = 7;
      return { date: addDays(ref, add), text: m[0] };
    }
    return null;
  }

  function to24(h, min, ap, context) {
    h = +h; min = +(min || 0);
    if (h > 23 || min > 59) return null;
    let guessed = false;
    if (ap) { const pm = /p/i.test(ap); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    else if (h >= 1 && h <= 11) {
      guessed = true;
      if (h <= 5) h += 12;                                   // "practice 3:30" means the afternoon
      else if (EVENING.test(context) && !MORNING.test(context)) h += 12;
    }
    return { hhmm: `${pad(h)}:${pad(min)}`, guessed };
  }

  function findTime(s) {
    let m = s.match(RX.range);
    if (m && (m[2] || m[3] || m[5] || m[6])) {
      const endAp = m[6], startAp = m[3] || (endAp && +m[1] <= +m[4] && +m[4] !== 12 ? endAp : '');
      const a = to24(m[1], m[2], startAp, s), b = to24(m[4], m[5], endAp || startAp, s);
      if (a && b) {
        if (!endAp && !startAp && b.hhmm < a.hhmm) b.hhmm = pad(+b.hhmm.slice(0, 2) + 12 > 23 ? +b.hhmm.slice(0, 2) : +b.hhmm.slice(0, 2) + 12) + b.hhmm.slice(2);
        return { time: a.hhmm, end: b.hhmm, guessed: a.guessed, text: m[0] };
      }
    }
    m = s.match(RX.time);
    if (!m) return null;
    if (m[7]) return { time: /noon/i.test(m[7]) ? '12:00' : '00:00', end: '', guessed: false, text: m[0] };
    const t = m[3] ? to24(m[1], m[2], m[3], s) : to24(m[4], m[5], '', s);
    return t && { time: t.hhmm, end: '', guessed: t.guessed, text: m[0] };
  }

  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  // Removes the leftovers of dates, times and places taken out of a title.
  const tidy = t => {
    t = t.replace(/\s+([,.;:!?])/g, '$1').replace(/([,.;:!?])[\s,.;:!?]+/g, '$1 ').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 3; i++) t = t.replace(/^(a|an|the|our|please|we will have|we have|there will be|there is)\s+/i, '').replace(/[\s,.;:!?\-–—]+$/, '').replace(/\s+(is|are|will be|on|at|from|by|in|the|for|of|to)$/i, '');
    return t;
  };
  function findWhere(s) {
    for (const m of s.matchAll(/(?:\bat|@|\bin)\s+(?:the\s+)?((?:[A-Z][\w'’.&-]*|\d+[A-Za-z]*)(?:\s+(?:[A-Z][\w'’.&-]*|\d+|of|and|&)){0,5})/g)) {
      const w = m[1].replace(/\s+(of|and|&)$/i, '').replace(/\.$/, '').trim(), low = w.toLowerCase();
      if (/^(noon|midnight|\d+|\d+\s*(am|pm)?)$/i.test(w) || /^\d+(am|pm)/i.test(w) || DAYS.some(d => low.startsWith(d)) || MONTHS.some(mo => low.startsWith(mo))) continue;
      return w.slice(0, 60);
    }
    return '';
  }
  const STRIP = [RX.rel, RX.num, RX.monthDay, RX.dayMonth, RX.weekday, RX.range, RX.time].map(r => new RegExp(r.source, 'gi'));
  function makeTitle(s, used, fallback) {
    let t = s;
    for (const u of used) if (u) t = t.split(u).join(' ');
    for (const r of STRIP) t = t.replace(r, ' ');
    t = t.replace(/\b(don'?t forget|reminder that|remember that|remember)\b\s*(the|about)?\s*/gi, ' ')
      .replace(/\b(is|are|will be)\s+(on|at|from)?\s*$/i, ' ');
    for (let i = 0; i < 3; i++) t = t.replace(/\b(on|at|from|by|in|@)\s+(?=(on|at|from|by|in|@|[,.;:]|$))/gi, ' ').replace(/\s+(on|at|from|by|in|@|is|are|the)\s*([.,;:!]*)\s*$/i, '$2');
    t = t.replace(/https?:\/\/\S+/g, ' ')
      .replace(/^\s*(reminder|update|note|fyi|important|attention|heads up|schedule)\s*[:\-–]\s*/i, '')
      .replace(/\b(we will have|we will|we have|there will be|there is|please|don'?t forget|remember|make sure|will be|is|are|on|from|starts?|begins?|at|@|by)\s*$/i, '')
      .replace(/^\s*(we will have|we have|there will be|there is a|there is|please note|our|the|a|an|on|at)\s+/i, '')
      .replace(/\s*\(\s*\)\s*/g, ' ').replace(/[\s,:;–—-]+$/g, '').replace(/^[\s,:;–—\-•*·]+/, '').replace(/\s+/g, ' ').trim();
    if (t.length > 50 || !/[a-z]/i.test(t)) {
      const k = s.match(KEYWORD), opp = s.match(/\b(vs\.?|versus|against)\s+([A-Z][\w'’.]*(?:\s+[A-Z][\w'’.]*){0,3})/);
      t = k ? cap(k[0].toLowerCase()) + (opp ? ` vs ${opp[2]}` : '') : fallback;
    }
    return cap(t.replace(/\s+(on|at|from|for|the)$/i, '').slice(0, 60)) || fallback;
  }

  function emailDate(text, now) {
    const m = text.match(/^\s*(?:date|sent)\s*:\s*(.+)$/im);
    if (!m) return now;
    const d = new Date(m[1].replace(/\s+at\s+/i, ' ').replace(/\s*\([^)]*\)\s*$/, '').trim());
    return isNaN(d) || Math.abs(d - now) > 60 * 864e5 ? now : d;
  }

  function extractEvents(text, now = new Date()) {
    const ref = emailDate(text, now);
    const out = [], seen = new Set();
    let ctxDate = null, ctxTitle = '';
    const segments = String(text).replace(/\r/g, '').split('\n')
      .map(l => l.replace(/^\s*(>+\s*)+/, '').trim())
      .filter(l => l && !/^(from|to|cc|bcc|subject|reply-to|date|sent)\s*:/i.test(l) && !/unsubscribe|view (this|in) browser|privacy policy|©/i.test(l))
      .flatMap(l => l.length > 140 ? l.split(/(?<=[.!?])\s+(?=[A-Z])/) : [l]);

    // "Lift 6am, practice 3:30-5" holds two events: split on commas only between two times.
    const clausesOf = seg => {
      const parts = seg.split(/(?<!\b(?:St|Mr|Mrs|Ms|Dr|vs|Jr|Sr|Ave|Rd|Mt|No|Rm)\.)(?<=[.!?;])\s+|\s*\(\s*|\s*\)\s*/).filter(p => p && /\w/.test(p));
      const out = [];
      for (const part of parts) {
        let cur = '';
        for (const bit of part.split(/,\s+/)) {
          if (cur && findTime(cur) && findTime(bit)) { out.push(cur); cur = bit; } else cur = cur ? `${cur}, ${bit}` : bit;
        }
        if (cur) out.push(cur);
      }
      return out;
    };

    for (const seg of segments) {
      const clauses = clausesOf(seg);
      const segDate = findDate(seg, ref);
      let lastKey = '';
      for (const s of clauses) {
        const d = findDate(s, ref), t = findTime(s), k = s.match(KEYWORD), cancelled = CANCEL.test(s);
        if (k && !t && !d && clauses.length === 1) {               // a heading such as "Practice schedule:"
          ctxTitle = makeTitle(s, [], cap(k[0].toLowerCase())).replace(/\s*\b(schedule|times?|this week|for the week|update)s?\b.*$/i, '') || cap(k[0].toLowerCase());
          if (segDate) ctxDate = segDate.date;
          continue;
        }
        if (d) ctxDate = d.date;
        if (!t && !(k && d)) { if (k) lastKey = k[0].toLowerCase(); continue; }
        const date = d ? d.date : (segDate ? segDate.date : ctxDate);
        if (!date) continue;
        if (k) lastKey = k[0].toLowerCase();
        const fallback = lastKey ? cap(lastKey) : ctxTitle || 'Event';
        let title = k ? makeTitle(s, [d && d.text, t && t.text], fallback) : fallback;
        if (!k) {
          const extra = tidy(makeTitle(s, [d && d.text, t && t.text], '').replace(/[^\w\s'&.-]/g, ' '));
          if (lastKey && extra && extra.length <= 20 && !/^(and|then|also|with)$/i.test(extra)) title = `${extra} ${lastKey}`;   // "(JV at 5:30)" after a game
          else if (extra.split(' ').length >= 2) title = extra;
        }
        const where = findWhere(s);
        if (where) title = title.replace(new RegExp('\\s+(in|at|@)\\s+(the\\s+)?' + where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*$', 'i'), '');
        title = tidy(title) || fallback;
        const ev = { title: cap(title).slice(0, 60), date: ymd(date), time: t ? t.time : '', end: t ? t.end : '', where, guessed: !!(t && t.guessed), cancelled };
        const when = new Date(`${ev.date}T${ev.time || '23:59'}`);
        if (when < new Date(now - 30 * 60e3) || when > addDays(now, 120)) continue;
        const key = `${ev.date}|${ev.time}|${ev.title.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key); out.push(ev);
      }
    }
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  root.extractEvents = extractEvents;
})(typeof window !== 'undefined' ? window : globalThis);
