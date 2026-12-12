/* 종목 상세 drawer (전 종목). app.js 의 state / fmt / $ / verdict / featureGrid / loadPos 를 사용하고
   openDetail · loadStock 을 이 파일의 구현으로 교체한다. */
(function () {
  const CACHE = {};
  let SERIES = null;
  let charts = [];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const isDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
  const UP = "#d1453b", DN = "#2f6fe0";
  const UPa = a => `rgba(209,69,59,${a})`, DNa = a => `rgba(47,111,224,${a})`;
  const FR = () => css("--frgn") || "#2dd4bf", IN = () => css("--inst") || "#fbbf24";
  const rgba = (hex, a) => { const h = hex.replace("#", ""); const n = parseInt(h.length === 3 ? h.split("").map(c => c + c).join("") : h, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };

  window.loadStock = async function (code) {
    if (CACHE[code]) return CACHE[code];
    const r = await fetch(`data/stock/${code}.json`, { cache: "no-store" });
    if (!r.ok) throw new Error("no detail");
    const j = await r.json();
    j.prices = j.d; // 보유 탭 스파크라인 호환
    return CACHE[code] = j;
  };
  async function loadSeries() {
    if (SERIES) return SERIES;
    try { const r = await fetch("data/series.json", { cache: "no-store" }); SERIES = r.ok ? await r.json() : {}; } catch (e) { SERIES = {}; }
    return SERIES;
  }

  // ---------- 공통 계산 ----------
  const sma = (a, n) => a.map((_, i) => i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((s, v) => s + v, 0) / n);
  function stages(close) {
    const m150 = sma(close, 150), out = []; let prev = 1;
    for (let i = 0; i < close.length; i++) {
      if (m150[i] == null || m150[i - 20] == null) { out.push(null); continue; }
      const up = m150[i] > m150[i - 20];
      let s;
      if (close[i] > m150[i] && up) s = 2; else if (close[i] < m150[i] && !up) s = 4; else s = (prev === 4 || prev === 1) ? 1 : 3;
      out.push(s); prev = s;
    }
    return out;
  }
  const STAGE = { 1: ["1단계 바닥", "rgba(140,150,165,.13)"], 2: ["2단계 상승", "rgba(47,140,120,.16)"], 3: ["3단계 천장", "rgba(214,160,60,.16)"], 4: ["4단계 하락", "rgba(209,69,59,.12)"] };

  // ---------- drawer ----------
  window.openDetail = async function (code, o) {
    const back = o && o.back ? `<button class="back-btn" id="backBtn">← ${esc(o.back)}</button>` : "";
    const bindBack = () => { const b = $("#backBtn"); if (b) b.onclick = () => window.openSector(o.back); };
    const u = state.universe.find(r => r.code === code) || {};
    $("#detail").classList.add("on"); $("#scrim").classList.add("on"); $("#detail").setAttribute("aria-hidden", "false");
    const body = $("#detailBody");
    body.innerHTML = `${back}<div class="dh"><div class="meta">${code}</div><h2>${esc(u.name || "")}</h2><div class="empty">불러오는 중…</div></div>`; bindBack();
    let d;
    try { d = await window.loadStock(code); } catch (e) {
      body.innerHTML = `${back}<div class="dh"><h2>${esc(u.name || code)}</h2><p class="hint">상세 데이터가 아직 없습니다. 다음 일일 실행에서 생성됩니다.</p></div>${featureGrid(u)}`; bindBack();
      return;
    }
    await loadSeries();
    const f = d.f || {};
    const closes = d.d.map(r => r[4]);
    const st = stages(closes), curStage = st[st.length - 1];
    const dart = `https://dart.fss.or.kr/dsab007/main.do?option=corp&textCrpNm=${encodeURIComponent(d.name)}`;
    const naverUrl = `https://m.stock.naver.com/domestic/stock/${code}/total`;
    body.innerHTML = `${back}
      ${d.sector_name ? `<div class="sec-banner"><b>${esc(d.sector_name)}</b> ${esc(d.sector_desc || "")}</div>` : ""}
      <div class="dh"><div class="meta">${code} · ${esc(d.market || "")} · 시총 ${fmt.won(f.marcap)}</div><h2>${esc(d.name)}
        ${curStage ? `<span class="stage-badge s${curStage}">${STAGE[curStage][0]}</span>` : ""}</h2>
        <div class="px">${fmt.n(f.close)}<small class="${fmt.cls(f.ret_1d)}">${fmt.pct(f.ret_1d)}</small>${f.nxt_close && f.nxt_close !== f.close ? `<small class="mut">NXT ${fmt.n(f.nxt_close)} (${fmt.pct(f.nxt_gap, 2)})</small>` : ""}</div></div>
      <div class="sec ly-head"><h4>린치 요약 <span class="seg mini" id="lyhSeg"><button data-v="126">6개월</button><button data-v="250" class="on">1년</button><button data-v="9999">전체</button></span>
        <span class="mut">선 = 실적 기준 과거 추이(주 1점) · ● = 매일 기록한 현재 방식 값(컨센서스 반영)</span></h4><div id="lyTop"></div><div id="lyHist" class="svgbox"></div></div>
      <div class="desc">${d.desc ? esc(d.desc) : `<span class="mut">종목 설명이 아직 수집되지 않았습니다(주 1회 갱신).</span>`}
        <div class="links"><a href="${dart}" target="_blank" rel="noopener">DART 공시·사업보고서 ↗</a><a href="${naverUrl}" target="_blank" rel="noopener">네이버 증권 ↗</a></div></div>
      ${verdict(f)}

      <div class="sec"><h4>가격 · 추세 단계 <span class="mut">배경 = Weinstein 단계(150일선 기준) · 아래 거래량 = 빨강 상승일(매수 우위) / 파랑 하락일(매도 우위)</span></h4>
        <div class="chart tall" id="chPx"></div><div class="chart vol" id="chVol"></div>
        <div class="legend"><span><i style="background:#e0a100"></i>MA20</span><span><i style="background:#2f8c78"></i>MA60</span><span><i style="background:#8b5cf6"></i>MA120</span><span><i style="background:#8a94a3"></i>MA200</span>
          ${[1, 2, 3, 4].map(s => `<span><i class="sw" style="background:${STAGE[s][1].replace(/[\d.]+\)$/, ".7)")}"></i>${STAGE[s][0]}</span>`).join("")}</div></div>

      <div class="sec"><h4><span class="c-frgn">외국인</span>·<span class="c-inst">기관</span> 일별 순매수 <span class="mut">0선 위 = 순매수, 아래 = 순매도 (천 주) · 극단값 상위 2%는 축 밖으로 잘림</span>
        <label class="chk inline"><input type="checkbox" id="flowSmooth"> 5일 평균</label></h4>
        <div class="chart mid" id="chFlow"></div>
        <div class="legend"><span><i style="background:${FR()}"></i>외국인</span><span><i style="background:${IN()}"></i>기관</span></div>
        <div class="flow-sum" id="flowSum"></div></div>

      <div class="sec"><h4>거래량 배수 <span class="mut">그날 거래량 ÷ 20·60·120일 평균 (로그 축, 1x = 평소)</span>
        <label class="chk inline"><input type="checkbox" id="vrSmooth"> 5일 평활</label></h4>
        <div class="chart mid" id="chVr"></div>
        <div class="legend"><span><i style="background:#e0a100"></i>÷20일 평균</span><span><i style="background:#2f8c78"></i>÷60일 평균</span><span><i style="background:#8b5cf6"></i>÷120일 평균</span></div></div>

      <div class="grid2">
        <div class="sec"><h4>매물대 <span class="mut">최근 1년 가격대별 거래량</span></h4><div id="vp" class="svgbox"></div></div>
        <div class="sec"><h4>상대강도 <span class="mut">기간 시작 = 100</span>
          <span class="seg mini" id="rsSeg">${[["63", "3M"], ["126", "6M"], ["250", "1Y"], ["500", "2Y"]].map(([v, l]) => `<button data-v="${v}" class="${v === "250" ? "on" : ""}">${l}</button>`).join("")}</span></h4>
          <div class="chart sm2" id="chRs"></div><div class="legend" id="rsLegend"></div></div>
      </div>

      <div class="sec"><h4>업종 내 위치 <span class="mut">회색 = 같은 업종 종목 · ◆ = 업종 평균 · ● = 이 종목 · 오른쪽일수록 업종 내 상위</span></h4><div id="peer" class="svgbox"></div></div>

      <div class="sec"><h4>실적 <span class="seg mini" id="finSeg"><button data-v="fq" class="on">분기</button><button data-v="fa">연간</button></span>
        <span class="mut">억원 · 점선 = 컨센서스</span></h4><div id="finChart" class="svgbox"></div><div id="finTbl"></div></div>

      <div class="sec"><h4>린치 스토리 카드 <span class="mut">숫자로 자동 작성한 초안 · 사업 내용과 경쟁력 판단은 직접 확인</span></h4><div id="lynch"></div></div>

      <div class="sec"><h4>수급 캘린더 <span class="mut">하루 1칸 · 색 = 순매수 ÷ 20일 평균 거래량</span></h4><div id="cal" class="svgbox"></div></div>

      <div class="sec"><h4>지분 구성 추이 <span class="seg mini" id="ownSeg"><button data-v="float" class="on">유통주식 기준</button><button data-v="all">전체 기준</button></span>
        <span class="mut">국민연금·최대주주는 DART 5% 보고 기준 계단, 외국인은 주 1점</span></h4><div id="own" class="svgbox"></div></div>

      <div class="sec"><h4>월별 Trend <span class="mut">연초 첫 거래일 종가 대비 각 달 말 종가 · 연도별 선, 점 = 한 달</span></h4><div id="mon" class="svgbox"></div></div>

      <details class="sec"><summary>전체 지표 보기</summary>${featureGrid(f)}</details>`;

    bindBack();
    // 린치 요약·카드는 차트보다 먼저 그린다 (차트 오류가 나도 맨 위 요약은 보이도록)
    try {
      drawLynch(d);
      drawLynchTop(d, 250);
      $("#lyhSeg").querySelectorAll("button").forEach(b => b.onclick = () => {
        $("#lyhSeg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); drawLynchTop(d, +b.dataset.v);
      });
    } catch (e) { console.error("린치 요약", e); }
    drawMain(d, st);
    drawVolumeProfile(d);
    drawRS(d, 250);
    $("#rsSeg").querySelectorAll("button").forEach(b => b.onclick = () => {
      $("#rsSeg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); drawRS(d, +b.dataset.v);
    });
    drawPeers(d);
    drawFin(d, "fq");
    $("#finSeg").querySelectorAll("button").forEach(b => b.onclick = () => {
      $("#finSeg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); drawFin(d, b.dataset.v);
    });
    drawCalendar(d);
    drawOwnership(d, "float");
    $("#ownSeg").querySelectorAll("button").forEach(b => b.onclick = () => {
      $("#ownSeg").querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b)); drawOwnership(d, b.dataset.v);
    });
    drawMonthly(d);
  };

  // ---------- 가격 + 수급 + 거래량배수 (가로축 동기화) ----------
  function baseOpts() {
    const dark = isDark();
    return {
      layout: { background: { color: "transparent" }, textColor: dark ? "#9aa3ad" : "#6b7280", fontFamily: "inherit", fontSize: 11 },
      grid: { vertLines: { color: dark ? "#22272c" : "#f0efeb" }, horzLines: { color: dark ? "#22272c" : "#f0efeb" } },
      rightPriceScale: { borderVisible: false, minimumWidth: 74 },
      timeScale: { borderVisible: false, rightOffset: 0, fixLeftEdge: true, fixRightEdge: true, lockVisibleTimeRangeOnResize: true },
      crosshair: { mode: 0 }, handleScroll: true, handleScale: true, autoSize: true,
      localization: { locale: "ko-KR", priceFormatter: v => Math.round(v).toLocaleString("ko-KR") },
    };
  }
  function drawMain(d, st) {
    charts.forEach(c => { try { c.remove(); } catch (e) { /* 이미 정리됨 */ } }); charts = []; rsChart = null;
    const dates = d.d.map(r => r[0]), close = d.d.map(r => r[4]), vol = d.d.map(r => r[5]);
    const N = dates.length;
    // 가격
    const c1 = LightweightCharts.createChart($("#chPx"), baseOpts()); charts.push(c1);
    const bg = c1.addHistogramSeries({ priceScaleId: "bg", lastValueVisible: false, priceLineVisible: false });
    c1.priceScale("bg").applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
    bg.setData(dates.map((t, i) => st[i] ? { time: t, value: 1, color: STAGE[st[i]][1] } : { time: t }));
    const cs = c1.addCandlestickSeries({ upColor: UP, downColor: DN, borderVisible: false, wickUpColor: UP, wickDownColor: DN });
    cs.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.04 } });
    cs.setData(d.d.map(r => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] })));
    // 거래량: 별도 패널 (가격 축이 음수로 늘어나지 않게, 막대가 잘 보이게)
    const cV = LightweightCharts.createChart($("#chVol"), Object.assign(baseOpts(), {
      localization: { locale: "ko-KR", priceFormatter: v => v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? Math.round(v / 1e3) + "K" : Math.round(v) },
    })); charts.push(cV);
    const vs = cV.addHistogramSeries({ lastValueVisible: false, priceLineVisible: false });
    vs.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0 } });
    vs.setData(d.d.map((r, i) => ({ time: r[0], value: r[5], color: (i && r[4] < close[i - 1]) ? DNa(.75) : UPa(.75) })));
    [[20, "#e0a100"], [60, "#2f8c78"], [120, "#8b5cf6"], [200, "#8a94a3"]].forEach(([n, color]) => {
      const m = sma(close, n), s = c1.addLineSeries({ color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      s.setData(dates.map((t, i) => m[i] == null ? { time: t } : { time: t, value: m[i] }));
    });

    // 수급: 외국인·기관 일별 순매수를 한 축(같은 0선, 같은 눈금)에 겹친 라인
    const invMap = new Map((d.inv || []).map(r => [r[0], r]));
    const c2 = LightweightCharts.createChart($("#chFlow"), Object.assign(baseOpts(), {
      localization: { locale: "ko-KR", priceFormatter: v => (v > 0 ? "+" : "") + Math.round(v / 1000).toLocaleString("ko-KR") + "K" },
    })); charts.push(c2);
    const lineOpt = color => ({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 3 });
    const fS = c2.addLineSeries(lineOpt(FR())), iS = c2.addLineSeries(lineOpt(IN()));
    fS.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.06 } });
    const rawF = dates.map(t => { const r = invMap.get(t); return r && r[1] != null ? r[1] : null; });
    const rawI = dates.map(t => { const r = invMap.get(t); return r && r[2] != null ? r[2] : null; });
    const ma5 = a => a.map((_, i) => { const w = a.slice(Math.max(0, i - 4), i + 1).filter(x => x != null); return w.length === 5 ? w.reduce((s, x) => s + x, 0) / 5 : null; });
    const zc = isDark() ? "#5b636c" : "#b9b9b4";
    fS.createPriceLine({ price: 0, color: zc, lineWidth: 1, lineStyle: 0, axisLabelVisible: false });
    const setFlow = smooth => {
      const F = smooth ? ma5(rawF) : rawF, I = smooth ? ma5(rawI) : rawI;
      // 0을 가운데 둔 대칭 눈금. 상위 2% 극단값은 제외 (튀는 하루가 나머지를 납작하게 만들지 않게)
      const absV = F.concat(I).filter(x => x != null).map(Math.abs).sort((a, b) => a - b);
      const mxv = Math.max(1, (absV[Math.floor(absV.length * 0.98)] || 1) * 1.1);
      const sym = () => ({ priceRange: { minValue: -mxv, maxValue: mxv } });
      fS.applyOptions({ autoscaleInfoProvider: sym }); iS.applyOptions({ autoscaleInfoProvider: sym });
      fS.setData(dates.map((t, i) => F[i] == null ? { time: t } : { time: t, value: F[i] }));
      iS.setData(dates.map((t, i) => I[i] == null ? { time: t } : { time: t, value: I[i] }));
    };
    setFlow(false);
    $("#flowSmooth").onchange = e => setFlow(e.target.checked);
    const sumN = n => { const rs = (d.inv || []).slice(-n); return [rs.reduce((s, r) => s + (r[1] || 0), 0), rs.reduce((s, r) => s + (r[2] || 0), 0)]; };
    const [f20, i20] = sumN(20), [f60, i60] = sumN(60);
    const k = v => `<b>${v > 0 ? "+" : ""}${Math.round(v / 1000).toLocaleString()}천 주</b> ${v >= 0 ? "순매수" : "순매도"}`;
    $("#flowSum").innerHTML = `<span><span class="c-frgn">외국인</span> 20일 ${k(f20)} · 60일 ${k(f60)}</span><span><span class="c-inst">기관</span> 20일 ${k(i20)} · 60일 ${k(i60)}</span>`;

    // 거래량 배수
    const c3 = LightweightCharts.createChart($("#chVr"), Object.assign(baseOpts(), {
      rightPriceScale: { borderVisible: false, minimumWidth: 74, mode: 1 },
      localization: { locale: "ko-KR", priceFormatter: v => (v < 10 ? v.toFixed(1) : Math.round(v)) + "x" },
    })); charts.push(c3);
    const vrSeries = [[20, "#e0a100"], [60, "#2f8c78"], [120, "#8b5cf6"]].map(([n, color]) => [n, c3.addLineSeries({ color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: true })]);
    const one = vrSeries[0][1].createPriceLine({ price: 1, color: isDark() ? "#5b636c" : "#b9b9b4", lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
    const setVr = smooth => vrSeries.forEach(([n, s]) => {
      const m = sma(vol, n);
      let r = vol.map((v, i) => m[i] ? v / m[i] : null);
      if (smooth) r = r.map((_, i) => { const w = r.slice(Math.max(0, i - 4), i + 1).filter(x => x != null); return w.length === 5 ? w.reduce((a, b) => a + b, 0) / 5 : null; });
      s.setData(dates.map((t, i) => r[i] == null || r[i] <= 0 ? { time: t } : { time: t, value: Math.max(0.05, r[i]) }));
    });
    setVr(false);
    $("#vrSmooth").onchange = e => setVr(e.target.checked);

    // 동기화: 보이는 범위 + 십자선
    const all = [c1, cV, c2, c3];
    let syncing = false;
    all.forEach(src => src.timeScale().subscribeVisibleLogicalRangeChange(rg => {
      if (syncing || !rg) return; syncing = true;
      all.forEach(dst => dst !== src && dst.timeScale().setVisibleLogicalRange(rg)); syncing = false;
    }));
    const firstSeries = new Map([[c1, cs], [cV, vs], [c2, fS], [c3, vrSeries[0][1]]]);
    all.forEach(src => src.subscribeCrosshairMove(p => {
      all.forEach(dst => {
        if (dst === src) return;
        if (!p || !p.time) dst.clearCrosshairPosition?.();
        else dst.setCrosshairPosition?.(0, p.time, firstSeries.get(dst));
      });
    }));
    c1.timeScale().setVisibleLogicalRange({ from: Math.max(0, N - 250), to: N - 1 });
  }

  // ---------- 매물대 ----------
  function drawVolumeProfile(d) {
    const rows = d.d.slice(-250), el = $("#vp");
    if (rows.length < 20) { el.innerHTML = `<div class="empty">데이터 부족</div>`; return; }
    const lo = Math.min(...rows.map(r => r[3])), hi = Math.max(...rows.map(r => r[2])), B = 28, step = (hi - lo) / B || 1;
    const vol = new Array(B).fill(0);
    rows.forEach(r => {
      const a = Math.max(0, Math.floor((r[3] - lo) / step)), b = Math.min(B - 1, Math.floor((r[2] - lo) / step));
      for (let i = a; i <= b; i++) vol[i] += r[5] / (b - a + 1);
    });
    const cur = rows[rows.length - 1][4];
    let avg = 0; try { avg = +((typeof loadPos === "function" ? loadPos() : {})[d.code]?.avg || 0); } catch (e) { /* 무시 */ }
    const W = 360, H = 260, L = 52, R = 8, T = 6, Bm = 18, mx = Math.max(...vol);
    const y = p => T + (1 - (p - lo) / (hi - lo)) * (H - T - Bm);
    const over = vol.reduce((s, v, i) => s + (lo + (i + .5) * step > cur ? v : 0), 0) / vol.reduce((s, v) => s + v, 0) * 100;
    let s = `<svg viewBox="0 0 ${W} ${H}" class="vp">`;
    vol.forEach((v, i) => {
      const p0 = lo + i * step, mid = p0 + step / 2, w = v / mx * (W - L - R);
      s += `<rect x="${L}" y="${y(p0 + step) + .5}" width="${w.toFixed(1)}" height="${Math.max(1, y(p0) - y(p0 + step) - 1).toFixed(1)}" class="${mid > cur ? "vp-over" : "vp-under"}"/>`;
    });
    [lo, (lo + hi) / 2, hi].forEach(p => s += `<text x="${L - 4}" y="${y(p) + 4}" class="ax" text-anchor="end">${fmt.n(p)}</text>`);
    s += `<line x1="${L}" x2="${W - R}" y1="${y(cur)}" y2="${y(cur)}" class="vp-cur"/><text x="${W - R}" y="${y(cur) - 4}" class="vp-t" text-anchor="end">현재 ${fmt.n(cur)}</text>`;
    if (avg > lo * 0.7 && avg < hi * 1.3) {
      const ya = y(Math.min(hi, Math.max(lo, avg)));
      s += `<line x1="${L}" x2="${W - R}" y1="${ya}" y2="${ya}" class="vp-avg"/><text x="${W - R}" y="${ya - 4}" class="vp-ta" text-anchor="end">내 평단 ${fmt.n(avg)}</text>`;
    }
    s += `<text x="${W - R}" y="${H - 4}" class="vp-ta" text-anchor="end">현재가 위 매물 ${over.toFixed(0)}%</text></svg>`;
    el.innerHTML = s + (avg ? "" : `<div class="mut small">보유 탭에 평단을 입력하면 여기에 표시됩니다</div>`);
  }

  // ---------- 상대강도 ----------
  let rsChart = null;
  function drawRS(d, n) {
    if (rsChart) { rsChart.remove(); charts = charts.filter(c => c !== rsChart); }
    const el = $("#chRs"), S = SERIES || {};
    const dates = S.dates || [], idx = new Map(dates.map((t, i) => [t, i]));
    const px = d.d.slice(-(n + 1)), t0 = px[0][0], base = px[0][4];
    const mk = (S.market || {})[d.market], sc = (S.sector || {})[d.sector_name];
    const rebase = arr => { if (!arr) return null; const i0 = idx.get(t0); if (i0 == null) return null; const b = arr[i0]; return px.map(r => { const i = idx.get(r[0]); return i == null ? { time: r[0] } : { time: r[0], value: arr[i] / b * 100 }; }); };
    rsChart = LightweightCharts.createChart(el, Object.assign(baseOpts(), { localization: { locale: "ko-KR", priceFormatter: v => v.toFixed(0) } })); charts.push(rsChart);
    const lines = [
      [d.name, px.map(r => ({ time: r[0], value: r[4] / base * 100 })), isDark() ? "#e7e9ec" : "#1f2328", 2],
      [`업종(${d.sector_name || "–"})`, rebase(sc), "#2f8c78", 1.5],
      [`시장(${d.market})`, rebase(mk), "#8a94a3", 1.5],
    ];
    const leg = [];
    lines.forEach(([name, data, color, w]) => {
      if (!data) return;
      const s = rsChart.addLineSeries({ color, lineWidth: w, priceLineVisible: false, lastValueVisible: true });
      s.setData(data);
      const last = [...data].reverse().find(x => x.value != null);
      leg.push(`<span><i style="background:${color}"></i>${esc(name)} <b class="${fmt.cls(last.value - 100)}">${fmt.pct(last.value - 100, 0)}</b></span>`);
    });
    rsChart.timeScale().fitContent();
    $("#rsLegend").innerHTML = leg.join("") + `<span class="mut">업종·시장 = 동일가중 평균</span>`;
  }

  // ---------- 업종 내 위치 ----------
  function drawPeers(d) {
    const el = $("#peer"), peers = state.universe.filter(r => r.sector_name && r.sector_name === d.sector_name);
    if (peers.length < 3) { el.innerHTML = `<div class="empty">비교할 동종 종목이 부족합니다</div>`; return; }
    const me = peers.find(r => r.code === d.code) || d.f;
    const M = [
      ["ret_60", "60일 수익률", 1, v => fmt.pct(v)], ["ret_250", "1년 수익률", 1, v => fmt.pct(v)], ["slope_120", "120일 추세", 1, v => fmt.pct(v, 0)],
      ["smart_net_20_pct", "외+기 수급 20일", 1, v => fmt.pct(v, 2)], ["smart_net_60_pct", "외+기 수급 60일", 1, v => fmt.pct(v, 2)],
      ["frgn_net_60_pct", "외국인 60일", 1, v => fmt.pct(v, 2)], ["inst_net_60_pct", "기관 60일", 1, v => fmt.pct(v, 2)],
      ["op_yoy", "영업이익 YoY", 1, v => fmt.pct(v, 0)], ["per", "PER (낮을수록 오른쪽)", -1, v => fmt.n(v, 1) + "배"], ["pbr", "PBR (낮을수록 오른쪽)", -1, v => fmt.n(v, 2) + "배"],
    ];
    const W = 720, rowH = 30, L = 150, R = 110, H = M.length * rowH + 26;
    const X = p => L + p / 100 * (W - L - R);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="peer">`;
    [0, 25, 50, 75, 100].forEach(p => s += `<line x1="${X(p)}" x2="${X(p)}" y1="4" y2="${H - 20}" class="pg"/><text x="${X(p)}" y="${H - 6}" class="ax" text-anchor="middle">${p === 0 ? "하위" : p === 100 ? "상위" : p}</text>`);
    M.forEach(([k, label, dir, f], i) => {
      const vals = peers.map(r => r[k]).filter(v => v != null && isFinite(v) && !(dir < 0 && v <= 0));
      const y = 16 + i * rowH;
      s += `<text x="${L - 10}" y="${y + 4}" class="pl" text-anchor="end">${label}</text>`;
      if (vals.length < 3) { s += `<text x="${X(50)}" y="${y + 4}" class="ax" text-anchor="middle">데이터 부족</text>`; return; }
      const sorted = [...vals].sort((a, b) => dir * (a - b));
      const pct = v => { const n = sorted.filter(x => dir * (x - v) < 0).length; return n / (sorted.length - 1 || 1) * 100; };
      vals.forEach(v => s += `<circle cx="${X(pct(v)).toFixed(1)}" cy="${y}" r="3.2" class="pd"/>`);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length, mp = X(pct(mean));
      s += `<path d="M${mp} ${y - 7} L${mp + 6} ${y} L${mp} ${y + 7} L${mp - 6} ${y} Z" class="pm"><title>업종 평균 ${f(mean)}</title></path>`;
      const v = me[k];
      if (v != null && isFinite(v) && !(dir < 0 && v <= 0)) {
        s += `<circle cx="${X(pct(v))}" cy="${y}" r="6.5" class="pme"><title>${f(v)}</title></circle>`;
        s += `<text x="${W - R + 8}" y="${y + 4}" class="pv">${f(v)} <tspan class="pmv">평균 ${f(mean)}</tspan></text>`;
      } else s += `<text x="${W - R + 8}" y="${y + 4}" class="pmv">– · 평균 ${f(mean)}</text>`;
    });
    el.innerHTML = s + `</svg><div class="mut small">${esc(d.sector_name)} ${peers.length}개 종목 기준. PER·PBR은 적자(음수) 종목 제외.</div>`;
  }

  // ---------- 실적 ----------
  function drawFin(d, kind) {
    const rows = (d[kind] || []).filter(r => r["매출액"] != null || r["영업이익"] != null).slice(kind === "fq" ? -8 : -6);
    const el = $("#finChart");
    if (!rows.length) { el.innerHTML = `<div class="empty">재무 데이터 없음</div>`; $("#finTbl").innerHTML = ""; return; }
    const W = 720, H = 230, L = 10, R = 10, gap = 18, colW = (W - L - R) / rows.length;
    const items = [["매출액", 0.42], ["영업이익", 0.42]];
    let s = `<svg viewBox="0 0 ${W} ${H}" class="fin-svg">`;
    items.forEach(([item, frac], k) => {
      const vals = rows.map(r => r[item] ?? 0), mx = Math.max(...vals.map(Math.abs), 1);
      const top = 18 + k * (H / 2), h = H / 2 - 40, zero = top + h * (Math.min(...vals) < 0 ? mx / (mx + Math.abs(Math.min(...vals))) : 1);
      const sc = h / (mx + Math.max(0, -Math.min(...vals)));
      s += `<text x="${L}" y="${top - 6}" class="pl">${item}</text>`;
      rows.forEach((r, i) => {
        const v = r[item] ?? 0, x = L + i * colW + gap / 2, w = colW - gap, bh = Math.abs(v) * sc;
        const cls = r.consensus ? "fb-c" : v < 0 ? "fb-n" : k === 0 ? "fb-r" : "fb-o";
        s += `<rect x="${x}" y="${v >= 0 ? zero - bh : zero}" width="${w}" height="${Math.max(1, bh)}" rx="2" class="${cls}"/>`;
        let lab = fmt.n(v);
        if (k === 1 && r["영업이익률"] != null) lab += ` (${r["영업이익률"].toFixed(1)}%)`;
        s += `<text x="${x + w / 2}" y="${v >= 0 ? zero - bh - 4 : zero + bh + 12}" class="fv" text-anchor="middle">${lab}</text>`;
        if (k === 1) s += `<text x="${x + w / 2}" y="${H - 4}" class="ax" text-anchor="middle">${kind === "fq" ? r.period.slice(2, 4) + "." + r.period.slice(4) : r.period.slice(0, 4)}${r.consensus ? "E" : ""}</text>`;
      });
    });
    el.innerHTML = s + "</svg>";
    $("#finTbl").innerHTML = `<details><summary>표로 보기</summary>${finTable(rows)}</details>`;
  }

  // ---------- 수급 캘린더 ----------
  function drawCalendar(d) {
    const el = $("#cal"), inv = (d.inv || []).slice(-250);
    if (!inv.length) { el.innerHTML = `<div class="empty">수급 데이터 없음</div>`; return; }
    const vol = new Map(d.d.map(r => [r[0], r[5]]));
    const vs = d.d.map(r => r[5]), m20 = sma(vs, 20), avg = new Map(d.d.map((r, i) => [r[0], m20[i]]));
    const t0 = new Date(inv[0][0]), cell = 11, gapW = 2;
    const wk = t => Math.floor((new Date(t) - t0) / 864e5 / 7 + (t0.getDay() - 1) / 7);
    const weeks = wk(inv[inv.length - 1][0]) + 1;
    const W = 40 + weeks * (cell + gapW), rowsH = 5 * (cell + gapW);
    const gray = isDark() ? "150,156,168" : "95,100,112";
    const colorOf = (hex) => r => { const a = Math.min(1, Math.abs(r) / 0.25); return r > 0 ? rgba(hex, .15 + .85 * a) : r < 0 ? `rgba(${gray},${.12 + .7 * a})` : "rgba(140,140,140,.12)"; };
    const COL = { 1: colorOf(FR()), 2: colorOf(IN()) };
    let s = `<svg viewBox="0 0 ${W} ${rowsH * 2 + 50}" class="cal">`;
    [["외국인", 1, 14], ["기관", 2, 14 + rowsH + 22]].forEach(([lab, col, y0]) => {
      s += `<text x="0" y="${y0 + rowsH / 2 + 3}" class="pl" style="fill:${col === 1 ? FR() : IN()};font-weight:700">${lab}</text>`;
      inv.forEach(r => {
        const dt = new Date(r[0]), dw = dt.getDay() - 1; if (dw < 0 || dw > 4) return;
        const a = avg.get(r[0]); const v = r[col]; if (v == null || !a) return;
        const x = 40 + wk(r[0]) * (cell + gapW), y = y0 + dw * (cell + gapW);
        s += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${COL[col](v / a)}"><title>${r[0]} ${lab} ${v > 0 ? "+" : ""}${Math.round(v).toLocaleString()}주 (평균 거래량의 ${(v / a * 100).toFixed(0)}%)</title></rect>`;
      });
    });
    let lastM = "";
    inv.forEach(r => { const m = r[0].slice(0, 7); if (m !== lastM && new Date(r[0]).getDate() <= 7) { lastM = m; s += `<text x="${40 + wk(r[0]) * (cell + gapW)}" y="8" class="ax">${m.slice(2).replace("-", ".")}</text>`; } });
    el.innerHTML = s + `</svg><div class="legend"><span>순매도</span><span class="lg">${[-1, -.5, 0].map(v => `<i style="background:${COL[1](v * .25)}"></i>`).join("")}</span><span>순매수</span><span class="lg">${[.5, 1].map(v => `<i style="background:${COL[1](v * .25)}"></i>`).join("")}${[.5, 1].map(v => `<i style="background:${COL[2](v * .25)}"></i>`).join("")}</span><span class="mut">순매수 = 고유색 진하게(<span class="c-frgn">외국인</span>/<span class="c-inst">기관</span>) · 순매도 = 회색 진하게 · 평균 거래량의 ±25%에서 가장 진함</span></div>`;
  }

  // ---------- 린치 요약 (맨 위): 분류 · 린치 지표 · 적정가 대비 + 기간별 추이 ----------
  const LY_CAT = { 0: ["분류 불가", "#b8bcc2"], 1: ["저성장주", "#8f98a3"], 2: ["대형우량주", "#2f6f6a"], 3: ["고성장주", "#2e9e5b"],
    4: ["경기순환주", "#d08a2e"], 5: ["회생주", "#7b61c9"], 6: ["자산주", "#3b82c4"] };
  function drawLynchTop(d, days) {
    const top = $("#lyTop"), box = $("#lyHist"), L = d.lynch, H = (d.lyh && d.lyh.h) || [], live = (d.lyh && d.lyh.live) || [];
    if (!top || !box) return;
    if (!L) { top.innerHTML = `<div class="mut small">린치 분석 데이터가 아직 없습니다 (다음 정기 실행 후 표시)</div>`; box.innerHTML = ""; return; }
    const pct = (v, n = 0) => v == null ? "–" : (v > 0 ? "+" : "") + v.toFixed(n) + "%";
    const num = v => v == null ? "–" : v < 0 ? "해당 없음" : v.toFixed(2);  // 린치 지표가 음수 = 이익 감소 → 의미 없음
    const gv = r => r[3] ?? r[4];  // 적정가 대비: EPS 기준이 없으면 본업 기준
    const last = H.length ? H[H.length - 1] : null;
    const ago = n => { if (!H.length) return null; const t = new Date(H[H.length - 1][0]); t.setDate(t.getDate() - n); const s = t.toISOString().slice(0, 10);
      let r = null; for (const h of H) { if (h[0] <= s) r = h; else break; } return r; };
    const pts = [["3개월 전", ago(91)], ["1년 전", ago(365)]];
    const ratioCls = v => v == null || v < 0 ? "mut" : v >= 1.5 ? "fl-up" : v >= 1 ? "" : "fl-dn";
    const gapCls = v => v == null ? "mut" : v < 0 ? "fl-up" : "fl-dn";
    // 분류가 바뀐 시점들
    const changes = []; for (let i = 1; i < H.length; i++) if (H[i][1] !== H[i - 1][1]) changes.push(`${H[i][0].slice(2, 7)} ${LY_CAT[H[i - 1][1]][0]}→${LY_CAT[H[i][1]][0]}`);
    const sub = (fn, cls) => `<div class="ly-sub">실적 기준: 지금 <b class="${cls(last && fn(last))}">${last ? fnTxt(fn, last) : "–"}</b>${pts.map(([k, r]) => ` · ${k} <span class="${cls(r && fn(r))}">${r ? fnTxt(fn, r) : "–"}</span>`).join("")}</div>`;
    let fnTxt = (fn, r) => fn === F.cat ? LY_CAT[r[1]][0] : fn === F.ratio ? num(r[2]) : gv(r) == null ? "–" : pct(gv(r)) + (r[3] == null ? "(본업)" : "");
    const F = { cat: r => r[1], ratio: r => r[2], gap: r => gv(r) };
    // 제목 툴팁: PC는 마우스 올리기, 휴대폰은 제목 터치
    const tip = (label, body) => `<span class="ly-tip" tabindex="0">${label} <i>ⓘ</i><span class="ly-tipbox">${body}</span></span>`;
    const TIP_CAT = `<b>피터 린치의 6분류</b> (『전설로 떠나는 월가의 영웅』). 종류마다 기대 수익과 파는 시점이 다릅니다.
      <table><tr><td>저성장주</td><td>이익 성장 연 0~8%. 배당이 보유 이유</td></tr>
      <tr><td>대형우량주</td><td>연 8~20%. 30~50% 오르면 일부 차익</td></tr>
      <tr><td>고성장주</td><td>이익 연 20% 이상 + 매출 연 10% 이상. 성장이 이어지는 동안 보유</td></tr>
      <tr><td>경기순환주</td><td>반도체·화학·철강·조선·해운·건설·자동차 등. PER이 가장 낮아 보일 때가 위험</td></tr>
      <tr><td>회생주</td><td>적자에서 흑자로 돌아서는 중</td></tr>
      <tr><td>자산주</td><td>PBR 0.5 이하. 자산 가치가 드러날 계기가 핵심</td></tr>
      <tr><td>분류 불가</td><td>이익 감소·적자·데이터 부족</td></tr></table>
      이익 성장률 = 최근 2년 EPS 연평균과 컨센서스 성장률 중 낮은 쪽.`;
    const TIP_RATIO = `<b>린치 지표 = (이익 성장률 + 배당수익률) ÷ PER</b><br>성장과 배당에 비해 주가가 얼마나 싼지. 성장률은 최대 30%까지만 인정, PER은 예상 EPS 기준.
      <table><tr><td>2 이상</td><td>매력적</td></tr><tr><td>1.5 ~ 2</td><td>양호</td></tr><tr><td>1 ~ 1.5</td><td>보통 (1 = 적정)</td></tr>
      <tr><td>0 ~ 1</td><td>부족 (성장에 비해 비쌈)</td></tr><tr><td>0 미만</td><td>이익 감소 중</td></tr></table>
      경기순환주는 이익이 정점일 때 지표가 가장 좋아 보이므로 주의.`;
    const TIP_GAP = `<b>적정가 대비 = 현재가 ÷ 적정가 − 1</b><br>적정가 = 예상 EPS × 이익 성장률(5~30%). 'PER이 성장률과 같을 때'의 가격입니다.
      <table><tr><td>−50% 이하</td><td>매수 3차</td></tr><tr><td>−35% 이하</td><td>매수 2차</td></tr><tr><td>−20% 이하</td><td>매수 1차</td></tr>
      <tr><td>−20 ~ +20%</td><td>관망</td></tr><tr><td>+20% 이상</td><td>매도 1차</td></tr><tr><td>+50% 이상</td><td>매도 2차</td></tr></table>
      '–' = 이익 성장률이 5% 미만·음수이거나 회생주라 계산 안 함. 경기순환주·자산주는 참고만. 컨센서스가 낙관적이면 적정가도 높게 나옵니다.`;
    top.innerHTML = `<div class="ly-tiles">
      <div class="ly-tile"><div class="k">${tip("린치 분류", TIP_CAT)}</div><div class="v"><span class="badge ly-cat" style="background:${LY_CAT[L.cat_n][1]};color:#fff">${esc(L.cat)}</span></div>
        <div class="ly-sub">실적 기준: ${last ? LY_CAT[last[1]][0] : "–"}${pts.map(([k, r]) => ` · ${k} ${r ? LY_CAT[r[1]][0] : "–"}`).join("")}</div>
        ${changes.length ? `<div class="ly-sub mut">변경: ${esc(changes.slice(-3).join(", "))}</div>` : ""}</div>
      <div class="ly-tile"><div class="k">${tip("린치 지표", TIP_RATIO)}</div><div class="v ${ratioCls(L.ratio)}">${num(L.ratio)}</div>
        ${L.op && L.op.ratio != null ? `<div class="ly-sub">본업 기준 <b class="${ratioCls(L.op.ratio)}">${num(L.op.ratio)}</b> <span class="mut">(영업이익 기준 정상 EPS)</span></div>` : ""}
        ${sub(F.ratio, ratioCls)}</div>
      <div class="ly-tile"><div class="k">${tip("적정가 대비", TIP_GAP)}</div>
        ${L.gap == null && L.op && L.op.gap != null ? `<div class="v ${gapCls(L.op.gap)}">${pct(L.op.gap)} <span class="badge st-na ly-opb" title="EPS 기준 적정가를 계산할 수 없어 영업이익으로 계산한 대체값">본업 기준</span></div>
        <div class="ly-sub"><span class="badge ${L.op.zone_n > 0 ? "st-good" : L.op.zone_n < 0 ? "st-bad" : "st-na"}">${esc(L.op.zone)}</span> 적정가 ${Math.round(L.op.fair).toLocaleString()}원</div>
        <div class="ly-sub mut">EPS가 줄어 원래 공식은 계산 불가 → 영업이익 ${L.op.span} 연 ${pct(L.op.g)} 성장(최대 ${L.g_cap}% 인정), 세율 ${Math.round(L.op.tax * 100)}% 가정으로 만든 정상 EPS 기준</div>`
        : `<div class="v ${gapCls(L.gap)}">${pct(L.gap)}</div>`}
        ${L.zone ? `<div class="ly-sub"><span class="badge ${L.zone.startsWith("매수") ? "st-good" : L.zone.startsWith("매도") ? "st-bad" : "st-na"}">${esc(L.zone)}</span>${L.zones ? ` 적정가 ${Math.round(L.zones.fair).toLocaleString()}원` : ""}</div>` : ""}
        ${sub(F.gap, gapCls)}
        <div class="ly-sub mut">맨 위 숫자는 증권사 예상 실적, '실적 기준'과 아래 차트는 공시된 실적으로 계산해 서로 다를 수 있습니다</div></div></div>`;
    // ---- 추이 차트 ----
    // 린치 지표 음수(이익 감소)는 그리지 않고 '해당 없음' 구간으로 처리
    const hs = H.slice(-Math.ceil(days / 5) - 1).map(r => { const c = r.slice(); if (c[2] != null && c[2] < 0) c[2] = null; return c; });
    if (hs.length < 2) { box.innerHTML = `<div class="mut small">과거 추이를 계산할 연간 실적이 부족합니다</div>`; return; }
    const d0 = hs[0][0], d1 = [hs[hs.length - 1][0], ...live.map(r => r[0])].sort().pop();
    const lv = live.filter(r => r[0] >= d0);
    const W = 640, P = 34, R = 40, t0 = Date.parse(d0), t1 = Math.max(Date.parse(d1), t0 + 864e5);
    const X = s => P + (Date.parse(s) - t0) / (t1 - t0) * (W - P - R);
    const panel = (y0, h, vals, lo, hi, refs, fmtv, idx, color, mainRef, alt, naTxt, sh) => {
      const all = vals.filter(v => v != null); if (!all.length) return `<text x="${P}" y="${y0 + h / 2}" class="ly-ax">값 없음 (이익 감소·적자 구간)</text>`;
      const mn = lo, mx = hi;  // 범위 고정: 극단값이 기준선 눈금을 짓눌러 글자가 겹치지 않게
      const shaky = r => sh != null && r[sh];
      const Y = v => y0 + h - (Math.max(mn, Math.min(mx, v)) - mn) / (mx - mn) * h;
      let g = refs.map(r => `<line x1="${P}" x2="${W - R}" y1="${Y(r)}" y2="${Y(r)}" class="${r === mainRef ? "ly-ref-main" : "ly-ref"}"/><text x="${W - R + 3}" y="${Y(r) + 3}" class="ly-ax">${fmtv(r)}</text>`).join("");
      // 값이 없는 구간(이익 감소·적자로 계산 불가)은 회색으로 칠하고 이유를 적는다
      let gaps = "", gs = null;
      const flush = (i) => { if (gs == null) return; const xa = X(hs[gs][0]), xb = i < hs.length ? X(hs[i][0]) : W - R;
        gaps += `<rect x="${xa.toFixed(1)}" y="${y0}" width="${Math.max(2, xb - xa).toFixed(1)}" height="${h}" class="ly-na"/>`;
        if (xb - xa > 120) gaps += `<text x="${((xa + xb) / 2).toFixed(1)}" y="${y0 + h / 2 + 4}" class="ly-ax" text-anchor="middle">${naTxt}</text>`; gs = null; };
      const none = r => r[idx] == null && (alt == null || r[alt] == null);
      hs.forEach((r, i) => { if (none(r)) { if (gs == null) gs = i; } else flush(i); }); flush(hs.length);
      g = gaps + g;
      let path = "", pen = false;
      hs.forEach(r => { const v = r[idx]; if (v == null || shaky(r)) { pen = false; return; } path += `${pen ? "L" : "M"}${X(r[0]).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; });
      g += `<path d="${path}" fill="none" stroke="${color}" stroke-width="1.8"/>`;
      if (alt != null) {  // EPS 기준이 없는 구간: 본업(영업이익) 기준 대체값을 점선으로
        let pa = "", pn = false;
        hs.forEach(r => { const v = r[idx] == null ? r[alt] : null; if (v == null || shaky(r)) { pn = false; return; } pa += `${pn ? "L" : "M"}${X(r[0]).toFixed(1)},${Y(v).toFixed(1)}`; pn = true; });
        if (pa) g += `<path d="${pa}" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
        g += lv.filter(r => r[idx] == null && r[alt] != null).map(r => `<circle cx="${X(r[0]).toFixed(1)}" cy="${Y(r[alt]).toFixed(1)}" r="3.2" class="ly-live-op"><title>${r[0]} ${fmtv(r[alt])} (본업 기준 대체값)</title></circle>`).join("");
      }
      g += lv.filter(r => r[idx] != null).map(r => `<circle cx="${X(r[0]).toFixed(1)}" cy="${Y(r[idx]).toFixed(1)}" r="3" class="ly-live"><title>${r[0]} ${fmtv(r[idx])} (현재 방식)</title></circle>`).join("");
      // 축 범위를 벗어난 구간: 가장자리에 붙여 그리고 실제 최대·최소값을 글자로 표시
      const val = r => r[idx] ?? (alt != null ? r[alt] : null);
      // 성장률이 5~8% 경계인 시점: 선으로 잇지 않고 흐린 점으로만 (적정가 = EPS × 성장률이라 값이 크게 튐)
      g += hs.filter(r => shaky(r) && val(r) != null).map(r => `<circle cx="${X(r[0]).toFixed(1)}" cy="${Y(val(r)).toFixed(1)}" r="2.4" class="ly-shaky"><title>${r[0]} ${fmtv(val(r))} (성장률 5~8% 경계 · 신뢰 낮음)</title></circle>`).join("");
      const over = hs.filter(r => val(r) != null && val(r) > mx), under = hs.filter(r => val(r) != null && val(r) < mn);
      if (over.length) { const t = over.reduce((a, b) => val(b) > val(a) ? b : a); g += `<text x="${Math.min(W - R - 4, X(t[0]) + 4).toFixed(1)}" y="${y0 + 10}" class="ly-ax ly-over">↑ 범위 밖 최대 ${fmtv(val(t))} (${t[0].slice(2, 7)})${shaky(t) ? " · 성장률 경계라 신뢰 낮음" : ""}</text>`; }
      if (under.length) { const t = under.reduce((a, b) => val(b) < val(a) ? b : a); g += `<text x="${Math.min(W - R - 4, X(t[0]) + 4).toFixed(1)}" y="${y0 + h - 2}" class="ly-ax ly-over">↓ 범위 밖 최소 ${fmtv(val(t))} (${t[0].slice(2, 7)})${shaky(t) ? " · 성장률 경계라 신뢰 낮음" : ""}</text>`; }
      return g;
    };
    // 분류 띠
    let band = "";
    hs.forEach((r, i) => { const xa = X(r[0]), xb = i < hs.length - 1 ? X(hs[i + 1][0]) : W - R; band += `<rect x="${xa.toFixed(1)}" y="4" width="${Math.max(1, xb - xa).toFixed(1)}" height="12" fill="${LY_CAT[r[1]][1]}"><title>${r[0]} ${LY_CAT[r[1]][0]}</title></rect>`; });
    const used = [...new Set(hs.map(r => r[1]))];
    const legend = used.map((c, i) => `<rect x="${P + i * 82}" y="22" width="9" height="9" fill="${LY_CAT[c][1]}"/><text x="${P + 12 + i * 82}" y="30" class="ly-ax">${LY_CAT[c][0]}</text>`).join("");
    const ticks = []; let lastM = ""; hs.forEach(r => { const m = r[0].slice(0, 7); if (m !== lastM && (+m.slice(5) % (days > 300 ? 3 : 1) === 0 || days <= 130)) { ticks.push(r[0]); } lastM = m; });
    const tk = []; ticks.forEach(t => { if (!tk.length || X(t) - X(tk[tk.length - 1]) >= 40) tk.push(t); });
    const tx = tk.map(t => `<text x="${X(t).toFixed(1)}" y="282" class="ly-ax" text-anchor="middle">${t.slice(2, 7).replace("-", ".")}</text>`).join("");
    box.innerHTML = `<svg viewBox="0 0 ${W} 288" width="100%">
      <text x="2" y="14" class="ly-ax">분류</text>${band}${legend}
      <text x="2" y="52" class="ly-ax">린치 지표</text>${panel(44, 88, hs.map(r => r[2]), 0, 3, [0, 1, 1.5, 2], v => v.toFixed(1), 2, "var(--accent)", 1, null, "해당 없음 · 이익 감소·적자 구간", null)}
      <text x="2" y="160" class="ly-ax">적정가 대비</text>${panel(152, 110, [...hs.map(r => r[3] ?? r[4]), ...lv.map(r => r[3] ?? r[4])], -60, 80, [-50, -35, -20, 0, 20, 50], v => (v > 0 ? "+" : "") + v.toFixed(0) + "%", 3, "var(--down)", 0, 4, "계산 불가 · 이익·영업이익 성장률이 5% 미만이거나 감소·적자", 5)}
      ${tx}</svg>
      <div class="mut small">${(d.lyh && d.lyh.basis) === "q" ? "과거 추이는 그 시점까지 공시된 DART 분기 보고서로 계산(최근 4개 분기 합계 실적, 2년 전 대비 연평균 성장률)" : "과거 추이는 그 시점에 공시된 연간 실적만으로 계산(2년 연평균 이익 성장률, 최근 연간 EPS 기준)"}해서, 맨 위 현재값(컨센서스 반영)과 다를 수 있습니다. 적정가 대비 기준선: −20%·−35%·−50% = 매수 1·2·3차, +20%·+50% = 매도 1·2차. 흐린 작은 점 = 성장률이 5~8%로 계산 하한에 걸쳐 값이 크게 튀는 시점(신뢰 낮음, 선으로 잇지 않음). 점선·빈 원 = EPS 기준이 안 되는 구간에 영업이익으로 계산한 '본업 기준' 대체값. 회색 구간은 영업이익도 줄었거나 적자라 둘 다 계산할 수 없는 기간입니다.</div>`;
  }

  // ---------- 린치 스토리 카드 ----------
  function drawLynch(d) {
    const el = $("#lynch"), L = d.lynch, close = d.f && d.f.close;
    if (!el) return;
    if (!L) { el.innerHTML = `<div class="mut small">린치 분석 데이터가 아직 없습니다 (다음 정기 실행 후 표시)</div>`; return; }
    const ST = { good: ["양호", "st-good"], warn: ["주의", "st-warn"], bad: ["경고", "st-bad"], na: ["참고", "st-na"] };
    const won = v => v == null ? "–" : Math.round(v).toLocaleString("ko-KR") + "원";
    const pct = (v, n = 0) => v == null ? "–" : (v > 0 ? "+" : "") + v.toFixed(n) + "%";
    const big = v => v == null ? "–" : Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(1) + "조" : Math.round(v / 1e8).toLocaleString() + "억";
    let z = "";
    if (L.zones) {
      const pts = [["매수 3차", L.zones.buy[2], "st-good"], ["매수 2차", L.zones.buy[1], "st-good"], ["매수 1차", L.zones.buy[0], "st-good"],
        ["적정가", L.zones.fair, "st-na"], ["매도 1차", L.zones.sell[0], "st-bad"], ["매도 2차", L.zones.sell[1], "st-bad"]];
      z = `<div class="ly-z">${pts.map(p => `<div><span class="badge ${p[2]}">${p[0]}</span><b>${won(p[1])}</b><small>${close ? pct((p[1] / close - 1) * 100) : ""}</small></div>`).join("")}</div>
        <div class="mut small">현재가 ${won(close)} → <b>${esc(L.zone || "–")}</b> (적정가 대비 ${pct(L.gap)}). 적정가 = 예상 EPS × 이익 성장률(최대 ${L.g_cap}%). 컨센서스가 낡았거나 낙관적이면 적정가도 높게 나옵니다.${L.zone_note ? " " + esc(L.zone_note) : ""}</div>`;
    } else {
      z = `<div class="mut small">적정가 구간 없음 — 이익 성장률이 5% 미만·음수이거나 회생주라 PER 기준 가격을 계산하지 않습니다.</div>`;
    }
    const checks = (L.checks || []).map(c => `<div class="ck" title="${esc(c.desc)}"><span class="ck-l">${esc(c.label)}</span><span class="ck-v">${esc(c.text)}</span><span class="badge ${ST[c.status][1]}">${ST[c.status][0]}</span></div>`).join("");
    const ins = (L.insiders || []).map(r => `<div class="small">${r.date.slice(2)} · ${esc(r.name)}${r.pos ? " (" + esc(r.pos) + ")" : ""} <span class="${r.chg > 0 ? "fl-up" : "fl-dn"}">${r.chg > 0 ? "+" : ""}${Math.round(r.chg).toLocaleString()}주</span></div>`).join("");
    const bb = (L.buybacks || []).map(r => `<div class="small">${(r.date || "").slice(2)} · ${big(r.amount)}원 · ${esc(r.purpose || "")}</div>`).join("");
    el.innerHTML = `
      <div class="ly-top"><span class="badge st-na ly-cat">${esc(L.cat)}</span>
        <span>이익 성장 <b>${pct(L.g)}</b>/년${L.g_hist != null && L.g_fwd != null ? ` <small class="mut">(과거 ${pct(L.g_hist)}, 컨센서스 ${pct(L.g_fwd)} 중 낮은 쪽)</small>` : ""}</span>
        <span>매출 성장 <b>${pct(L.rev_g)}</b>/년</span><span>예상 PER <b>${L.per ?? "–"}</b></span><span>배당 <b>${L.div ?? 0}%</b></span>
        <span>린치 지표 <b>${L.ratio ?? "–"}</b></span></div>
      ${L.eps ? `<div class="small mut">EPS: ${esc(L.eps)}</div>` : ""}
      <div class="ly-story"><div><b>2분 설명</b> ${esc(L.why)}</div><div><b>잘 되려면</b> ${esc(L.need)}</div><div><b>팔 때</b> ${esc(L.sell)}</div></div>
      ${z}
      <div class="checks"><div class="cg"><div class="cg-h">점검 항목${L.fin_asof ? ` <span class="mut">DART ${esc(L.fin_asof)} 반영</span>` : ` <span class="mut">DART 재고·현금 데이터 없음(수집 대상 아님 또는 수집 전)</span>`}</div>${checks || `<div class="mut small">점검할 수 있는 항목이 없습니다</div>`}</div></div>
      ${ins ? `<details><summary>임원·주요주주 지분 변동 (최근 ${L.insiders.length}건)</summary>${ins}</details>` : ""}
      ${bb ? `<details><summary>자사주 취득 결정 (최근 ${L.buybacks.length}건)</summary>${bb}</details>` : ""}`;
  }

  // ---------- 지분 구성 추이 (100% 누적 영역) ----------
  // 기본 = 유통주식 기준: 최대주주(특수관계인 포함) 몫을 빼고 남은 주식을 100%로 다시 잡아 국민연금 → 외국인 → 기타를 쌓는다
  // (최대주주가 화면 대부분을 차지해 움직이는 주체가 얇게 눌리는 것을 막기 위함). 전체 기준 보기는 토글로 유지
  function drawOwnership(d, mode) {
    const el = $("#own"), seg = $("#ownSeg"), o = d.own || {}, fr = (o.fr || []).filter(r => r[1] != null);
    if (fr.length < 2) { if (seg) seg.style.display = "none"; el.innerHTML = `<div class="empty">지분 데이터가 아직 없습니다. 다음 일일 실행에서 생성됩니다.</div>`; return; }
    const at = (h, t) => { if (!h) return 0; let v = h.p0 || 0; for (const [dt, p] of h.s) { if (dt <= t) v = p; else break; } return v; };
    let rows = fr.map(([t, f]) => ({ t, mj: at(o.mj, t), np: at(o.np, t), fr: f }));
    // 합이 100을 넘으면 최대주주가 외국인이라는 뜻(외국인 지분율에 이미 포함) → 외국인에서 최대주주 몫을 뺀다
    const overlap = rows.some(r => r.mj + r.np + r.fr > 100.5);
    rows = rows.map(r => { const f = overlap ? Math.max(0, r.fr - r.mj) : r.fr; return { ...r, fr: f, ot: Math.max(0, 100 - r.mj - r.np - f) }; });
    const canFloat = !!o.mj && rows.every(r => r.mj < 99);
    if (seg) seg.style.display = canFloat ? "" : "none";
    const isFloat = canFloat && mode !== "all";
    // 유통주식 기준: 비율은 실제 지분율 그대로 두고, 세로축 아래쪽을 '유통되지 않는 최대주주 측 몫'까지 잘라 낸다.
    // (기간 중 최대주주 측 최저치를 바닥으로 → 유통 주식 부분이 화면을 채우되 크기는 실제 비율과 같음)
    const view = rows.map(r => ({ t: r.t, mj: r.mj, np: r.np, fr: r.fr, ot: r.ot, raw: r }));
    const lo = isFloat ? Math.max(0, Math.floor(Math.min(...rows.map(r => r.mj)))) : 0;
    const flt = r => 100 - r.mj;  // 그 시점 유통 주식 비율
    const LAY = [
      ["mj", o.mj ? `최대주주 측 (${o.mj.n} 외${isFloat ? " · 유통 안 됨" : ""})` : "최대주주", isDark() ? "#7f95b3" : "#5d7594", !!o.mj],
      ["np", "국민연금", "#8b5cf6", !!o.np],
      ["fr", overlap ? "외국인 (최대주주 제외)" : "외국인", FR(), true],
      ["ot", "기타 (국내 기관·개인 등)", isDark() ? "#3a4047" : "#dcdad4", true],
    ].filter(l => l[3]);
    const W = 720, H = 270, L = 40, R = 14, T = 10, B = 24, n = view.length;
    const X = i => L + i / (n - 1) * (W - L - R), Y = v => T + (1 - (Math.max(lo, v) - lo) / (100 - lo)) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="own">`;
    let base = view.map(() => 0);
    LAY.forEach(([k, , color]) => {
      const top = view.map((r, i) => base[i] + r[k]);
      const up = top.map((v, i) => `${X(i).toFixed(1)},${Y(Math.min(100, v)).toFixed(1)}`), dn = base.map((v, i) => `${X(i).toFixed(1)},${Y(Math.min(100, v)).toFixed(1)}`).reverse();
      s += `<polygon points="${up.concat(dn).join(" ")}" fill="${color}" fill-opacity="${k === "ot" ? 1 : .88}"/>`;
      s += `<polyline points="${up.join(" ")}" fill="none" stroke="${css("--panel") || "#fff"}" stroke-width="1"/>`;
      base = top;
    });
    const ticks = isFloat ? [lo, ...[10, 20, 30, 40, 50, 60, 70, 80, 90].filter(v => v > lo + (100 - lo) * 0.12), 100] : [0, 25, 50, 75, 100];
    ticks.forEach(v => s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="pg" opacity=".45"/><text x="${L - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v}%</text>`);
    let lastQ = "";
    view.forEach((r, i) => { const m = +r.t.slice(5, 7), q = r.t.slice(0, 5) + Math.ceil(m / 3); if (q !== lastQ) { if (lastQ && i < n - 3) s += `<text x="${X(i)}" y="${H - 6}" class="ax" text-anchor="middle">${r.t.slice(2, 4)}.${String((Math.ceil(m / 3) - 1) * 3 + 1).padStart(2, "0")}</text>`; lastQ = q; } });
    const cw = (W - L - R) / (n - 1), p1 = v => v.toFixed(v >= 10 ? 1 : 2) + "%";
    // 유통주식 기준일 때는 실제 지분율 뒤에 '유통 주식 중 몇 %'를 괄호로 함께 표시 (최대주주 측은 제외)
    const both = (r, k) => isFloat && k !== "mj" ? `${p1(r[k])} (유통 주식 중 ${p1(r[k] / flt(r) * 100)})` : p1(r[k]);
    view.forEach((r, i) => s += `<rect x="${(X(i) - cw / 2).toFixed(1)}" y="${T}" width="${cw.toFixed(1)}" height="${H - T - B}" fill="transparent"><title>${r.t}${isFloat ? `\n유통 주식 ${p1(flt(r))} (최대주주 측 ${p1(r.mj)} 제외)` : ""}\n${LAY.map(([k, name]) => `${name} ${both(r, k)}`).join("\n")}</title></rect>`);
    const a = view[0], z = view[n - 1];
    const leg = LAY.map(([k, name, color]) => {
      const dv = z[k] - a[k];
      return `<span><i style="background:${color}"></i>${esc(name)} <b>${p1(z[k])}</b>${isFloat && k !== "mj" ? ` <span class="mut">(유통 주식 중 ${p1(z[k] / flt(z) * 100)})</span>` : ""} <span class="${fmt.cls(dv)}">${dv > 0 ? "+" : ""}${dv.toFixed(2)}p</span></span>`;
    }).join("");
    const notes = [];
    if (isFloat) notes.push(`<b>유통주식 기준</b>: 세로축은 실제 지분율이고, 아래쪽 ${lo}%까지는 유통되지 않는 ${esc(o.mj.n)} 외 최대주주 측 몫(현재 ${p1(z.mj)})이라 잘라 냄 → 위쪽 ${p1(flt(z))}가 실제로 거래되는 주식. 자사주는 아직 따로 집계하지 않음`);
    notes.push(`증감(p) = ${a.t} 대비`);
    if (!o.mj && !o.np) notes.push("최대주주·국민연금은 DART 5% 보고가 수집된 뒤 표시됩니다(.env 에 DART_API_KEY 필요, 주 1회 갱신)");
    else {
      if (o.np) notes.push("국민연금은 5% 이상일 때만 보고 의무 — 마지막 보고 이후 변동은 다음 보고 때 반영");
      else notes.push("국민연금 5% 보고 없음(5% 미만이거나 미보유)");
      if (overlap) notes.push("최대주주가 외국인으로 집계되는 종목이라 외국인 지분에서 최대주주 몫을 제외");
      else notes.push("최대주주가 외국 법인이면 외국인 지분과 일부 겹칠 수 있음");
    }
    el.innerHTML = s + `</svg><div class="legend">${leg}</div><div class="mut small">${notes.join(" · ")}</div>`;
  }

  // ---------- 월별 Trend (연초 대비 누적) ----------
  // 각 점 = 그 달 말 종가 ÷ 그해 첫 거래일 종가 − 1. 선은 연초(0%)에서 출발
  function drawMonthly(d) {
    const el = $("#mon"), mo = d.mo || [];
    if (mo.length < 3) { el.innerHTML = `<div class="empty">데이터 부족</div>`; return; }
    // 연초 기준가: 첫 거래일 종가(y0). 없으면 일봉에서 찾고, 그래도 없으면 전년 12월 말 종가로 대신
    const base = {}, late = {};
    (d.y0 || []).forEach(([y, dt, c]) => { if (c) { base[y] = c; if (dt.slice(5) > "01-15") late[y] = dt; } });
    (d.d || []).forEach(r => { const y = r[0].slice(0, 4); if (!(y in base) && r[4]) base[y] = r[4]; });
    mo.forEach(([ym, c], i) => { const y = String(+ym.slice(0, 4) + 1); if (ym.slice(5) === "12" && !(y in base) && c) base[y] = c; });
    const byY = {};
    mo.forEach(([ym, c]) => { const y = ym.slice(0, 4); if (base[y] && c) (byY[y] ||= { 0: 0 })[+ym.slice(5)] = (c / base[y] - 1) * 100; });
    const years = Object.keys(byY).filter(y => Object.keys(byY[y]).length > 1).sort().slice(-5);
    if (!years.length) { el.innerHTML = `<div class="empty">데이터 부족</div>`; return; }
    const vals = years.flatMap(y => Object.values(byY[y]));
    const rawLo = Math.min(0, ...vals), rawHi = Math.max(0, ...vals);
    const span = Math.max(20, rawHi - rawLo), step = [5, 10, 20, 25, 50, 100, 200].find(v => span / v <= 6) || 500;
    const lo = Math.min(-step, Math.floor(rawLo / step) * step), hi = Math.max(step, Math.ceil(rawHi / step) * step);
    const W = 720, H = 280, L = 48, R = 70, T = 12, B = 26;
    const X = m => L + m / 12 * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const pal = ["#b9c2cc", "#93a3b5", "#6f86a3", "#2f8c78", isDark() ? "#f2f2f0" : "#1f2328"];
    const cols = years.map((_, i) => pal[pal.length - years.length + i]);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="mon">`;
    for (let v = lo; v <= hi + 1e-9; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "mz" : "pg"}"/><text x="${L - 6}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v > 0 ? "+" : ""}${v}%</text>`;
    s += `<text x="${X(0)}" y="${H - 6}" class="ax" text-anchor="middle">연초</text>`;
    for (let m = 1; m <= 12; m++) s += `<text x="${X(m)}" y="${H - 6}" class="ax" text-anchor="middle">${m}월</text>`;
    years.forEach((y, i) => {
      const pts = Object.entries(byY[y]).map(([m, v]) => [+m, v]).sort((a, b) => a[0] - b[0]);
      const last = i === years.length - 1, w = last ? 2.4 : 1.4;
      for (let j = 1; j < pts.length; j++) if (pts[j][0] === pts[j - 1][0] + 1)
        s += `<line x1="${X(pts[j - 1][0])}" y1="${Y(pts[j - 1][1])}" x2="${X(pts[j][0])}" y2="${Y(pts[j][1])}" stroke="${cols[i]}" stroke-width="${w}"/>`;
      pts.forEach(([m, v]) => { if (m) s += `<circle cx="${X(m)}" cy="${Y(v)}" r="${last ? 4 : 3}" fill="${cols[i]}" class="mp"><title>${y}년 ${m}월 말 · 연초 대비 ${v > 0 ? "+" : ""}${v.toFixed(1)}%</title></circle>`; });
      const e = pts[pts.length - 1];
      s += `<text x="${X(e[0]) + 7}" y="${Y(e[1]) + 4}" fill="${cols[i]}" class="ml">${y}</text>`;
    });
    // 연간 수익률 = 마지막 월말 ÷ 연초 첫 거래일
    const yr = years.map(y => { const ks = Object.keys(byY[y]).map(Number); return byY[y][Math.max(...ks)]; });
    const cy = String(new Date().getFullYear());
    el.innerHTML = s + `</svg><div class="legend">${years.map((y, i) => `<span><i style="background:${cols[i]}"></i>${y} <b class="${fmt.cls(yr[i])}">${fmt.pct(yr[i], 0)}</b>${y === cy ? " (연초 이후)" : late[y] ? ` (${late[y].slice(5).replace("-", "/")} 상장 후)` : ""}</span>`).join("")}</div>`;
  }

  // 닫을 때 차트 정리
  const _close = window.closeDetail;
  window.closeDetail = function () { charts.forEach(c => c.remove()); charts = []; rsChart = null; _close && _close(); };
  document.addEventListener("DOMContentLoaded", () => { const b = $("#closeDetail"); if (b) b.onclick = window.closeDetail; const sc = $("#scrim"); if (sc) sc.onclick = window.closeDetail; });
})();
