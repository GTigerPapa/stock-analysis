/* 한눈에 보기 맨 위: 린치 지도 (가로 = 린치 지표, 세로 = 적정가 대비)
   점에 마우스 → 강조 + 툴팁, 누르면 종목 상세. app.js 의 state / fmt / $ / openDetail 사용 */
(function () {
  const CAT = { 0: ["분류 불가", "#b8bcc2"], 1: ["저성장주", "#8f98a3"], 2: ["대형우량주", "#2f6f6a"], 3: ["고성장주", "#2e9e5b"],
    4: ["경기순환주", "#d08a2e"], 5: ["회생주", "#7b61c9"], 6: ["자산주", "#3b82c4"] };
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const L = { liquid: true, only: null };  // only = 범례에서 고른 분류 하나만 보기 (null = 전체)
  try { Object.assign(L, JSON.parse(localStorage.getItem("lmap.v1") || "{}")); } catch (e) { /* 무시 */ }
  const save = () => { try { localStorage.setItem("lmap.v1", JSON.stringify(L)); } catch (e) { /* 무시 */ } };
  let tip;
  const XMAX = 10, YMIN = -100, YMAX = 150;  // 가로는 제곱근 눈금(0~3 구간을 넓게), 범위 밖 값은 가장자리에 빈 원으로
  const SX = Math.sqrt(XMAX);
  // 확대 상태: 보이는 범위 (가로는 제곱근 단위). null = 전체
  let V = null, geo = null, drag = null, panned = false, raf = 0;
  const view = () => V || { x0: 0, x1: SX, y0: YMIN, y1: YMAX };
  const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
  function setView(x0, x1, y0, y1) {
    const w = Math.min(SX, Math.max(0.15, x1 - x0)), h = Math.min(YMAX - YMIN, Math.max(8, y1 - y0));
    x0 = Math.max(0, Math.min(SX - w, x0)); y0 = Math.max(YMIN, Math.min(YMAX - h, y0));
    V = (w >= SX - 1e-6 && h >= YMAX - YMIN - 1e-6) ? null : { x0, x1: x0 + w, y0, y1: y0 + h };
  }

  function showTip(e, r) {
    const z = r.lynch_zone ? `<span class="badge ${r.lynch_zone_n > 0 ? "st-good" : r.lynch_zone_n < 0 ? "st-bad" : "st-na"}">${esc(r.lynch_zone)}</span>` : "";
    tip.innerHTML = `<b>${esc(r.name)}</b> <span class="mut">${r.code} · ${esc(r.sector_name || "–")}</span>
      <div><span class="lm-cat" style="background:${CAT[r.lynch_cat_n ?? 0][1]}"></span>${esc(r.lynch_cat || "–")} ${z}</div>
      <div>현재가 <b>${fmt.n(r.close)}</b> <b class="${fmt.cls(r.ret_1d)}">${fmt.pct(r.ret_1d)}</b> <span class="mut">전일 종가 대비</span></div>
      <div>린치 지표 <b>${r.lynch_ratio == null ? "–" : r.lynch_ratio.toFixed(2)}</b> · 적정가 대비 <b>${fmt.pct(r.lynch_gap, 0)}</b></div>
      <div>이익 성장 <b>${fmt.pct(r.lynch_g, 0)}</b>/년 · 예상 PER <b>${fmt.n(r.lynch_per, 1)}</b></div>
      <div>시총 <b>${fmt.won(r.marcap)}</b> · 20일 거래대금 <b>${fmt.won(r.amount_avg20)}</b></div>`;
    tip.style.display = "block";
    const x = e.clientX, y = e.clientY;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x + 14)) + "px";
    tip.style.top = (y + tip.offsetHeight + 20 > innerHeight ? y - tip.offsetHeight - 12 : y + 14) + "px";
  }
  const hideTip = () => { if (tip) tip.style.display = "none"; };

  function render() {
    const el = $("#lynchMap");
    if (!el || !state.universe) return;
    const holds = new Set((state.latest.watchlist || []).map(w => w.code));
    const all = state.universe.filter(r => (!L.liquid || (r.amount_avg20 || 0) >= 1e9));
    const base = all.filter(r => r.lynch_ratio != null && r.lynch_gap != null);
    const used = [...new Set(base.map(r => r.lynch_cat_n ?? 0))].sort();
    if (L.only != null && !used.includes(L.only)) L.only = null;
    let rows = L.only == null ? base : base.filter(r => (r.lynch_cat_n ?? 0) === L.only);
    const W = Math.max(320, el.clientWidth), H = Math.round(Math.max(340, Math.min(560, W * 0.55)));
    const m = { l: 62, r: 14, t: 14, b: 40 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
    const xmax = XMAX, cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const vw = view();
    const X = v => m.l + (Math.sqrt(cl(v, 0, xmax)) - vw.x0) / (vw.x1 - vw.x0) * iw;
    const Y = v => m.t + (1 - (cl(v, YMIN, YMAX) - vw.y0) / (vw.y1 - vw.y0)) * ih;
    geo = { W, H, m, iw, ih };
    const mc = rows.map(r => r.marcap || 0).sort((a, b) => a - b);
    const R = r => Math.max(2.2, Math.min(W < 600 ? 9 : 14, Math.sqrt((r.marcap || 0) / 1e11) * (W < 600 ? 1.1 : 1.6)));
    rows = rows.slice().sort((a, b) => (b.marcap || 0) - (a.marcap || 0));  // 큰 점 먼저 → 작은 점이 위
    // 눈금: 확대하면 보이는 범위에 맞춰 촘촘하게
    const inX = v => Math.sqrt(v) >= vw.x0 - 1e-9 && Math.sqrt(v) <= vw.x1 + 1e-9;
    const xt = [];
    (V ? [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 7, 8, 10] : [0, 0.5, 1, 1.5, 2, 3, 5, 10])
      .filter(inX).forEach(v => { if (!xt.length || X(v) - X(xt[xt.length - 1]) >= 34) xt.push(v); });
    let yt = [-50, -35, -20, 0, 20, 50, 100, 150];
    if (V) {
      const span = vw.y1 - vw.y0, st = [2, 5, 10, 20, 25, 50].find(s => span / s <= 8) || 50;
      yt = []; for (let v = Math.ceil(vw.y0 / st) * st; v <= vw.y1; v += st) yt.push(v);
    }
    const ref = (v, axis) => axis === "x"
      ? `<line x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${m.t + ih}" class="${v === 1 ? "lm-main" : "m-grid"}"/>`
      : `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "lm-main" : "m-grid"}"/>`;
    // 라벨: 보유 종목 + '싸고 성장' 구역의 대형주 몇 개
    const placed = [];
    const hit = b => placed.some(q => b.x < q.x + q.w && b.x + b.w > q.x && b.y < q.y + q.h && b.y + b.h > q.y);
    const place = (r, cls, fs) => {
      const w = String(r.name).length * fs * 0.98, cx = X(r.lynch_ratio), cy = Y(r.lynch_gap), rr = R(r);
      for (const [dx, dy] of [[rr + 4, -rr - 2], [rr + 4, rr + fs], [-w - rr - 4, -rr - 2], [-w - rr - 4, rr + fs]]) {
        const x = cl(cx + dx, m.l + 2, W - m.r - w), y = cl(cy + dy, m.t + fs, m.t + ih - 2), b = { x, y: y - fs, w, h: fs + 2 };
        if (!hit(b)) { placed.push(b); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}">${esc(r.name)}</text>`; }
      }
      return "";
    };
    const holdRows = rows.filter(r => holds.has(r.code));
    const good = rows.filter(r => !holds.has(r.code) && r.lynch_ratio >= 1.5 && r.lynch_gap <= -20).slice(0, W < 600 ? 5 : 10);
    let labels = holdRows.map(r => `<circle cx="${X(r.lynch_ratio)}" cy="${Y(r.lynch_gap)}" r="${R(r) + 5}" class="m-hold"/>`).join("");
    labels += holdRows.map(r => place(r, "m-hlabel", 12)).join("") + good.map(r => place(r, "m-label", 10.5)).join("");
    const gx = Math.max(m.l, X(1.5)), gy = Math.max(m.t, Y(-20)), bx = Math.min(m.l + iw, X(1)), by = Math.min(m.t + ih, Y(20));
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="m-svg" role="img" aria-label="린치 지표와 적정가 대비 산점도">
      <defs><clipPath id="lmclip"><rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}"/></clipPath></defs>
      <rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" class="lm-bg"/>
      <g clip-path="url(#lmclip)">
      ${m.l + iw - gx > 0 && m.t + ih - gy > 0 ? `<rect x="${gx}" y="${gy}" width="${m.l + iw - gx}" height="${m.t + ih - gy}" class="lm-good"/>` : ""}
      ${bx - m.l > 0 && by - m.t > 0 ? `<rect x="${m.l}" y="${m.t}" width="${bx - m.l}" height="${by - m.t}" class="lm-bad"/>` : ""}
      </g>
      ${xt.map(v => ref(v, "x") + `<text x="${X(v)}" y="${H - 22}" class="m-tick" text-anchor="middle">${v}</text>`).join("")}
      ${yt.map(v => ref(v, "y") + `<text x="${m.l - 6}" y="${Y(v) + 4}" class="m-tick" text-anchor="end">${v > 0 ? "+" : ""}${v}%</text>`).join("")}
      <text x="${m.l + iw / 2}" y="${H - 4}" class="m-axis" text-anchor="middle">린치 지표 → (오른쪽일수록 성장·배당에 비해 쌈, 1 = 적정 · 제곱근 눈금)</text>
      <text transform="translate(12 ${m.t + ih / 2}) rotate(-90)" class="m-axis" text-anchor="middle">적정가 대비 (아래일수록 쌈)</text>
      <text x="${m.l + iw - 6}" y="${m.t + ih - 8}" class="m-zlabel" text-anchor="end">싸고 성장 (지표 1.5↑ · 적정가 −20%↓)</text>
      <text x="${m.l + 6}" y="${m.t + 16}" class="m-zlabel">성장에 비해 비쌈</text>
      <g class="m-dots lm-dots" clip-path="url(#lmclip)">${rows.map((r, i) => `<circle data-i="${i}" cx="${X(r.lynch_ratio).toFixed(1)}" cy="${Y(r.lynch_gap).toFixed(1)}" r="${R(r).toFixed(1)}" fill="${CAT[r.lynch_cat_n ?? 0][1]}"${r.lynch_ratio > xmax || r.lynch_ratio < 0 || r.lynch_gap > YMAX || r.lynch_gap < YMIN ? ` class="lm-clip" stroke="${CAT[r.lynch_cat_n ?? 0][1]}"` : ""}/>`).join("")}</g>
      <g clip-path="url(#lmclip)">${labels}</g>
      <g class="lm-hi" pointer-events="none"></g>
      <text x="${m.l + iw - 6}" y="${m.t + 14}" class="m-tick" text-anchor="end">${V ? "확대 중 · 더블클릭하면 전체 보기" : "휠: 확대/축소 · 끌기: 이동"}</text>
    </svg>`;
    bindZoom(el);
    el.querySelectorAll(".lm-dots circle").forEach(c => {
      const r = rows[+c.dataset.i], r0 = c.getAttribute("r");
      // 강조는 맨 위 별도 층에 겹쳐 그린다 (점 자체를 옮기면 클릭이 끊김)
      c.addEventListener("mouseenter", () => { el.querySelector(".lm-hi").innerHTML = `<circle cx="${c.getAttribute("cx")}" cy="${c.getAttribute("cy")}" r="${(+r0 + 3).toFixed(1)}" fill="${c.getAttribute("fill")}" class="lm-hic"/>`; });
      c.addEventListener("mousemove", e => showTip(e, r));
      c.addEventListener("mouseleave", () => { el.querySelector(".lm-hi").innerHTML = ""; hideTip(); });
      c.addEventListener("click", () => { hideTip(); openDetail(r.code); });
    });
    const noGap = all.filter(r => r.lynch_ratio != null && r.lynch_gap == null).length;
    const cnt = c => base.filter(r => (r.lynch_cat_n ?? 0) === c).length;
    $("#lynchLegend").innerHTML = used.map(c => `<span class="lm-lg${L.only == null || L.only === c ? "" : " off"}${L.only === c ? " on" : ""}" data-c="${c}" title="누르면 ${CAT[c][0]}만 보기 · 다시 누르면 전체"><i style="background:${CAT[c][1]}"></i>${CAT[c][0]} ${cnt(c)}</span>`).join("")
      + (L.only != null ? `<span class="lm-lg lm-all" data-c="all">전체 보기</span>` : "")
      + `<span>점 크기 = 시가총액</span><span><i class="ring"></i>보유 종목</span>`
      + `<span class="mut">${rows.length}종목 표시 · 이익 감소·성장률 5% 미만 등으로 적정가가 없는 ${noGap}종목은 제외 · 빈 원 = 축 범위(지표 10, 적정가 +150%) 밖이라 가장자리에 표시</span>`;
    // 모바일에서 누르기 쉬운 목록: 싸고 성장 구역
    $("#lynchLegend").querySelectorAll(".lm-lg").forEach(sp => sp.onclick = () => {
      const c = sp.dataset.c === "all" ? null : +sp.dataset.c;
      L.only = c == null || L.only === c ? null : c; save(); hideTip(); render();
    });
    const list = rows.filter(r => r.lynch_ratio >= 1.5 && r.lynch_gap <= -20).sort((a, b) => b.lynch_ratio - a.lynch_ratio).slice(0, 15);
    $("#lynchList").innerHTML = list.length ? `<div class="cg-h">싸고 성장 구역 (${list.length}) <span class="mut">린치 지표 높은 순 · 컨센서스가 낡았을 수 있으니 확인 필요</span></div>
      <div class="ol">${list.map(r => `<button data-code="${r.code}"><span>${esc(r.name)}</span><span><b>${r.lynch_ratio.toFixed(2)}</b></span><span class="${r.lynch_gap < 0 ? "fl-up" : "fl-dn"}">${fmt.pct(r.lynch_gap, 0)}</span><span class="mut small">${esc(r.lynch_cat || "")}</span></button>`).join("")}</div>` : "";
    $("#lynchList").querySelectorAll("button").forEach(b => b.onclick = () => openDetail(b.dataset.code));
    const cb = $("#lmLiquid"); if (cb) { cb.checked = L.liquid; cb.onchange = e => { L.liquid = e.target.checked; save(); render(); }; }
  }

  // ---- 확대/축소: 휠(커서 위치 기준), 끌어서 이동, 더블클릭으로 전체 보기 ----
  function toData(svg, e) {
    const b = svg.getBoundingClientRect(), { W, H, m, iw, ih } = geo, vw = view();
    const px = (e.clientX - b.left) * W / b.width, py = (e.clientY - b.top) * H / b.height;
    const fx = (px - m.l) / iw, fy = 1 - (py - m.t) / ih;
    return { fx, fy, inside: fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1, vw };
  }
  function bindZoom(el) {
    const svg = el.querySelector("svg"); if (!svg) return;
    svg.style.touchAction = V ? "none" : "pan-y";
    svg.addEventListener("wheel", e => {
      const d = toData(svg, e); if (!d.inside) return;
      const k = e.deltaY < 0 ? 0.8 : 1.25;
      if (k > 1 && !V) return;  // 이미 전체 보기에서 휠을 내리면 페이지가 그대로 스크롤되게
      e.preventDefault(); hideTip();
      const { vw, fx, fy } = d, cx = vw.x0 + fx * (vw.x1 - vw.x0), cy = vw.y0 + fy * (vw.y1 - vw.y0);
      const nw = (vw.x1 - vw.x0) * k, nh = (vw.y1 - vw.y0) * k;
      setView(cx - fx * nw, cx - fx * nw + nw, cy - fy * nh, cy - fy * nh + nh); later();
    }, { passive: false });
    svg.addEventListener("pointerdown", e => {
      if (!V || e.button) return;  // 확대했을 때만 끌어서 이동
      drag = { x: e.clientX, y: e.clientY, v: { ...V }, b: svg.getBoundingClientRect() }; panned = false;
    });
    svg.addEventListener("dblclick", e => { e.preventDefault(); V = null; hideTip(); render(); });
    svg.addEventListener("click", e => { if (panned) { e.stopPropagation(); e.preventDefault(); panned = false; } }, true);
  }
  addEventListener("pointermove", e => {
    if (!drag || !geo) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!panned && Math.hypot(dx, dy) < 4) return;
    panned = true; hideTip();
    const { W, H, iw, ih } = geo, v = drag.v;
    const ux = dx * W / drag.b.width / iw * (v.x1 - v.x0), uy = dy * H / drag.b.height / ih * (v.y1 - v.y0);
    setView(v.x0 - ux, v.x1 - ux, v.y0 + uy, v.y1 + uy); later();
  });
  addEventListener("pointerup", () => { drag = null; setTimeout(() => { panned = false; }, 0); });

  const _r = window.renderMap;
  window.renderMap = function () { if (_r) _r(); if ($("#tab-map")?.classList.contains("on")) render(); };
  const mk = () => { if (!tip) { tip = document.createElement("div"); tip.className = "m-tip"; document.body.appendChild(tip); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mk); else mk();
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if ($("#tab-map")?.classList.contains("on")) render(); }, 200); });
})();
