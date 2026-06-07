import React, { useState, useMemo } from "react";

const COLORS = {
  bg: "#0b0e13",
  text: "#e9e4d8",
  muted: "#8f8a7c",
  faint: "#5b5648",
  accent: "#e8a838",
  teal: "#5fb3a3",
  danger: "#d9714e",
  border: "rgba(233,228,216,0.10)",
  panel: "rgba(233,228,216,0.035)",
};

const FONT_DISPLAY = "'Fraunces', Georgia, serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, monospace";
const FONT_SANS = "'IBM Plex Sans', -apple-system, sans-serif";

const Z = { "0.995": 2.5758, "0.999": 3.0902, "0.9999": 3.719, "0.99999": 4.2649 };

function poissonQuantile(lambda, conf) {
  if (lambda <= 0) return 0;
  if (lambda < 500) {
    let pmf = Math.exp(-lambda);
    let cdf = pmf;
    let k = 0;
    while (cdf < conf && k < 200000) {
      k++;
      pmf *= lambda / k;
      cdf += pmf;
    }
    return k;
  }
  const z = Z[String(conf)] || 3.0902;
  return Math.ceil(lambda + z * Math.sqrt(lambda) + 0.5);
}

function fmtUSD(v) {
  if (!isFinite(v)) return "—";
  if (v >= 1000) return "$" + Math.round(v).toLocaleString("en-US");
  if (v >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return "$" + v.toFixed(v < 0.1 ? 4 : 3);
}
function fmtInt(v) {
  return Math.round(v).toLocaleString("en-US");
}
function fmtUSDc(v) {
  if (!isFinite(v)) return "—";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return "$" + (v / 1e3).toFixed(0) + "K";
  return "$" + v.toFixed(0);
}
function normCdf(x) {
  const b1 = 0.319381530, b2 = -0.356563782, b3 = 1.781477937, b4 = -1.821255978, b5 = 1.330274429, p = 0.2316419, c = 0.398942280401433;
  const ax = Math.abs(x);
  const t = 1 / (1 + p * ax);
  const y = 1 - c * Math.exp((-ax * ax) / 2) * t * (b1 + t * (b2 + t * (b3 + t * (b4 + t * b5))));
  return x >= 0 ? y : 1 - y;
}
function invNorm(p) {
  if (p <= 0) return -10;
  if (p >= 1) return 10;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const cc = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425, phigh = 1 - plow;
  let q, r2;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((cc[0] * q + cc[1]) * q + cc[2]) * q + cc[3]) * q + cc[4]) * q + cc[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= phigh) {
    q = p - 0.5;
    r2 = q * q;
    return ((((((a[0] * r2 + a[1]) * r2 + a[2]) * r2 + a[3]) * r2 + a[4]) * r2 + a[5]) * q) / (((((b[0] * r2 + b[1]) * r2 + b[2]) * r2 + b[3]) * r2 + b[4]) * r2 + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((cc[0] * q + cc[1]) * q + cc[2]) * q + cc[3]) * q + cc[4]) * q + cc[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

function Slider({ label, display, min, max, step, value, onChange, caption }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div className="flex items-baseline justify-between" style={{ marginBottom: 7 }}>
        <span style={{ fontFamily: FONT_SANS, fontSize: 13, color: COLORS.muted }}>{label}</span>
        <span style={{ fontFamily: FONT_MONO, fontSize: 15, color: COLORS.accent, fontWeight: 600 }}>{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full"
        style={{ height: 6, cursor: "pointer" }}
      />
      {caption && (
        <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: COLORS.faint, marginTop: 6 }}>{caption}</div>
      )}
    </div>
  );
}

function Stat({ label, value, sub, color, big }) {
  return (
    <div
      style={{
        background: COLORS.panel,
        border: `1px solid ${COLORS.border}`,
        borderRadius: 14,
        padding: big ? "17px 16px" : "14px 15px",
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          fontSize: 10,
          letterSpacing: 1.1,
          textTransform: "uppercase",
          color: COLORS.muted,
          marginBottom: 9,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: big ? 26 : 21,
          fontWeight: 600,
          color: color || COLORS.text,
          lineHeight: 1,
        }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: COLORS.faint, marginTop: 7 }}>{sub}</div>
      )}
    </div>
  );
}

function BondChart({ p, c, k, conf, N }) {
  const W = 640,
    H = 300,
    mL = 50,
    mR = 16,
    mT = 18,
    mB = 38;

  const data = useMemo(() => {
    const pts = [];
    const nMin = 10,
      nMax = 10000,
      steps = 44;
    for (let i = 0; i <= steps; i++) {
      const n = nMin * Math.pow(nMax / nMin, i / steps);
      const idio = Math.max(poissonQuantile(n * (p / 100), conf) * c, 1);
      const lev = Math.max((n * c) / k, 1);
      pts.push({ n, idio, lev });
    }
    return pts;
  }, [p, c, k, conf]);

  const yMaxData = Math.max(...data.map((d) => Math.max(d.idio, d.lev)));
  const yMaxPow = Math.pow(10, Math.ceil(Math.log10(yMaxData)));
  const xMinL = 1,
    xMaxL = 4,
    yMinL = 0,
    yMaxL = Math.log10(yMaxPow);

  const px = (n) => mL + ((Math.log10(n) - xMinL) / (xMaxL - xMinL)) * (W - mL - mR);
  const py = (v) => H - mB - ((Math.log10(v) - yMinL) / (yMaxL - yMinL)) * (H - mT - mB);

  const path = (key) =>
    data.map((d, i) => `${i === 0 ? "M" : "L"}${px(d.n).toFixed(1)},${py(d[key]).toFixed(1)}`).join(" ");

  const xTicks = [10, 100, 1000, 10000];
  const yTicks = [];
  for (let e = 0; e <= yMaxL + 0.001; e++) yTicks.push(Math.pow(10, e));

  const lab = (t) => (t >= 1000 ? t / 1000 + "k" : "" + t);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      {yTicks.map((t, i) => (
        <g key={"y" + i}>
          <line x1={mL} y1={py(t)} x2={W - mR} y2={py(t)} stroke={COLORS.border} strokeWidth="1" />
          <text
            x={mL - 8}
            y={py(t) + 3}
            textAnchor="end"
            style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.faint }}
          >
            ${lab(t)}
          </text>
        </g>
      ))}
      {xTicks.map((t, i) => (
        <text
          key={"x" + i}
          x={px(t)}
          y={H - mB + 16}
          textAnchor="middle"
          style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.faint }}
        >
          {lab(t)}
        </text>
      ))}
      <line
        x1={px(N)}
        y1={mT}
        x2={px(N)}
        y2={H - mB}
        stroke={COLORS.muted}
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <text
        x={px(N)}
        y={mT - 4}
        textAnchor="middle"
        style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.muted }}
      >
        N={fmtInt(N)}
      </text>
      <path d={path("idio")} fill="none" stroke={COLORS.teal} strokeWidth="2.2" />
      <path d={path("lev")} fill="none" stroke={COLORS.accent} strokeWidth="2.2" />
      <text
        x={(mL + W - mR) / 2}
        y={H - 3}
        textAnchor="middle"
        style={{ fontFamily: FONT_SANS, fontSize: 10, fill: COLORS.muted }}
      >
        Aynı anda aktif iş (N) — log ölçek
      </text>
    </svg>
  );
}

function PoolChart({ chart, poolUSD, rho }) {
  const W = 640, H = 240, mL = 54, mR = 14, mT = 18, mB = 36;
  const maxReq = (Math.max(poolUSD, ...chart.map((d) => d.req)) || 1) * 1.1;
  const xMax = 0.6;
  const px = (rr) => mL + (rr / xMax) * (W - mL - mR);
  const py = (v) => H - mB - (v / maxReq) * (H - mT - mB);
  const fmtY = (v) => (v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : "$" + Math.round(v / 1e3) + "K");
  const yTicks = [0, maxReq / 2, maxReq];
  const xTicks = [0, 0.15, 0.3, 0.45, 0.6];
  const path = chart.map((d, i) => `${i === 0 ? "M" : "L"}${px(d.rho).toFixed(1)},${py(d.req).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }}>
      {yTicks.map((t, i) => (
        <g key={"y" + i}>
          <line x1={mL} y1={py(t)} x2={W - mR} y2={py(t)} stroke={COLORS.border} strokeWidth="1" />
          <text x={mL - 8} y={py(t) + 3} textAnchor="end" style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.faint }}>{fmtY(t)}</text>
        </g>
      ))}
      {xTicks.map((t, i) => (
        <text key={"x" + i} x={px(t)} y={H - mB + 15} textAnchor="middle" style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.faint }}>{t.toFixed(2)}</text>
      ))}
      <line x1={mL} y1={py(poolUSD)} x2={W - mR} y2={py(poolUSD)} stroke={COLORS.text} strokeWidth="1.5" strokeDasharray="5 3" />
      <text x={mL + 4} y={py(poolUSD) - 5} style={{ fontFamily: FONT_MONO, fontSize: 9.5, fill: COLORS.text }}>Havuz {fmtY(poolUSD)}</text>
      <path d={path} fill="none" stroke={COLORS.danger} strokeWidth="2.4" />
      <line x1={px(rho)} y1={mT} x2={px(rho)} y2={H - mB} stroke={COLORS.accent} strokeWidth="1.5" strokeDasharray="3 3" />
      <text x={px(rho)} y={mT - 5} textAnchor="middle" style={{ fontFamily: FONT_MONO, fontSize: 9, fill: COLORS.accent }}>ρ={rho.toFixed(2)}</text>
      <text x={(mL + W - mR) / 2} y={H - 3} textAnchor="middle" style={{ fontFamily: FONT_SANS, fontSize: 10, fill: COLORS.muted }}>Korelasyon (ρ)</text>
    </svg>
  );
}

export default function AegisModel() {
  const [p, setP] = useState(1);
  const [c, setC] = useState(10);
  const [N, setN] = useState(1000);
  const [k, setK] = useState(10);
  const [conf, setConf] = useState(0.999);
  const [load, setLoad] = useState(100);
  const [q, setQ] = useState(1000);
  const [r, setR] = useState(6);
  const [fdv, setFdv] = useState(30);
  const [soldPct, setSoldPct] = useState(15);
  const [founderPct, setFounderPct] = useState(18);
  const [burn, setBurn] = useState(800);
  const [feeCapture, setFeeCapture] = useState(50);
  const [nProv, setNProv] = useState(50);
  const [eTotal, setETotal] = useState(5);
  const [alpha, setAlpha] = useState(1);
  const [poolPct, setPoolPct] = useState(15);
  const [pf, setPf] = useState(3);
  const [rho, setRho] = useState(0.2);

  const m = useMemo(() => {
    const lambda = N * (p / 100);
    const expectedLoss = lambda * c;
    const qFail = poissonQuantile(lambda, conf);
    const bondIdio = qFail * c;
    const bondLev = (N * c) / k;
    const bondReq = Math.max(bondIdio, bondLev);
    const worst = N * c;
    const capEff = worst / bondReq;
    const residual = Math.max(0, worst - bondReq);
    const elPerJob = (p / 100) * c;
    const premPerJob = elPerJob * (1 + load / 100);
    const premPct = (premPerJob / c) * 100;
    const levBinding = bondLev >= bondIdio;
    const annualJobs = q * 365;
    const netMarginPerJob = premPerJob - (p / 100) * c;
    const annualMargin = annualJobs * netMarginPerJob;
    const annualCapitalCost = bondReq * (r / 100);
    const netAnnual = annualMargin - annualCapitalCost;
    const bondYieldPct = bondReq > 0 ? (annualMargin / bondReq) * 100 : 0;
    const breakevenPerDay = netMarginPerJob > 0 ? annualCapitalCost / (365 * netMarginPerJob) : Infinity;
    const profitable = netAnnual > 0;
    const fdvUSD = fdv * 1e6;
    const raiseUSD = (soldPct / 100) * fdvUSD;
    const burnUSD = burn * 1000;
    const runwayYears = burnUSD > 0 ? raiseUSD / burnUSD : 0;
    const founderValueUSD = (founderPct / 100) * fdvUSD;
    const founderAnnualVested = founderValueUSD / 4;
    const ecoPct = Math.max(0, 100 - founderPct - soldPct);
    const ecoValueUSD = (ecoPct / 100) * fdvUSD;
    const annualTokenRevenue = annualMargin * (feeCapture / 100);
    return {
      expectedLoss,
      qFail,
      bondReq,
      worst,
      capEff,
      residual,
      premPerJob,
      premPct,
      levBinding,
      annualMargin,
      annualCapitalCost,
      netAnnual,
      bondYieldPct,
      breakevenPerDay,
      profitable,
      raiseUSD,
      runwayYears,
      founderValueUSD,
      founderAnnualVested,
      ecoPct,
      ecoValueUSD,
      annualTokenRevenue,
    };
  }, [p, c, N, k, conf, load, q, r, fdv, soldPct, founderPct, burn, feeCapture]);

  const pool = useMemo(() => {
    const Mn = Math.round(nProv);
    const w = [];
    let wsum = 0;
    for (let i = 1; i <= Mn; i++) {
      const wi = 1 / Math.pow(i, alpha);
      w.push(wi);
      wsum += wi;
    }
    const eTotalUSD = eTotal * 1e6;
    const exposures = w.map((wi) => (wi / wsum) * eTotalUSD); // index 0 = largest
    const residualFactor = 1 - 1 / k;
    const cumResidual = (K) => {
      let s = 0;
      const kk = Math.max(0, Math.min(K, Mn));
      for (let i = 0; i < kk; i++) s += exposures[i];
      return s * residualFactor;
    };
    const poolUSD = (poolPct / 100) * eTotalUSD;
    const totalBondsUSD = eTotalUSD / k;
    const zConf = Z[String(conf)] || 3.0902;
    const thr = invNorm(pf / 100);
    const worstFrac = (rr) => (rr >= 0.999 ? 1 : normCdf((thr + Math.sqrt(rr) * zConf) / Math.sqrt(1 - rr)));
    const pWorst = worstFrac(rho);
    const impliedK = Math.max(1, Math.round(pWorst * Mn));
    const reqPool = cumResidual(impliedK);
    const solvent = poolUSD >= reqPool;
    const systemCapital = totalBondsUSD + poolUSD;
    const systemEff = systemCapital > 0 ? eTotalUSD / systemCapital : 0;
    const chart = [];
    const nPts = 13;
    for (let j = 0; j < nPts; j++) {
      const rr = (0.6 * j) / (nPts - 1);
      const kk = Math.max(1, Math.round(worstFrac(rr) * Mn));
      chart.push({ rho: rr, req: cumResidual(kk) });
    }
    return { poolUSD, totalBondsUSD, reqPool, solvent, impliedK, pWorst, systemEff, chart };
  }, [nProv, eTotal, alpha, poolPct, pf, rho, k, conf]);

  return (
    <div style={{ minHeight: "100vh", background: COLORS.bg, color: COLORS.text, fontFamily: FONT_SANS }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
        input[type=range]{-webkit-appearance:none;appearance:none;background:rgba(233,228,216,0.12);border-radius:99px;outline:none;}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;height:16px;width:16px;border-radius:50%;background:${COLORS.accent};cursor:pointer;border:none;box-shadow:0 0 0 4px rgba(232,168,56,0.18);}
        input[type=range]::-moz-range-thumb{height:16px;width:16px;border-radius:50%;background:${COLORS.accent};cursor:pointer;border:none;}
      `}</style>

      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "34px 20px 56px" }}>
        <div style={{ marginBottom: 26 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                background: COLORS.accent,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, color: COLORS.bg, fontSize: 15 }}>A</span>
            </div>
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 12,
                letterSpacing: 2,
                color: COLORS.muted,
                textTransform: "uppercase",
              }}
            >
              Aegis · Risk &amp; Sermaye Modeli
            </span>
          </div>
          <h1
            style={{
              fontFamily: FONT_DISPLAY,
              fontSize: 30,
              fontWeight: 600,
              margin: "14px 0 10px",
              lineHeight: 1.08,
            }}
          >
            Teminat sınırsız değil — <span style={{ color: COLORS.accent }}>fiyatlanmış</span> bir garanti.
          </h1>
          <p style={{ fontFamily: FONT_SANS, fontSize: 14.5, color: COLORS.muted, maxWidth: 640, lineHeight: 1.5 }}>
            Tek sabit depozito sorununu çöz: dağınık riski çeşitlendirmeyle, topluca-çökme riskini kaldıraç tavanı + ortak
            havuzla yönet. Parametreleri kaydır, gereken sermayeyi canlı gör.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 20 }}>
          <div
            style={{
              background: COLORS.panel,
              border: `1px solid ${COLORS.border}`,
              borderRadius: 16,
              padding: "22px 22px 10px",
            }}
          >
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 11,
                letterSpacing: 1.4,
                textTransform: "uppercase",
                color: COLORS.faint,
                marginBottom: 18,
              }}
            >
              Parametreler
            </div>
            <Slider label="Hata oranı (p)" display={p.toFixed(1) + "%"} min={0.1} max={10} step={0.1} value={p} onChange={setP} caption="Sağlayıcının geçerli şikâyet oranı" />
            <Slider label="İş başına kapsam (c)" display={"$" + c} min={1} max={100} step={1} value={c} onChange={setC} caption="Bir iş ters giderse ödenecek üst sınır" />
            <Slider label="Aynı anda aktif iş (N)" display={fmtInt(N)} min={10} max={10000} step={10} value={N} onChange={setN} caption="Sağlayıcının o an taşıdığı eşzamanlı yük" />
            <Slider label="Kaldıraç (k)" display={k + "×"} min={1} max={50} step={1} value={k} onChange={setK} caption="Teminatın kaç katı maruziyete izin verilir — güven = yüksek k" />
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontFamily: FONT_SANS, fontSize: 13, color: COLORS.muted, marginBottom: 9 }}>
                Güven seviyesi (ödeme gücü)
              </div>
              <div className="flex" style={{ gap: 7 }}>
                {[
                  ["%99.5", 0.995],
                  ["%99.9", 0.999],
                  ["%99.99", 0.9999],
                  ["%99.999", 0.99999],
                ].map(([labv, val]) => (
                  <button
                    key={labv}
                    onClick={() => setConf(val)}
                    style={{
                      flex: 1,
                      padding: "9px 0",
                      borderRadius: 9,
                      cursor: "pointer",
                      fontFamily: FONT_MONO,
                      fontSize: 12,
                      background: conf === val ? COLORS.accent : "transparent",
                      color: conf === val ? COLORS.bg : COLORS.muted,
                      border: `1px solid ${conf === val ? COLORS.accent : COLORS.border}`,
                      fontWeight: conf === val ? 600 : 400,
                    }}
                  >
                    {labv}
                  </button>
                ))}
              </div>
              <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: COLORS.faint, marginTop: 6 }}>
                %99.5 ≈ Solvency II · %99.9 ≈ Basel · sigortada taban buralardan başlar
              </div>
            </div>
            <Slider label="Prim yükü" display={load + "%"} min={0} max={200} step={10} value={load} onChange={setLoad} caption="Beklenen kaybın üstüne eklenen pay (varyans + sermaye + havuz)" />
          </div>

          <div className="grid grid-cols-1" style={{ gap: 14 }}>
            <div className="grid grid-cols-2" style={{ gap: 14 }}>
              <Stat big label="Gereken teminat" value={fmtUSD(m.bondReq)} color={COLORS.accent} sub="bireysel bond" />
              <Stat big label="Sermaye verimliliği" value={m.capEff.toFixed(1) + "×"} color={COLORS.teal} sub="tam teminata karşı" />
            </div>
            <div className="grid grid-cols-2" style={{ gap: 14 }}>
              <Stat label="İş başına prim" value={fmtUSD(m.premPerJob)} sub={"hizmet bedelinin %" + m.premPct.toFixed(1) + "'i"} />
              <Stat label="En kötü: topluca çökme" value={fmtUSD(m.worst)} color={COLORS.danger} sub="N × c" />
            </div>
            <div className="grid grid-cols-2" style={{ gap: 14 }}>
              <Stat label="Normal beklenen kayıp" value={fmtUSD(m.expectedLoss)} sub={"≈ " + fmtInt(m.qFail) + " hata @ güven"} />
              <Stat label="Havuz yedeği (kuyruk)" value={fmtUSD(m.residual)} sub="bond üstü korelasyon riski" />
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: 20,
            borderRadius: 14,
            padding: "16px 18px",
            background: m.levBinding ? "rgba(217,113,78,0.10)" : "rgba(95,179,163,0.10)",
            border: `1px solid ${m.levBinding ? "rgba(217,113,78,0.35)" : "rgba(95,179,163,0.35)"}`,
            display: "flex",
            gap: 14,
            alignItems: "flex-start",
          }}
        >
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: 1,
              padding: "5px 9px",
              borderRadius: 6,
              whiteSpace: "nowrap",
              background: m.levBinding ? COLORS.danger : COLORS.teal,
              color: COLORS.bg,
            }}
          >
            {m.levBinding ? "KORELASYON" : "DAĞINIK"}
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.text, lineHeight: 1.5 }}>
            {m.levBinding
              ? "Teminatı topluca-çökme riski belirliyor (N·c/k). Düşürmek için: güveni/kaldıracı (k) artır, kapsamı (c) küçült ya da eşzamanlı işi (N) sınırla. Aradaki kuyruğu ortak havuz yedekler."
              : "Çeşitlendirme işliyor — teminat, topluca-çökme tavanının çok altında. Çok sermaye-verimli bölgedesin; bond'u dağınık risk belirliyor."}
          </div>
        </div>

        <div
          style={{
            marginTop: 20,
            background: COLORS.panel,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 16,
            padding: "20px 18px 12px",
          }}
        >
          <div className="flex items-center justify-between" style={{ marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
            <div
              style={{
                fontFamily: FONT_SANS,
                fontSize: 11,
                letterSpacing: 1.2,
                textTransform: "uppercase",
                color: COLORS.faint,
              }}
            >
              Teminat ihtiyacı — iş sayısına göre
            </div>
            <div className="flex" style={{ gap: 16 }}>
              <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: COLORS.muted }}>
                <span style={{ display: "inline-block", width: 11, height: 2, background: COLORS.teal, marginRight: 6, verticalAlign: "middle" }} />
                Dağınık risk
              </span>
              <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: COLORS.muted }}>
                <span style={{ display: "inline-block", width: 11, height: 2, background: COLORS.accent, marginRight: 6, verticalAlign: "middle" }} />
                Korelasyon (N·c/k)
              </span>
            </div>
          </div>
          <BondChart p={p} c={c} k={k} conf={conf} N={N} />
          <div style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: COLORS.faint, lineHeight: 1.5, marginTop: 6 }}>
            Gereken teminat = iki eğrinin üst zarfı. Kesiştikleri yerde rejim değişir: solda çeşitlendirme (verimli), sağda
            korelasyon (sermaye-yoğun) baskın.
          </div>
        </div>

        <div
          style={{
            marginTop: 20,
            background: COLORS.panel,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 16,
            padding: "22px 22px 18px",
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontSize: 11,
              letterSpacing: 1.4,
              textTransform: "uppercase",
              color: COLORS.faint,
              marginBottom: 4,
            }}
          >
            Adım 2 · Sağlayıcı başabaş analizi
          </div>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 600, margin: "0 0 8px", lineHeight: 1.1 }}>
            Teminat kilitlemek sağlayıcıya değer mi?
          </h2>
          <p style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.muted, maxWidth: 640, lineHeight: 1.5 }}>
            Mantık: buyer'ın ödediği primdeki "yük" (load), sağlayıcının sermaye kilitleme karşılığıdır. Bu marj × hacim,
            bond'un fırsat maliyetini aşıyorsa bonding kârlı. (Sağlayıcı kendi bond'uyla self-underwrite varsayımı.)
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 20, marginTop: 18 }}>
            <div>
              <Slider label="Tamamlanan iş / gün (q)" display={fmtInt(q)} min={10} max={50000} step={10} value={q} onChange={setQ} caption="İş akış hızı — N (aynı anda açık) ile farklı bir şey" />
              <Slider label="Kilitli teminatın getirisi (r)" display={r.toFixed(1) + "% APY"} min={0} max={15} step={0.5} value={r} onChange={setR} caption="Bond'u başka yerde değerlendirseydi kazanacağı yıllık getiri (fırsat maliyeti)" />
            </div>
            <div className="grid grid-cols-1" style={{ gap: 14 }}>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat big label="Net yıllık fayda" value={fmtUSD(m.netAnnual)} color={m.profitable ? COLORS.teal : COLORS.danger} sub="marj − sermaye maliyeti" />
                <Stat big label="Bond getirisi" value={(m.bondYieldPct >= 100 ? m.bondYieldPct.toFixed(0) : m.bondYieldPct.toFixed(1)) + "%"} color={m.bondYieldPct > r ? COLORS.teal : COLORS.danger} sub={"r = %" + r.toFixed(1) + "'i aşmalı"} />
              </div>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat label="Yıllık net marj" value={fmtUSD(m.annualMargin)} sub="güven primi (load) × hacim" />
                <Stat label="Teminatın yıllık maliyeti" value={fmtUSD(m.annualCapitalCost)} sub="bond × r" />
              </div>
              <Stat label="Başabaş hacmi" value={!isFinite(m.breakevenPerDay) ? "—" : m.breakevenPerDay < 1 ? "<1 / gün" : fmtInt(Math.ceil(m.breakevenPerDay)) + " / gün"} sub="bu hacmi aşınca bonding kâra geçer" />
            </div>
          </div>

          <div
            style={{
              marginTop: 18,
              borderRadius: 12,
              padding: "14px 16px",
              background: m.profitable ? "rgba(95,179,163,0.10)" : "rgba(217,113,78,0.10)",
              border: `1px solid ${m.profitable ? "rgba(95,179,163,0.35)" : "rgba(217,113,78,0.35)"}`,
              display: "flex",
              gap: 14,
              alignItems: "flex-start",
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 1,
                padding: "5px 9px",
                borderRadius: 6,
                whiteSpace: "nowrap",
                background: m.profitable ? COLORS.teal : COLORS.danger,
                color: COLORS.bg,
              }}
            >
              {m.profitable ? "KÂRLI" : "ZARARLI"}
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.text, lineHeight: 1.5 }}>
              {m.profitable
                ? "Locked sermaye, prim marjıyla fazlasıyla geri dönüyor — bonding sağlayıcı için rasyonel. Düşük bond + yüksek hacim bu sonucu güçlendirir."
                : "Prim marjı, kilitlenen sermayenin maliyetini karşılamıyor. Çözüm: hacmi (q) artır, primi (load) yükselt ya da kaldıracı (k) artırıp gereken teminatı düşür."}
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: 20,
            background: COLORS.panel,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 16,
            padding: "22px 22px 18px",
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontSize: 11,
              letterSpacing: 1.4,
              textTransform: "uppercase",
              color: COLORS.faint,
              marginBottom: 4,
            }}
          >
            Adım 3 · Tokenomics &amp; Founder Ekonomisi
          </div>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 600, margin: "0 0 8px", lineHeight: 1.1 }}>
            Token: değer-yakalama ve finansman motoru
          </h2>
          <p style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.muted, maxWidth: 660, lineHeight: 1.5 }}>
            Teminat USDC'de kalır — token DEĞİL (sağlam tasarım). Token'ın işi: governance · prim gelirinden fee capture ·
            iki taraflı pazarı başlatan teşvikler · havuz staking koordinasyonu. Erken finansman raise'ten gelir; fee geliri
            yıllarca cüzi olacak.
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 20, marginTop: 18 }}>
            <div>
              <Slider label="FDV — lansman ($M)" display={"$" + fdv + "M"} min={2} max={200} step={1} value={fdv} onChange={setFdv} caption="Tam seyreltilmiş değerleme — revenue yokken anlatıyla fiyatlanır" />
              <Slider label="Satılan arz (raise %)" display={soldPct + "%"} min={5} max={30} step={1} value={soldPct} onChange={setSoldPct} caption="Pre-sale/private'da satılan token oranı" />
              <Slider label="Founder/ekip tahsisi" display={founderPct + "%"} min={5} max={25} step={1} value={founderPct} onChange={setFounderPct} caption="Vesting: 4 yıl, 1 yıl cliff" />
              <Slider label="Yıllık ekip/ops gideri" display={"$" + fmtInt(burn) + "K"} min={100} max={3000} step={50} value={burn} onChange={setBurn} caption="Maaşlar, advisor, altyapı, audit" />
              <Slider label="Fee capture (gelirin token'a payı)" display={feeCapture + "%"} min={0} max={100} step={5} value={feeCapture} onChange={setFeeCapture} caption="Protokol marjının hazineye/staker'a akan kısmı" />

              <div style={{ marginTop: 4 }}>
                <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: COLORS.muted, marginBottom: 8 }}>Arz dağılımı</div>
                <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden" }}>
                  <div style={{ width: founderPct + "%", background: COLORS.accent }} />
                  <div style={{ width: soldPct + "%", background: COLORS.teal }} />
                  <div style={{ width: m.ecoPct + "%", background: COLORS.muted }} />
                </div>
                <div className="flex" style={{ justifyContent: "space-between", marginTop: 7 }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: COLORS.accent }}>Founder {founderPct}%</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: COLORS.teal }}>Yatırımcı {soldPct}%</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: COLORS.muted }}>Ekosistem/hazine {m.ecoPct}%</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1" style={{ gap: 14 }}>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat big label="Toplanan (raise)" value={fmtUSDc(m.raiseUSD)} color={COLORS.teal} sub="satılan % × FDV" />
                <Stat big label="Runway" value={m.runwayYears.toFixed(1) + " yıl"} color={COLORS.accent} sub="raise / yıllık gider" />
              </div>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat label="Founder tahsisi (kâğıt, FD)" value={fmtUSDc(m.founderValueUSD)} sub="vesting öncesi tam değer" />
                <Stat label="Founder ~yıllık (vesting)" value={fmtUSDc(m.founderAnnualVested)} sub="1 yıl cliff sonrası, 4 yıla yayılı" />
              </div>
              <Stat label="Yıllık fee → hazine" value={fmtUSDc(m.annualTokenRevenue)} sub="protokol marjı × fee capture — erken dönemde cüzi" />
            </div>
          </div>

          <div
            style={{
              marginTop: 18,
              borderRadius: 12,
              padding: "14px 16px",
              background: "rgba(232,168,56,0.08)",
              border: "1px solid rgba(232,168,56,0.30)",
              display: "flex",
              gap: 14,
              alignItems: "flex-start",
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 1,
                padding: "5px 9px",
                borderRadius: 6,
                whiteSpace: "nowrap",
                background: COLORS.accent,
                color: COLORS.bg,
              }}
            >
              DÜRÜST NOT
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.text, lineHeight: 1.5 }}>
              Founder upside gerçek ama kâğıt + vesting'li — likidite anında değil, 4 yıla yayılı ve token değerini korursa
              anlamlı. Erken parayı raise getiriyor, fee değil. FDV revenue yokken anlatıyla fiyatlanır; bunu kalıcı kılan tek
              şey, protokolün bir gün gerçekten kullanılması. Token motoru çalışır — yakıtı, ürünün önemli olması.
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: 20,
            background: COLORS.panel,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 16,
            padding: "22px 22px 18px",
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontSize: 11,
              letterSpacing: 1.4,
              textTransform: "uppercase",
              color: COLORS.faint,
              marginBottom: 4,
            }}
          >
            Adım 4 · Havuz stres testi · korelasyon
          </div>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 600, margin: "0 0 8px", lineHeight: 1.1 }}>
            Sağlayıcılar bağımsız mı, yoksa birlikte mi çöker?
          </h2>
          <p style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.muted, maxWidth: 660, lineHeight: 1.5 }}>
            Havuzun küçük kalması, çöküşlerin bağımsız olmasına bağlı. Ama hepsi aynı buluta / model'e / şoka bağlıysa
            birlikte çökerler — korelasyon, çeşitlendirmeyi yok eder. Tek-faktör (Vasicek) modeli: seçtiğin güven
            seviyesinde, korelasyon altında en kötü kaç sağlayıcı aynı anda batar?
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2" style={{ gap: 20, marginTop: 18 }}>
            <div>
              <Slider label="Bonded sağlayıcı sayısı" display={fmtInt(nProv)} min={10} max={500} step={5} value={nProv} onChange={setNProv} caption="Ağdaki teminat yatırmış sağlayıcı sayısı" />
              <Slider label="Toplam maruziyet ($M)" display={"$" + eTotal + "M"} min={1} max={100} step={1} value={eTotal} onChange={setETotal} caption="Tüm sağlayıcıların kapsadığı toplam değer" />
              <Slider label="Konsantrasyon (Zipf α)" display={alpha.toFixed(1)} min={0.5} max={2} step={0.1} value={alpha} onChange={setAlpha} caption="Yüksek = birkaç dev sağlayıcı baskın" />
              <Slider label="Sağlayıcı çökme olasılığı (yıllık)" display={pf.toFixed(1) + "%"} min={0.5} max={15} step={0.5} value={pf} onChange={setPf} caption="Tek bir sağlayıcının komple batma/exit olasılığı" />
              <Slider label="Korelasyon (ρ)" display={rho.toFixed(2)} min={0} max={0.6} step={0.02} value={rho} onChange={setRho} caption="0 = bağımsız · yüksek = ortak şok (aynı bulut/model/veri)" />
              <Slider label="Havuz sermayesi (% maruziyet)" display={poolPct + "%"} min={1} max={50} step={1} value={poolPct} onChange={setPoolPct} caption="Reasürans havuzunun büyüklüğü" />
              <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: COLORS.faint, marginTop: 2 }}>
                Güven = risk bölümüyle aynı · Kaldıraç k={k}× · bireysel teminat = maruziyet ÷ k.
              </div>
            </div>

            <div className="grid grid-cols-1" style={{ gap: 14 }}>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat big label="Stres açığı / fazlası" value={fmtUSDc(pool.poolUSD - pool.reqPool)} color={pool.solvent ? COLORS.teal : COLORS.danger} sub="havuz − gereken" />
                <Stat big label="En kötü eşzamanlı çöküş" value={fmtInt(pool.impliedK) + " / " + fmtInt(nProv)} color={COLORS.accent} sub="güven + korelasyon altında" />
              </div>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat label="Gereken havuz" value={fmtUSDc(pool.reqPool)} sub="VaR @ güven seviyesi" />
                <Stat label="Mevcut havuz" value={fmtUSDc(pool.poolUSD)} sub={poolPct + "% × maruziyet"} />
              </div>
              <div className="grid grid-cols-2" style={{ gap: 14 }}>
                <Stat label="En kötü çöken oran" value={(pool.pWorst * 100).toFixed(0) + "%"} sub={"bağımsızda ≈ " + pf.toFixed(1) + "%"} />
                <Stat label="Sistem sermaye verimliliği" value={pool.systemEff.toFixed(1) + "×"} sub="maruziyet / (teminat + havuz)" />
              </div>
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="flex items-center" style={{ gap: 8, marginBottom: 8 }}>
              <span style={{ display: "inline-block", width: 16, height: 2, background: COLORS.danger, verticalAlign: "middle" }} />
              <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: COLORS.muted }}>Gereken havuz, korelasyona göre — çizgi havuzu aşınca ÇÖKER</span>
            </div>
            <PoolChart chart={pool.chart} poolUSD={pool.poolUSD} rho={rho} />
          </div>

          <div
            style={{
              marginTop: 14,
              borderRadius: 12,
              padding: "14px 16px",
              background: pool.solvent ? "rgba(95,179,163,0.10)" : "rgba(217,113,78,0.10)",
              border: `1px solid ${pool.solvent ? "rgba(95,179,163,0.35)" : "rgba(217,113,78,0.35)"}`,
              display: "flex",
              gap: 14,
              alignItems: "flex-start",
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 1,
                padding: "5px 9px",
                borderRadius: 6,
                whiteSpace: "nowrap",
                background: pool.solvent ? COLORS.teal : COLORS.danger,
                color: COLORS.bg,
              }}
            >
              {pool.solvent ? "DAYANIR" : "ÇÖKER"}
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 13.5, color: COLORS.text, lineHeight: 1.5 }}>
              {pool.solvent
                ? `Bu korelasyon ve güven seviyesinde havuz yetiyor (en kötü ~${fmtInt(pool.impliedK)} eşzamanlı çöküş). ρ'yu yukarı çek — gereken havuzun ne kadar hızlı patladığını gör.`
                : `Korelasyon, en kötü senaryoda ~${fmtInt(pool.impliedK)}/${fmtInt(nProv)} sağlayıcıyı birlikte batırıyor; havuz bunu karşılamıyor. Asıl ders: ρ=0'da havuz, ~%${pf.toFixed(0)} kayba göre küçücük yeter; ama ρ arttıkça gereken havuz patlar — çeşitlendirme korelasyonla buharlaşır. Korunma: sağlayıcı çeşitliliği (farklı bulut/model), ρ'yu düşüren teşvikler, ya da çok daha büyük havuz.`}
            </div>
          </div>
        </div>

        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: COLORS.faint, marginTop: 18, lineHeight: 1.6 }}>
          v0.5 · illüstratif model · Poisson + Zipf + tek-faktör (Vasicek) korelasyon · solvency tabanı Solvency II / Basel.
          Sıradaki: emisyon/vesting takvimi · gerçek hata-oranı verisiyle kalibrasyon · ürün/kontrat mimarisi.
        </div>
      </div>
    </div>
  );
}
