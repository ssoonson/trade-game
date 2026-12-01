/* minigame.js
   채집 미니게임 — 채집터에 가면 열려요. 나라마다 다른 풍경 위로 비눗방울이 떠다니다가 사라져요.
   그 채집터의 자원이 든 방울만 톡 누르면 자원을 캐요. 다른 자원을 누르면 기회(♥)가 줄어요.
   규칙 숫자(시간, 기회, 최대 개수)는 js/data/game-data.js 의 GATHER 에서 바꿔요.
   나라별 풍경 색은 아래 MG_THEME 에서 바꿔요.
*/
const MG_THEME = {
  field:  {sky:['#bfe8ff', '#fff3c4'], far:'#a9d46a', near:'#e8c552', deco:'wheat'},
  wave:   {sky:['#a6e3ff', '#e4f8ff'], far:'#3fb3d8', near:'#f3e1ae', deco:'sea'},
  rock:   {sky:['#cfe0ea', '#eef2f4'], far:'#9c9184', near:'#b9ad9c', deco:'mine'},
  fire:   {sky:['#ffc98f', '#fff0cf'], far:'#e7a463', near:'#f2c98c', deco:'desert'},
  forest: {sky:['#c4ecd0', '#f1fbe9'], far:'#4f9d58', near:'#7fbf74', deco:'trees'},
  gear:   {sky:['#d9d4ff', '#f3f1ff'], far:'#8b84c9', near:'#c9cbdc', deco:'city'},
};
let MG = null;
/* 받침에 맞춰 '이/가' 붙이기 (곡물이, 에너지가) */
const iga = w => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '이' : '가'); };

/* ---------- 패널 내용 ---------- */
function mgHtml(){
  const sp = NI[S.me].gather[S.sheet.spot]; if (!sp) return '';
  return `<div class="mg"><canvas id="mgc" aria-label="채집 미니게임: ${esc(RES[sp.res][0])} 방울만 누르기"></canvas><div class="mg-over" id="mgOver">${mgIntro(sp)}</div></div>`;
}
function mgIntro(sp){
  const [nm, ic] = RES[sp.res], room = playing() ? Math.max(0, storageCap(S.me) - avail(S.me, round())[sp.res]) : GATHER.max;
  return `<div class="mg-card"><span class="mg-ic" aria-hidden="true">${ic}</span>
    <h3>${esc(iga(nm))} 든 방울만 톡!</h3>
    <p>다른 자원을 누르면 기회가 줄어요.<br>${GATHER.sec}초 · 기회 ${'♥'.repeat(GATHER.lives)} · 최대 ${GATHER.max}개</p>
    ${room < GATHER.max ? `<p class="small" style="color:var(--red-ink);font-weight:700">${room ? `창고에 ${room}개만 더 들어가요.` : `창고에 ${esc(iga(nm))} 가득 찼어요. 먼저 쓰거나 창고를 늘려요.`}</p>` : ''}
    <button class="btn" data-act="mgStart">시작!</button></div>`;
}
function mgOver(html){ const el = $('#mgOver'); if (!el) return; el.innerHTML = html; el.hidden = !html; }

/* ---------- 시작 · 끝 ---------- */
function mgMount(){
  const sp = NI[S.me]?.gather[S.sheet?.spot]; if (!sp) return;
  MG = {spot:S.sheet.spot, res:sp.res, nation:S.me, phase:'intro', id:null, r:round(), time:0, caught:0, lives:GATHER.lives, bubbles:[], fx:[], spawn:0, shake:0, last:0, bg:null, size:''};
  const cv = $('#mgc');
  cv.addEventListener('pointerdown', mgTap);
  requestAnimationFrame(mgLoop);
}
const mgRoom = () => Math.max(0, storageCap(S.me, round()) - avail(S.me, round())[MG.res]);
async function mgStart(){
  if (!MG || MG.phase !== 'intro' || !store) return;
  const r = round(), st = playing() ? spotState(S.me, MG.spot, r) : null;
  if (!st) return toast('라운드가 시작되면 채집할 수 있어요.');
  if (!st.left) return toast(`이번 라운드에는 채집을 ${GATHER.perRound}번 다 했어요.`);
  if (st.wait) return toast(`${st.wait}초 뒤에 다시 할 수 있어요.`);
  if (!mgRoom()) return toast(`창고에 ${iga(RES[MG.res][0])} 가득 찼어요. 먼저 쓰거나 창고를 늘려요.`);
  MG.phase = 'claim'; MG.r = r;
  try { MG.id = await store.addGather({gid:S.game.gid, r, nation:S.me, spot:MG.spot, at:nowSrv(), n:0}); }
  catch (e) { console.error(e); MG.phase = 'intro'; return toast('저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  if (!MG || MG.phase !== 'claim') return;
  if (!gathersIn(S.me, r).some(x => x.id === MG.id)){ toast('친구가 방금 이 채집터를 썼어요. 잠시 뒤 다시 와요.'); return ACT.close(); }
  MG.phase = 'play'; MG.time = 0; MG.spawn = .2; mgOver('');
}
function mgEnd(why){
  if (!MG || MG.phase !== 'play') return;
  MG.phase = 'done';
  const room = mgRoom(), n = Math.min(MG.caught, room), [nm, ic] = RES[MG.res];
  if (MG.id) store.setGather(MG.id, {n}).catch(e => console.error(e));
  if (why === 'quit') return;
  const head = why === 'full' ? '다 캤어요!' : why === 'lives' ? '기회를 다 썼어요' : '시간 끝!';
  const left = Math.max(0, GATHER.perRound - gathersIn(S.me, MG.r).length);
  mgOver(`<div class="mg-card"><span class="mg-ic" aria-hidden="true">${n ? ic : '🫧'}</span><h3>${head}</h3>
    <p><b>${ic} ${esc(nm)} ${n}개</b>를 창고에 넣었어요.${n < MG.caught ? `<br>창고가 가득 차서 ${MG.caught - n}개는 못 넣었어요.` : ''}<br><span class="small muted">이번 라운드 남은 채집 ${left}번</span></p>
    <button class="btn" data-act="close">확인</button></div>`);
  if (n) toast(`${ic} ${nm} +${n}!`);
}
/* 패널을 닫을 때: 하던 게임은 그때까지 캔 만큼 저장해요 */
function mgClose(){ if (MG && MG.phase === 'play') mgEnd('quit'); MG = null; }

/* ---------- 누르기 ---------- */
function mgTap(e){
  if (!MG || MG.phase !== 'play' || S.game?.paused || MG.caught >= GATHER.max || MG.lives <= 0) return;
  e.preventDefault();
  const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  for (let i = MG.bubbles.length - 1; i >= 0; i--){
    const b = MG.bubbles[i];
    if (b.gone || Math.hypot(x - b.x, y - b.y) > b.r * 1.05 || mgAlpha(b) < .25) continue;
    b.gone = true; mgPop(b);
    if (b.good){
      MG.caught++; MG.fx.push({kind:'text', x:b.x, y:b.y, t:0, text:'+1', color:'#2f8a3a'});
      if (MG.caught >= GATHER.max) setTimeout(() => mgEnd('full'), 350);
    } else {
      MG.lives--; MG.shake = .35; MG.fx.push({kind:'text', x:b.x, y:b.y, t:0, text:'✕ 기회 -1', color:'#d23a26'});
      if (MG.lives <= 0) setTimeout(() => mgEnd('lives'), 350);
    }
    return;
  }
}
function mgPop(b){ for (let k = 0; k < 9; k++){ const a = k / 9 * Math.PI * 2; MG.fx.push({kind:'drop', x:b.x, y:b.y, vx:Math.cos(a) * 140, vy:Math.sin(a) * 140, t:0}); } }

/* ---------- 방울 ---------- */
function mgSpawn(w, h){
  const top = 58, rad = Math.max(27, Math.min(38, w * .048));
  const goodNow = MG.bubbles.filter(b => !b.gone && b.good).length;
  const good = goodNow === 0 ? Math.random() < .75 : Math.random() < .42;
  const others = RK.filter(k => k !== MG.res);
  for (let tries = 0; tries < 12; tries++){
    const x = rad + 8 + Math.random() * (w - 2 * rad - 16), y = top + rad + Math.random() * (h - top - 2 * rad - 12);
    if (MG.bubbles.some(b => !b.gone && Math.hypot(b.x - x, b.y - y) < b.r + rad + 6)) continue;
    MG.bubbles.push({x, y, r:rad, res:good ? MG.res : others[Math.floor(Math.random() * others.length)], good,
      ang:Math.random() * Math.PI * 2, turn:.3 + Math.random() * .5, t:0, life:2 + Math.random() * 1.1, ph:Math.random() * 6, gone:false});
    return;
  }
}
/* 방울 투명도: 천천히 나타났다가 사라져요 */
const mgAlpha = b => Math.min(1, b.t / .3, Math.max(0, (b.life - b.t) / .5));

/* ---------- 게임 루프 ---------- */
function mgLoop(ts){
  if (!MG) return;
  const cv = $('#mgc');
  if (S.sheet?.type !== 'mine' || !cv){ mgClose(); return; }
  const dt = Math.min(.05, MG.last ? (ts - MG.last) / 1000 : 0); MG.last = ts;
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!w || !h){ requestAnimationFrame(mgLoop); return; }
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)){ cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  if (MG.size !== w + 'x' + h){ MG.size = w + 'x' + h; MG.bg = mgScene(w, h, dpr); }
  const live = MG.phase === 'play' && !S.game?.paused;
  if (live){
    MG.time += dt;
    if (MG.time >= GATHER.sec){ MG.time = GATHER.sec; mgEnd('time'); }
    MG.spawn -= dt;
    if (MG.spawn <= 0 && MG.bubbles.filter(b => !b.gone).length < 7){ mgSpawn(w, h); MG.spawn = .45 + Math.random() * .3; }
    for (const b of MG.bubbles){
      // 방울이 이리저리 날아다녀요: 갑자기 방향을 틀고, 벽에 부딪히면 튕겨요. 시간이 갈수록 빨라져요
      b.t += dt; b.turn -= dt;
      if (b.turn <= 0){ b.ang += (Math.random() < .5 ? -1 : 1) * (.8 + Math.random() * 1.6); b.turn = .35 + Math.random() * .6; }
      const sp = w * GATHER.speed * (1 + .6 * MG.time / GATHER.sec) * (b.good ? 1.2 : 1) * (.8 + .4 * Math.sin(b.t * 5 + b.ph) ** 2);
      b.x += Math.cos(b.ang) * sp * dt; b.y += Math.sin(b.ang) * sp * dt;
      if (b.x < b.r || b.x > w - b.r){ b.ang = Math.PI - b.ang; b.x = Math.max(b.r, Math.min(w - b.r, b.x)); }
      if (b.y < 58 + b.r || b.y > h - b.r){ b.ang = -b.ang; b.y = Math.max(58 + b.r, Math.min(h - b.r, b.y)); }
      if (b.t >= b.life) b.gone = true;
    }
    MG.bubbles = MG.bubbles.filter(b => !b.gone);
  }
  if (MG.phase === 'done' || MG.phase === 'intro') MG.bubbles = [];
  for (const f of MG.fx){ f.t += dt; if (f.kind === 'drop'){ f.x += f.vx * dt; f.y += f.vy * dt; } }
  MG.fx = MG.fx.filter(f => f.t < (f.kind === 'drop' ? .35 : .9));
  MG.shake = Math.max(0, MG.shake - dt);

  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sx = MG.shake ? Math.sin(ts / 22) * 6 * (MG.shake / .35) : 0;
  g.clearRect(0, 0, w, h); g.save(); g.translate(sx, 0);
  g.drawImage(MG.bg, 0, 0, w, h);
  for (const b of MG.bubbles) mgBubble(g, b, ts / 1000);
  for (const f of MG.fx){
    if (f.kind === 'drop'){ g.globalAlpha = 1 - f.t / .35; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(f.x, f.y, 4, 0, Math.PI * 2); g.fill(); }
    else { g.globalAlpha = 1 - f.t / .9; g.font = '22px Jua, "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#fffaee'; g.strokeText(f.text, f.x, f.y - f.t * 50); g.fillStyle = f.color; g.fillText(f.text, f.x, f.y - f.t * 50); }
  }
  g.globalAlpha = 1; g.restore();
  mgHud(g, w);
  requestAnimationFrame(mgLoop);
}
function mgBubble(g, b, t){
  const a = mgAlpha(b), s = .6 + .4 * Math.min(1, b.t / .3), r = b.r * s * (1 + Math.sin(t * 3 + b.ph) * .03);
  g.save(); g.globalAlpha = a;
  const grd = g.createRadialGradient(b.x - r * .35, b.y - r * .4, r * .1, b.x, b.y, r);
  grd.addColorStop(0, 'rgba(255,255,255,.55)'); grd.addColorStop(.55, 'rgba(255,255,255,.18)'); grd.addColorStop(.85, 'rgba(190,225,255,.35)'); grd.addColorStop(1, 'rgba(255,190,240,.55)');
  g.fillStyle = grd; g.beginPath(); g.arc(b.x, b.y, r, 0, Math.PI * 2); g.fill();
  g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke();
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(120,170,230,.45)'; g.beginPath(); g.arc(b.x, b.y, r - 3, .2, 2.4); g.stroke();
  emoji(g, RES[b.res][1], b.x, b.y + 2, r * 1.02);
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(b.x - r * .42, b.y - r * .45, r * .2, r * .11, -.7, 0, Math.PI * 2); g.fill();
  g.restore();
}
function mgHud(g, w){
  const pill = (x, y, wd, text, color = '#4b3424') => {
    g.fillStyle = 'rgba(255,250,238,.94)'; roundRect(g, x, y, wd, 36, 18); g.fill();
    g.strokeStyle = '#e3cfa2'; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = color; g.font = '19px Jua, "Noto Sans KR", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + wd / 2, y + 19);
  };
  const [nm, ic] = RES[MG.res], left = Math.max(0, Math.ceil(GATHER.sec - MG.time));
  pill(10, 10, 104, '♥'.repeat(Math.max(0, MG.lives)) + '♡'.repeat(Math.max(0, GATHER.lives - MG.lives)), '#d23a26');
  if (w > 380) pill(w / 2 - 70, 10, 140, `${ic} ${nm}만!`);
  pill(w - 168, 10, 76, `⏱ ${left}초`, left <= 5 && MG.phase === 'play' ? '#d23a26' : '#4b3424');
  pill(w - 86, 10, 76, `${ic} ${MG.caught}/${GATHER.max}`, '#2f8a3a');
}

/* ---------- 나라별 풍경 (한 번만 그려 둬요) ---------- */
function mgScene(w, h, dpr){
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const th = MG_THEME[MG.nation] || MG_THEME.field, R = rng(NI[MG.nation].idx * 31 + MG.spot * 7 + 5);
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, th.sky[0]); sky.addColorStop(1, th.sky[1]);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const hill = (y0, amp, color, k) => { g.fillStyle = color; g.beginPath(); g.moveTo(0, h); g.lineTo(0, y0); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 - Math.sin(x / w * Math.PI * k + R() * .2) * amp); g.lineTo(w, h); g.closePath(); g.fill(); };
  const sun = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const cloud = (x, y, s) => { g.fillStyle = 'rgba(255,255,255,.85)'; for (const [dx, dy, rr] of [[0, 0, 16], [16, -6, 20], [34, 0, 15], [17, 6, 16]]){ g.beginPath(); g.arc(x + dx * s, y + dy * s, rr * s, 0, Math.PI * 2); g.fill(); } };
  const d = th.deco;
  if (d === 'wheat'){
    sun(w * .82, h * .2, 30, '#ffe066'); cloud(w * .15, h * .18, 1); cloud(w * .5, h * .12, .8);
    hill(h * .55, 18, th.far, 2); hill(h * .7, 10, th.near, 3);
    g.strokeStyle = '#c99a1c'; g.lineWidth = 2;
    for (let i = 0; i < 70; i++){ const x = R() * w, y = h * .72 + R() * h * .28; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y - 20); g.stroke(); g.fillStyle = '#f2c94c'; g.beginPath(); g.ellipse(x + 3, y - 22, 3, 6, .2, 0, Math.PI * 2); g.fill(); }
  } else if (d === 'sea'){
    sun(w * .85, h * .18, 26, '#fff2a8'); cloud(w * .2, h * .15, .9);
    g.fillStyle = th.far; g.fillRect(0, h * .45, w, h * .4);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2.5;
    for (let i = 0; i < 26; i++){ const x = R() * w, y = h * .48 + R() * h * .32; g.beginPath(); g.moveTo(x - 10, y); g.quadraticCurveTo(x, y - 6, x + 10, y); g.stroke(); }
    hill(h * .86, 6, th.near, 2);
    g.fillStyle = '#a16f3f'; g.fillRect(w * .62, h * .7, w * .3, 10); for (let k = 0; k < 4; k++) g.fillRect(w * .64 + k * w * .08, h * .7, 6, h * .14);
  } else if (d === 'mine'){
    cloud(w * .7, h * .16, 1);
    g.fillStyle = '#8a7f74'; g.beginPath(); g.moveTo(-20, h * .7); g.lineTo(w * .25, h * .2); g.lineTo(w * .55, h * .7); g.fill();
    g.fillStyle = th.far; g.beginPath(); g.moveTo(w * .35, h * .75); g.lineTo(w * .7, h * .15); g.lineTo(w + 20, h * .75); g.fill();
    g.fillStyle = '#fffaee'; g.beginPath(); g.moveTo(w * .66, h * .22); g.lineTo(w * .7, h * .15); g.lineTo(w * .74, h * .22); g.fill();
    hill(h * .72, 8, th.near, 2);
    g.fillStyle = '#3d3027'; g.beginPath(); g.arc(w * .5, h * .86, h * .12, Math.PI, 0); g.lineTo(w * .5 + h * .12, h * .86); g.fill();
    g.strokeStyle = '#8a5a35'; g.lineWidth = 6; g.beginPath(); g.moveTo(w * .5 - h * .13, h * .87); g.lineTo(w * .5 - h * .13, h * .73); g.lineTo(w * .5 + h * .13, h * .73); g.lineTo(w * .5 + h * .13, h * .87); g.stroke();
    for (let i = 0; i < 10; i++){ g.fillStyle = '#9d9184'; g.beginPath(); g.ellipse(R() * w, h * .8 + R() * h * .18, 12 + R() * 10, 7 + R() * 5, 0, 0, Math.PI * 2); g.fill(); }
  } else if (d === 'desert'){
    sun(w * .2, h * .2, 36, '#ffdf6b');
    hill(h * .55, 22, th.far, 1.5); hill(h * .72, 14, th.near, 2.5);
    const dx = w * .78, dy = h * .72; g.strokeStyle = '#5a3a28'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(dx - 26, dy); g.lineTo(dx, dy - 90); g.lineTo(dx + 26, dy); g.moveTo(dx - 18, dy - 30); g.lineTo(dx + 18, dy - 30); g.moveTo(dx - 11, dy - 58); g.lineTo(dx + 11, dy - 58); g.stroke();
    for (let i = 0; i < 4; i++){ const x = R() * w * .6, y = h * .8 + R() * h * .15; g.fillStyle = '#5aa55a'; roundRect(g, x - 5, y - 26, 10, 28, 5); g.fill(); }
  } else if (d === 'trees'){
    cloud(w * .6, h * .14, 1);
    hill(h * .5, 16, '#6db06a', 2);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++){
      const x = (i + R() * .6) * w / 8, y = h * (.55 + row * .15), s = 26 + row * 8;
      g.fillStyle = '#7a4f2e'; g.fillRect(x - 3, y - 6, 6, 12);
      g.fillStyle = ['#3f8a4f', '#4a9b58', '#58ab63'][row]; g.beginPath(); g.moveTo(x - s * .6, y - 4); g.lineTo(x, y - s * 1.6); g.lineTo(x + s * .6, y - 4); g.fill();
    }
  } else {
    for (let i = 0; i < 9; i++){
      const bw = w / 9, x = i * bw, bh = h * (.25 + R() * .3);
      g.fillStyle = th.far; g.fillRect(x + 2, h * .75 - bh, bw - 4, bh);
      g.fillStyle = 'rgba(255,240,150,.85)'; for (let yy = h * .75 - bh + 10; yy < h * .72; yy += 16) for (let xx = x + 8; xx < x + bw - 10; xx += 14) if (R() < .6) g.fillRect(xx, yy, 6, 8);
    }
    g.fillStyle = th.near; g.fillRect(0, h * .75, w, h * .25);
    g.strokeStyle = 'rgba(106,85,214,.35)'; g.lineWidth = 2; for (let x = 0; x < w; x += 30){ g.beginPath(); g.moveTo(x, h * .75); g.lineTo(x - 40, h); g.stroke(); }
  }
  return c;
}
