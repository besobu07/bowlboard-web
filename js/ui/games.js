/* BowlBoard — History (every series, filterable) and a game's page: scorecard,
 * league link, photo, details, edits. */
(function () {
'use strict';
const BB = window.BB;
const S = window.BBScore, Store = window.BBStore, LG = window.BBLeague, Scan = window.BBScan, I = window.BBInsights;
const { RENDER, esc, fmtDate, todayISO, icon, el, on, val, show, toast, ask, openSheet, closeSheet, screenRoot, rerender, backLink,
  MODE_LABEL, laneLabel, leagueName, scoredGames, sheetGames, myGames, getAnyGame, scorecardHTML, centerOptions, ballOptions, leagueOptions,
  patternList, lanesFields, readLanes, bindLanes, seriesCardHTML, frameEditor } = BB;

/* ---------- filters (shared with Stats) ---------- */
let lastEditUndo = null;
const RANGES = [['all', 'All time'], ['season', 'This season'], ['d7', 'Last 7 days'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days'], ['y365', 'Last year']];
function inRange(dateISO, preset) {
  if (preset === 'all') return true;
  if (preset === 'season') return I.seasonOf(dateISO) === I.seasonOf(todayISO());
  const days = { d7: 7, d30: 30, d90: 90, y365: 365 }[preset] || 0;
  const cut = new Date(); cut.setHours(0, 0, 0, 0); cut.setDate(cut.getDate() - days);
  return new Date(dateISO + 'T12:00:00') >= cut;
}
function typeMatch(g, type) {
  if (!type) return true;
  if (type === '__practice') return !g.leagueId;
  if (type === '__league') return !!g.leagueId;
  return g.leagueId === type;
}
function typeOptions(sel) {
  return [['', 'Practice + league'], ['__practice', 'Practice only'], ['__league', 'League nights']].concat(Store.state.leagues.map(l => [l.id, l.name]))
    .map(o => '<option value="' + esc(o[0]) + '"' + (sel === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
}
const rangeOptions = sel => RANGES.map(o => '<option value="' + o[0] + '"' + (sel === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('');

/* ---------- history ---------- */
const histFilter = { preset: 'all', center: '', ball: '', type: '', view: 'list', month: null };
function monthISO(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function calendarHTML(games, month) {
  const now = new Date();
  const base = month ? new Date(month + '-01T12:00:00') : new Date(now.getFullYear(), now.getMonth(), 1, 12);
  const key = monthISO(base), first = new Date(base.getFullYear(), base.getMonth(), 1, 12);
  const start = new Date(first); start.setDate(1 - first.getDay());
  const byDay = {};
  games.forEach(g => { (byDay[g.date] ||= []).push(g); });
  let h = '<div class="card season-wrap-card"><div class="cal-head"><button class="btn secondary small-btn" id="calPrev" aria-label="Previous month">‹</button><h3>' + first.toLocaleDateString(undefined, { month:'long', year:'numeric' }) + '</h3><button class="btn secondary small-btn" id="calNext" aria-label="Next month">›</button></div><div class="cal-grid">';
  ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(x => h += '<div class="cal-dow">' + x + '</div>');
  for (let i=0;i<42;i++) {
    const d = new Date(start); d.setDate(start.getDate()+i);
    const iso = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const gs = byDay[iso] || []; const inMonth = d.getMonth() === first.getMonth(); const cls = 'cal-day' + (!inMonth?' muted':'') + (gs.length?' has-games':'') + (iso===todayISO()?' today':'');
    const scores = gs.filter(g=>g.total!=null).map(g=>g.total);
    h += '<button class="' + cls + '" ' + (gs.length ? 'data-act="calendarDay" data-date="'+iso+'"' : 'disabled') + '><span class="cal-num">'+d.getDate()+'</span>' + (scores.length ? '<span class="cal-score">'+(scores.length===1?scores[0]:scores.length+' games')+'</span><span class="cal-meta">'+(scores.length>1?'avg '+Math.floor(scores.reduce((a,b)=>a+b,0)/scores.length):'game')+'</span>' : '') + '</button>';
  }
  return h + '</div><div class="small muted mt8">Tap a day with games to open that session.</div></div>';
}

RENDER.history = function () {
  const root = screenRoot();
  const quickTypes = [['','All'],['__league','League'],['__practice','Open / practice']];
  let h = '<div class="head-row"><h2 class="screen-title">Games</h2>' + (myGames().length ? '<button class="link-btn" id="hfExport">' + icon('download') + 'Export</button>' : '') + '<button type="button" class="link-btn" id="histNew" aria-label="New game">+ New</button></div><div class="quick-filters" role="group" aria-label="Game type">' + quickTypes.map(([id,label]) => '<button type="button" data-act="histType" data-type="' + id + '" aria-pressed="' + (histFilter.type === id) + '">' + label + '</button>').join('') + '</div><div class="filters">';
  h += '<select id="hfPreset" aria-label="Date range">' + rangeOptions(histFilter.preset) + '</select>';
  h += '<select id="hfType" aria-label="Practice or league">' + typeOptions(histFilter.type) + '</select>';
  h += '<select id="hfCenter" aria-label="Center"><option value="">All centers</option>' +
    Store.state.centers.map(a => '<option value="' + a.id + '"' + (histFilter.center === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select>';
  h += '<select id="hfBall" aria-label="Ball"><option value="">All balls</option><option value="__house"' + (histFilter.ball === '__house' ? ' selected' : '') + '>House ball</option>' +
    Store.state.balls.map(b => '<option value="' + b.id + '"' + (histFilter.ball === b.id ? ' selected' : '') + '>' + esc(b.brand + ' ' + b.name) + '</option>').join('') + '</select>';
  h += '</div><div class="calendar-toggle"><button class="btn ' + (histFilter.view === 'list' ? '' : 'secondary') + '" id="histListBtn">Sessions</button><button class="btn ' + (histFilter.view === 'games' ? '' : 'secondary') + '" id="histGamesBtn">Games</button><button class="btn ' + (histFilter.view === 'calendar' ? '' : 'secondary') + '" id="histCalBtn">Calendar</button></div><div id="histList">';
  const games = myGames().filter(g => inRange(g.date, histFilter.preset) && typeMatch(g, histFilter.type) &&
    (!histFilter.center || g.centerId === histFilter.center) &&
    (!histFilter.ball || (!g.sheet && (histFilter.ball === '__house' ? !g.ballId : g.ballId === histFilter.ball))));
  const series = Store.allSeries(games);
  const scored = games.filter(g => Number.isFinite(g.total));
  if (scored.length) h += '<div class="history-summary"><div><b>' + scored.length + '</b><small>Games</small></div><div><b>' + Math.floor(scored.reduce((sum,g) => sum + g.total, 0) / scored.length) + '</b><small>Average</small></div><div><b>' + Math.max(...scored.map(g => g.total)) + '</b><small>High game</small></div></div>';
  if (histFilter.view === 'calendar') h += calendarHTML(games, histFilter.month);
  else if (histFilter.view === 'games' && games.length) h += I.chrono(games).slice().reverse().map(g => '<button class="history-game-row" type="button" data-act="game" data-id="' + esc(g.id) + '"><img src="brand-mark.svg" alt=""><span><b>' + esc(g.leagueId ? leagueName(g.leagueId) || 'League' : 'Open / practice') + '</b><small>' + esc(fmtDate(g.date)) + ' · Game ' + (g.gameNo || 1) + '</small></span><strong>' + (g.total == null ? '—' : g.total) + '</strong>' + icon('chevron') + '</button>').join('');
  else h += series.length ? series.map(seriesCardHTML).join('') : '<div class="empty">' + (myGames().length ? 'No games match these filters.' : 'No games yet.<br><button class="btn small-btn secondary mt8" id="hfImport">' + icon('upload') + 'Import scores from a file</button>') + '</div>';
  h += '</div>';
  root.innerHTML = h;
  on('hfPreset', 'change', e => { histFilter.preset = e.target.value; RENDER.history(); });
  on('hfType', 'change', e => { histFilter.type = e.target.value; RENDER.history(); });
  on('hfCenter', 'change', e => { histFilter.center = e.target.value; RENDER.history(); });
  on('hfBall', 'change', e => { histFilter.ball = e.target.value; RENDER.history(); });
  on('histNew', 'click', () => BB.newGame());
  on('histGamesBtn', 'click', () => { histFilter.view = 'games'; RENDER.history(); });
  on('histListBtn', 'click', () => { histFilter.view = 'list'; RENDER.history(); });
  on('histCalBtn', 'click', () => { histFilter.view = 'calendar'; histFilter.month = histFilter.month || monthISO(new Date()); RENDER.history(); });
  on('calPrev', 'click', () => { const d = new Date((histFilter.month || monthISO(new Date()))+'-01T12:00:00'); d.setMonth(d.getMonth()-1); histFilter.month=monthISO(d); RENDER.history(); });
  on('calNext', 'click', () => { const d = new Date((histFilter.month || monthISO(new Date()))+'-01T12:00:00'); d.setMonth(d.getMonth()+1); histFilter.month=monthISO(d); RENDER.history(); });
  on('hfImport', 'click', () => BB.importScoresSheet());
  on('hfExport', 'click', () => BB.exportSheet());
};

/* ---------- session detail ---------- */
RENDER.session = function (p) {
  const first = getAnyGame(p.id);
  const root = screenRoot();
  if (!first || first.sheet) { show(first ? 'game' : 'history', first ? { id: first.id } : undefined); return; }
  const sr = Store.seriesGames(first.seriesId).filter(g => !g.sheet);
  if (!sr.length) { show('history'); return; }
  const scored = sr.filter(g => g.total != null);
  const totals = scored.map(g => g.total);
  const total = totals.length ? totals.reduce((a,b)=>a+b,0) : null;
  const avg = totals.length ? Math.floor(total / totals.length) : null;
  const high = totals.length ? Math.max.apply(null, totals) : null;
  const detailed = scored.filter(g => Array.isArray(g.frames) && g.frames.length === 10 && !g.framesDerived);
  const ps = detailed.length ? S.pinStats(detailed.map(g => ({ frames: g.frames.map(S.normFrame) }))) : null;
  const g0 = sr[0];
  const context = [
    [BB.centerLabel(g0.centerId), 'Center'],
    [laneLabel(g0), 'Lanes'],
    [g0.pattern, 'Oil pattern'],
    [g0.ballId ? Store.ballLabel(g0.ballId) : '', 'Ball']
  ].filter(x => x[0]);
  let h = backLink('history', 'History');
  h += '<div class="card session-hero"><div class="kicker">' + esc(fmtDate(g0.date, { weekday:'long', month:'long', day:'numeric', year:'numeric' })) + '</div>' +
    '<h2 class="screen-title">' + (g0.leagueId ? esc(leagueName(g0.leagueId) || 'League night') : 'Bowling session') + '</h2>' +
    '<div class="session-score">' + (total != null ? '<div><div class="big-score">' + total + '</div><div class="session-series-label">' + (sr.length > 1 ? sr.length + '-game series' : 'Game') + '</div></div>' : '<div><div class="big-score">—</div><div class="session-series-label">No scores yet</div></div>') + '</div>' +
    '<div class="session-games">' + sr.map(g => '<button class="session-game" data-act="game" data-id="' + esc(g.id) + '"><small>Game ' + (g.gameNo || 1) + '</small><b>' + (g.total == null ? '—' : g.total) + '</b></button>').join('') + '</div></div>';
  if (totals.length) h += '<div class="stat-grid">' +
    '<div class="stat-card"><b>' + avg + '</b><span>Session avg</span></div>' +
    '<div class="stat-card"><b>' + high + '</b><span>High game</span></div>' +
    '<div class="stat-card"><b>' + total + '</b><span>Series total</span></div>' +
    '<div class="stat-card"><b>' + totals.length + '</b><span>Games</span></div></div>';
  if (context.length) h += '<div class="card"><h3>Session details</h3><div class="session-context">' + context.map(x => '<div class="ctx"><small>' + esc(x[1]) + '</small><b>' + esc(String(x[0])) + '</b></div>').join('') + '</div></div>';
  if (ps) h += '<div class="card"><h3>How you bowled</h3><div class="stat-grid four">' +
    '<div class="stat-card"><b>' + BB.pct(ps.strikes, ps.racks) + '</b><span>Strike %</span></div>' +
    '<div class="stat-card"><b>' + BB.pct(ps.spares, ps.spareOpps) + '</b><span>Spare %</span></div>' +
    '<div class="stat-card"><b>' + ps.openFrames + '</b><span>Opens</span></div>' +
    '<div class="stat-card"><b>' + ps.cleanGames + '</b><span>Clean games</span></div></div></div>';
  const ins = I.insights(scored, { today: todayISO(), max: 2 });
  if (ins.length) h += '<div class="card insights"><h3>' + icon('sparkle') + ' What stands out</h3><ul>' + ins.map(x => '<li class="' + x.tone + '">' + esc(x.text) + '</li>').join('') + '</ul></div>';
  if (scored.length) h += '<div class="card"><h3>Share individual games</h3>' + scored.map(g => '<button class="btn secondary mt8" data-share-game="' + esc(g.id) + '">' + icon('share') + 'Share game ' + (g.gameNo || 1) + ' · ' + g.total + '</button>').join('') + '</div>';
  h += '<div class="session-actions"><button class="btn secondary" id="sessionShare">' + icon('share') + ' Share session</button><button class="btn secondary" id="sessionContinue">' + icon('pin') + ' Bowl another</button></div>';
  root.innerHTML = h;
  root.querySelectorAll('[data-share-game]').forEach(btn => btn.addEventListener('click', () => BB.shareCard('game', {id:btn.dataset.shareGame})));
  on('sessionShare','click',() => BB.shareCard('night',{seriesId:g0.seriesId}));
  on('sessionContinue','click',() => BB.continueSeries(sr[sr.length-1]));
};

/* ---------- game detail + edit ---------- */
RENDER.game = function (p) {
  const g = getAnyGame(p.id);
  const root = screenRoot();
  if (!g) { show('history'); return; }
  if (g.sheet) return renderSheetGame(root, g);
  const sr = Store.seriesGames(g.seriesId);
  let h = backLink('history', 'History');
  h += '<h2 class="screen-title">Game ' + g.gameNo + (sr.length > 1 ? ' of ' + sr.length : '') + ' <span class="muted small">· ' + fmtDate(g.date) + '</span></h2>';
  if (sr.length > 1) {
    h += '<div class="chips mb8">' + sr.map(x => '<button class="chip' + (x.id === g.id ? ' sel' : '') + '" data-act="game" data-id="' + esc(x.id) + '"' + (x.id === g.id ? ' aria-current="true"' : '') + '>G' + x.gameNo + ' · ' + (x.total == null ? '—' : x.total) + '</button>').join('') +
      '<span class="chip ghost">Series ' + scoredGames(sr).reduce((a, x) => a + x.total, 0) + '</span></div>';
  }
  h += '<div class="card detail-score"><div class="big-score">' + (g.total == null ? '—' : g.total) + '</div>';
  if (g.frames) {
    const game = { frames: g.frames.map(S.normFrame) };
    h += scorecardHTML(game, -1);
    const st = S.pinStats([game]);
    h += '<div class="mini-stats"><span><b>' + st.strikes + '</b> strikes</span><span><b>' + st.spares + '/' + st.spareOpps + '</b> spares</span><span><b>' + st.openFrames + '</b> open</span>' +
      (st.splitOpps ? '<span><b>' + st.splitsMade + '/' + st.splitOpps + '</b> splits</span>' : '') + (st.fouls ? '<span><b>' + st.fouls + '</b> fouls</span>' : '') + '</div>';
    if (g.framesDerived) h += '<div class="small muted mt8">Frames worked out from the running totals (only one game fits them).</div>';
  } else if (g.cumulative) {
    h += '<div class="cum-row">' + g.cumulative.map((c, i) => '<div><small>F' + (i + 1) + '</small><b>' + c + '</b></div>').join('') + '</div>' +
      '<div class="small muted mt8">Running totals only — this game counts toward your average, not strike or spare stats.</div>';
  } else {
    h += '<div class="small muted">Total only — counts toward your average, not strike or spare stats.</div>';
  }
  h += '</div>';
  h += BB.linkStatusHTML(g);
  if (g.photoId || g.thumb) h += '<img class="photo-preview small" id="gamePhoto" alt="lane screen photo"' + (g.thumb && Store.safeImage(g.thumb) ? ' src="' + Store.safeImage(g.thumb) + '"' : ' hidden') + '>';
  h += '<div class="card"><table class="kv">' +
    (BB.centerLabel(g.centerId) ? '<tr><td>Center</td><td>' + esc(BB.centerLabel(g.centerId)) + '</td></tr>' : '') +
    (laneLabel(g) ? '<tr><td>Lanes</td><td>' + esc(laneLabel(g).replace(/^Lanes? /, '')) + '</td></tr>' : '') +
    (g.pattern ? '<tr><td>Oil pattern</td><td>' + esc(g.pattern) + '</td></tr>' : '') +
    '<tr><td>Ball</td><td>' + (g.ballId && Store.state.balls.some(b => b.id === g.ballId) ? '<button class="link-btn inline" data-act="ball" data-id="' + esc(g.ballId) + '">' + esc(Store.ballLabel(g.ballId)) + ' ›</button>' : esc(Store.ballLabel(g.ballId))) + '</td></tr>' +
    '<tr><td>Type</td><td>' + (g.leagueId ? esc(leagueName(g.leagueId) || 'League') : 'Practice / open play') + '</td></tr>' +
    '<tr><td>Entered as</td><td>' + (MODE_LABEL[g.mode] || g.mode) + (g.updatedAt ? ' · edited' : '') + '</td></tr></table></div>';
  const l = g.leagueId && Store.getLeague(g.leagueId);
  if (l && !LG.findLink(l, g.id)) h += '<button class="btn secondary mb8" id="sendLeague2">' + icon('link') + 'Send series to ' + esc(l.name) + ' sheet</button>';
  if (g.total != null) h += '<button class="btn secondary mb8" id="shareGame">' + icon('share') + 'Share this game</button>';
  h += '<div class="row"><button class="btn secondary grow" id="editDetailsBtn">Edit details</button><button class="btn secondary grow" id="editScoreBtn">Edit score</button></div>' + (lastEditUndo && lastEditUndo.id === g.id ? '<button class="link-btn mt8" id="undoEditBtn">↶ Undo last edit</button>' : '');
  h += '<div class="row mt8"><button class="btn secondary grow" id="addGameBtn">+ Add game to series</button><button class="btn danger" id="delGameBtn">Delete</button></div>';
  root.innerHTML = h;
  if (g.photoId) Store.photos.get(g.photoId).then(src => { const im = el('gamePhoto'); if (im && src && BB.nav.params.id === g.id) { im.src = src; im.hidden = false; } });
  on('shareGame', 'click', () => BB.shareCard('game', { id: g.id }));
  on('sendLeague2', 'click', () => BB.sendSeriesSheet(g.seriesId, g.leagueId));
  on('editDetailsBtn', 'click', () => editDetailsSheet(g));
  on('editScoreBtn', 'click', () => editScore(g));
  on('undoEditBtn', 'click', () => { if (!lastEditUndo || lastEditUndo.id !== g.id) return; Store.updateGame(g.id, lastEditUndo.snapshot); lastEditUndo = null; toast('Edit undone'); rerender(); });
  on('addGameBtn', 'click', () => BB.continueSeries(sr[sr.length - 1]));
  on('delGameBtn', 'click', async () => {
    const linked = l && LG.findLink(l, g.id);
    if (!(await ask('Delete this game? This can’t be undone.' + (linked ? ' Its score stays on the league sheet.' : ''), 'Delete', true))) return;
    Store.deleteGame(g.id);
    toast('Game deleted');
    const rest = Store.seriesGames(g.seriesId);
    show(rest.length ? 'game' : 'history', rest.length ? { id: rest[0].id } : undefined);
  });
};
// League-sheet game (it came from the league's file, not your log): read-only here.
function renderSheetGame(root, g) {
  const l = Store.getLeague(g.leagueId);
  const all = sheetGames().filter(x => x.seriesId === g.seriesId);
  let h = backLink('history', 'History');
  h += '<h2 class="screen-title">Game ' + g.gameNo + ' of ' + all.length + ' <span class="muted small">· ' + fmtDate(g.date) + '</span></h2>';
  h += '<div class="chips mb8">' + all.map(x => '<button class="chip' + (x.id === g.id ? ' sel' : '') + '" data-act="game" data-id="' + esc(x.id) + '">G' + x.gameNo + ' · ' + x.total + '</button>').join('') + '</div>';
  h += '<div class="card detail-score"><div class="big-score">' + g.total + '</div><div class="small muted">From the ' + esc(l ? l.name : 'league') + ' score sheet, week ' + g.week + '. It counts toward your average here, but frames weren’t recorded.</div></div>';
  h += '<button class="btn secondary" data-act="league" data-id="' + esc(g.leagueId) + '" data-tab="scores" data-week="' + g.week + '">Open the league sheet</button>';
  root.innerHTML = h;
}

function editDetailsSheet(g) {
  const multi = Store.seriesGames(g.seriesId).length > 1;
  openSheet('<h3>Edit details</h3>' +
    '<label class="field">Date<input type="date" id="edDate" value="' + esc(g.date) + '"></label>' +
    '<label class="field">Bowling center<select id="edCenter">' + centerOptions(g.centerId, false, true) + '</select></label>' +
    lanesFields('edLane', g.lanes) +
    '<label class="field">Oil pattern<input type="text" id="edPattern" list="patternList" value="' + esc(g.pattern || '') + '"></label>' + patternList() +
    '<label class="field">Ball (this game)<select id="edBall">' + ballOptions(g.ballId) + '</select></label>' +
    '<label class="field">Type<select id="edLeague">' + leagueOptions(g.leagueId) + '</select></label>' +
    (multi ? '<label class="check"><input type="checkbox" id="edAll" checked> Apply date, center, lanes and type to the whole series</label>' : '') +
    '<button class="btn" id="edSave">Save changes</button>', sh => {
    bindLanes('edLane');
    sh.querySelector('#edSave').addEventListener('click', () => {
      const shared = { date: val('edDate'), centerId: val('edCenter'), leagueId: val('edLeague'), lanes: readLanes('edLane') };
      if (!shared.date) { toast('Pick a date'); return; }
      lastEditUndo = { id: g.id, snapshot: JSON.parse(JSON.stringify(g)) };
      Store.updateGame(g.id, Object.assign({ pattern: val('edPattern').trim(), ballId: val('edBall') }, shared));
      const all = sh.querySelector('#edAll');
      if (all && all.checked) Store.seriesGames(g.seriesId).forEach(x => { if (x.id !== g.id) Store.updateGame(x.id, shared); });
      closeSheet(); toast('Saved'); rerender();
    });
  });
}

function editScore(g) {
  if (g.frames && !g.framesDerived) {
    const orig = g.frames.map(S.normFrame);
    const D = Scan.fromFrames(orig);
    openSheet('<h3>Edit score</h3><p class="small muted mt0">Tap a frame, then its marks. Balls you don’t change keep their pin detail.</p>' +
      '<div id="egEd"></div><div class="scan-status" id="egStatus" aria-live="polite"></div><button class="btn" id="egSave">Save score</button>', sh => {
      let last = null;
      const status = r => {
        last = r;
        const ok = r.ok && r.complete;
        const st = sh.querySelector('#egStatus'), btn = sh.querySelector('#egSave');
        st.textContent = !r.ok ? r.error : !r.complete ? 'Keep going — fill every frame.' : 'Total: ' + r.total;
        st.className = 'scan-status' + (ok ? ' good' : '');
        btn.disabled = !ok; btn.textContent = ok ? 'Save score — ' + r.total : 'Save score';
      };
      frameEditor(sh.querySelector('#egEd'), D, { prefix: 'eg', status });
      sh.querySelector('#egSave').addEventListener('click', () => {
        if (!last || !last.ok || !last.complete) return;
        // keep pin detail for balls that didn't change (validateFrames drops any that no longer fit)
        const frames = D.balls.map((b, i) => {
          const o = orig[i];
          let same = true;
          return { balls: b.slice(), fouls: b.map((v, j) => !!D.fouls[i][j]), pins: b.map((v, j) => { same = same && o.balls[j] === v && !!o.fouls[j] === !!D.fouls[i][j]; return same ? o.pins[j] : null; }) };
        });
        const v = S.validateFrames(frames);
        if (!v.ok) { toast(v.error); return; }
        lastEditUndo = { id: g.id, snapshot: JSON.parse(JSON.stringify(g)) };
        Store.updateGame(g.id, { frames: v.game.frames, total: S.computeScore(v.game).total, cumulative: undefined, framesDerived: false });
        closeSheet(); toast('Score updated'); rerender();
      });
    });
  } else if (g.cumulative) {
    const tgt = { cum: g.cumulative.map(String) };
    openSheet('<div id="egCum"></div>', sh => {
      BB.renderRunningTotals(sh.querySelector('#egCum'), { target: tgt, prefix: 'egc', title: '<h3>Edit running totals</h3>', onSave: data => {
        lastEditUndo = { id: g.id, snapshot: JSON.parse(JSON.stringify(g)) };
        Store.updateGame(g.id, data); closeSheet(); toast('Score updated — totals recalculated'); rerender();
      } });
    });
  } else {
    openSheet('<h3>Edit score</h3><label class="field">Final score<input type="number" inputmode="numeric" id="egTotal" min="0" max="300" value="' + esc(g.total) + '"></label><button class="btn" id="egSave">Save score</button>', sh => {
      sh.querySelector('#egSave').addEventListener('click', () => {
        const t = parseInt(val('egTotal'), 10);
        if (isNaN(t) || t < 0 || t > 300) { toast('Enter a score from 0 to 300'); return; }
        lastEditUndo = { id: g.id, snapshot: JSON.parse(JSON.stringify(g)) };
        Store.updateGame(g.id, { total: t }); closeSheet(); toast('Score updated'); rerender();
      });
    });
  }
}

BB.ACT = BB.ACT || {}; BB.ACT.history = BB.ACT.history || {};
BB.ACT.history.histType = a => { histFilter.type = a.dataset.type; RENDER.history(); };
BB.ACT.history.calendarDay = a => { histFilter.view='list'; histFilter.preset='all'; const date=a.dataset.date; const gs=myGames().filter(g=>g.date===date); if(gs.length) show('session',{id:gs[0].id}); };
Object.assign(BB, { RANGES, inRange, typeMatch, typeOptions, rangeOptions, calendarHTML });
})();
