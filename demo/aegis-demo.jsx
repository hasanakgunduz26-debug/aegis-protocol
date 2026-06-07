import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  ShieldCheck, Activity, AlertTriangle, Coins, TrendingUp,
  Play, Pause, RotateCcw, Zap, Server, Bot, ArrowRight, Gauge,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Aegis — interactive prototype.                                     */
/*  Simulates the on-chain flow the M1 contracts implement & pass      */
/*  tests for: provider posts a USDC bond -> buyer opens SLA coverage  */
/*  on each job (premium -> pool) -> most jobs settle (reputation up)  */
/*  -> some breach -> claim filed -> challenge window -> claim paid     */
/*  from the bond (reputation down). Live on Arc testnet is M2.        */
/* ------------------------------------------------------------------ */

const C = {
  bg: "#0B0E13", panel: "#10141B", panel2: "#161B24", line: "#232B38",
  text: "#EAE5D9", dim: "#8A93A2", faint: "#586273",
  gold: "#E0A92E", green: "#4BBF87", red: "#E0614B", blue: "#5AA6E0",
};
const F = {
  display: "'Fraunces', Georgia, serif",
  mono: "'IBM Plex Mono', ui-monospace, monospace",
  sans: "'IBM Plex Sans', system-ui, sans-serif",
};

const LEVERAGE = 10;
const PREMIUM_RATE = 0.09; // premium as % of coverage (expected loss + load)
const BREACH_PROB = 0.06; // simulated SLA breach rate
const CLAIM_WEIGHT = 5; // reputation: a paid claim weighs 5x a success
const TICK_MS = 1500;
const CHALLENGE_MS = 2600; // optimistic challenge window before payout
const FEED_CAP = 26;
const HIST_CAP = 60;

const usd = (n) =>
  "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1000) return "$" + (v / 1000).toFixed(1).replace(/\.0$/, "") + "K";
  return "$" + v.toFixed(2);
};
const rand = (a, b) => a + Math.random() * (b - a);

function freshSim(bond) {
  return {
    bond, locked: 0, pool: 0, premiums: 0, slashed: 0,
    jobs: 0, successes: 0, claims: 0, topups: 0,
    pending: [], events: [], hist: [{ pool: 0, rep: 5000 }],
    last: null, full: false, _id: 0,
  };
}
const repOf = (s) =>
  s.successes + s.claims === 0 ? 5000
    : Math.round((s.successes * 10000) / (s.successes + CLAIM_WEIGHT * s.claims));

/* tiny dependency-free sparkline */
function Spark({ data, color, h = 34 }) {
  if (!data || data.length < 2) return <div style={{ height: h }} />;
  const w = 120;
  const min = Math.min(...data), max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - 3 - ((v - min) / span) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h }}>
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="1.6"
        strokeLinejoin="round" strokeLinecap="round" opacity="0.9" />
      <circle cx={w} cy={pts[pts.length - 1].split(",")[1]} r="2.2" fill={color} />
    </svg>
  );
}

function Stat({ label, value, sub, color, big }) {
  return (
    <div className="flex flex-col" style={{ minWidth: 0 }}>
      <span style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: "0.12em", color: C.faint, textTransform: "uppercase" }}>
        {label}
      </span>
      <span style={{ fontFamily: F.display, fontSize: big ? 22 : 16.5, fontWeight: 500, color: color || C.text, lineHeight: 1.15, marginTop: 3, whiteSpace: "nowrap" }}>
        {value}
      </span>
      {sub && <span style={{ fontFamily: F.mono, fontSize: 10, color: C.dim, marginTop: 2 }}>{sub}</span>}
    </div>
  );
}

export default function AegisDemo() {
  const [bondInput, setBondInput] = useState(5000);
  const [appliedBond, setAppliedBond] = useState(5000);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [sim, setSim] = useState(() => freshSim(5000));
  const [flash, setFlash] = useState(null); // 'ok' | 'breach'
  const forceBreach = useRef(false);

  const reset = useCallback((b) => { setSim(freshSim(b)); setFlash(null); }, []);

  const tick = useCallback(() => {
    const now = Date.now();
    setSim((s) => {
      let { bond, locked, pool, premiums, slashed, jobs, successes, claims, topups } = s;
      let pending = [...s.pending];
      let events = s.events;
      const add = (type, text, amt) => {
        events = [{ id: s._id + "-" + now + "-" + Math.random().toString(36).slice(2, 6), type, text, amt, t: now }, ...events].slice(0, FEED_CAP);
      };

      // 1) finalize pending claims past the challenge window
      const stillPending = [];
      for (const p of pending) {
        if (now - p.filedAt >= CHALLENGE_MS / speed) {
          const paid = Math.min(p.amount, bond);
          bond -= paid; locked = Math.max(0, locked - p.amount); slashed += paid; claims += 1;
          add("paid", `Claim paid → Researcher made whole`, paid);
        } else stillPending.push(p);
      }
      pending = stillPending;

      // keep the provider solvent so the demo keeps running
      if (bond < appliedBond * 0.35) {
        const top = appliedBond - bond;
        bond += top; topups += 1;
        add("topup", `DataOracle topped up its bond`, top);
      }

      // 2) a new job arrives
      const value = rand(2, 24);
      const coverage = value;
      const premium = coverage * PREMIUM_RATE;
      const capacity = bond * LEVERAGE - locked;
      let full = false, last = s.last;

      if (coverage > capacity) {
        full = true;
        add("full", `Capacity full — provider must add bond`);
      } else {
        pool += premium; premiums += premium; jobs += 1;
        const breach = forceBreach.current || Math.random() < BREACH_PROB;
        forceBreach.current = false;
        const id = s._id + 1;
        if (breach) {
          locked += coverage;
          pending.push({ id, amount: coverage, filedAt: now });
          add("breach", `SLA breach — claim filed (challenge window)`, coverage);
          last = { id, value, outcome: "breach" };
        } else {
          successes += 1;
          add("ok", `Job settled — SLA met`, value);
          last = { id, value, outcome: "ok" };
        }
      }

      const repNow = repOf({ successes, claims });
      const hist = [...s.hist, { pool, rep: repNow }].slice(-HIST_CAP);

      return { ...s, bond, locked, pool, premiums, slashed, jobs, successes, claims, topups, pending, events, hist, last, full, _id: s._id + 1 };
    });
  }, [speed, appliedBond]);

  // drive the simulation
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(tick, TICK_MS / speed);
    return () => clearInterval(iv);
  }, [running, speed, tick]);

  // flash the provider node on each settled/breached job
  useEffect(() => {
    if (!sim.last) return;
    setFlash(sim.last.outcome);
    const t = setTimeout(() => setFlash(null), 850 / speed);
    return () => clearTimeout(t);
  }, [sim.last, speed]);

  const rep = repOf(sim);
  const capacity = sim.bond * LEVERAGE - sim.locked;
  const poolHist = sim.hist.map((h) => h.pool);
  const repHist = sim.hist.map((h) => h.rep);
  const lossRatio = sim.premiums > 0 ? (sim.slashed / sim.premiums) * 100 : 0;

  const evColor = (t) =>
    ({ ok: C.green, breach: C.red, paid: C.red, full: C.gold, topup: C.blue }[t] || C.dim);
  const evDot = (t) =>
    ({ ok: C.green, breach: C.red, paid: C.gold, full: C.gold, topup: C.blue }[t] || C.dim);

  const card = { background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14 };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: F.sans, WebkitFontSmoothing: "antialiased" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
        @keyframes aegisDot { 0%{left:6%;opacity:0} 12%{opacity:1} 88%{opacity:1} 100%{left:92%;opacity:0.2} }
        @keyframes aegisIn { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        @keyframes aegisBlink { 0%,100%{opacity:1} 50%{opacity:0.35} }
        @keyframes aegisPulse { 0%{box-shadow:0 0 0 0 rgba(224,169,46,0.35)} 100%{box-shadow:0 0 0 10px rgba(224,169,46,0)} }
        .aegis-feed::-webkit-scrollbar{width:6px} .aegis-feed::-webkit-scrollbar-thumb{background:${C.line};border-radius:3px}
        .aegis-row{animation:aegisIn .35s ease both}
        input[type=range]{-webkit-appearance:none;appearance:none;height:4px;border-radius:4px;background:${C.line};outline:none}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:${C.gold};cursor:pointer;border:2px solid ${C.bg}}
      `}</style>

      <div style={{ maxWidth: 480, margin: "0 auto", padding: "22px 16px 40px" }}>

        {/* header */}
        <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
          <div className="flex items-center" style={{ gap: 9 }}>
            <ShieldCheck size={22} color={C.gold} strokeWidth={1.8} />
            <span style={{ fontFamily: F.display, fontSize: 23, fontWeight: 600, letterSpacing: "0.01em" }}>Aegis</span>
          </div>
          <div className="flex items-center" style={{ gap: 6 }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: running ? C.green : C.faint, animation: running ? "aegisBlink 1.4s infinite" : "none" }} />
            <span style={{ fontFamily: F.mono, fontSize: 10, color: C.dim, letterSpacing: "0.08em" }}>
              {running ? "LIVE" : "PAUSED"}
            </span>
          </div>
        </div>
        <p style={{ color: C.dim, fontSize: 12.5, lineHeight: 1.5, margin: "0 0 18px" }}>
          The trust &amp; insurance layer for AI-agent payments — on <span style={{ color: C.text }}>Arc</span>.
          Providers stake a USDC bond; every job can be covered by an SLA. Breaches pay out automatically.
        </p>

        {/* the two agents + flow */}
        <div style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div className="flex items-center justify-between">
            {/* buyer */}
            <div className="flex flex-col items-center" style={{ width: 96 }}>
              <div style={{ width: 46, height: 46, borderRadius: 12, background: C.panel2, border: `1px solid ${C.line}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Bot size={22} color={C.blue} strokeWidth={1.7} />
              </div>
              <span style={{ fontSize: 12, marginTop: 7, fontWeight: 500 }}>Researcher</span>
              <span style={{ fontFamily: F.mono, fontSize: 9.5, color: C.faint }}>buyer agent</span>
            </div>

            {/* flow line */}
            <div style={{ flex: 1, position: "relative", height: 40, margin: "0 4px" }}>
              <div style={{ position: "absolute", top: 19, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, ${C.line}, ${C.faint}, ${C.line})` }} />
              {sim.last && (
                <span key={sim.last.id}
                  style={{
                    position: "absolute", top: 13, width: 14, height: 14, borderRadius: "50%",
                    background: sim.last.outcome === "breach" ? C.red : C.gold,
                    boxShadow: `0 0 10px ${sim.last.outcome === "breach" ? C.red : C.gold}`,
                    animation: `aegisDot ${1.1 / speed}s ease-out`,
                  }} />
              )}
              <ArrowRight size={13} color={C.faint} style={{ position: "absolute", top: 13, right: -2 }} />
              <span style={{ position: "absolute", top: 24, left: 0, right: 0, textAlign: "center", fontFamily: F.mono, fontSize: 9, color: C.faint }}>
                pay + cover
              </span>
            </div>

            {/* provider */}
            <div className="flex flex-col items-center" style={{ width: 96 }}>
              <div style={{
                width: 46, height: 46, borderRadius: 12, background: C.panel2,
                border: `1px solid ${flash === "ok" ? C.green : flash === "breach" ? C.red : C.line}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "border-color .25s", animation: flash === "ok" ? "aegisPulse 1s" : "none",
              }}>
                <Server size={22} color={flash === "breach" ? C.red : C.green} strokeWidth={1.7} />
              </div>
              <span style={{ fontSize: 12, marginTop: 7, fontWeight: 500 }}>DataOracle</span>
              <span style={{ fontFamily: F.mono, fontSize: 9.5, color: C.faint }}>bonded provider</span>
            </div>
          </div>
        </div>

        {/* headline metrics */}
        <div style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div className="grid grid-cols-3" style={{ gap: 10 }}>
            <Stat big label="Bond" value={money(sim.bond)} sub={`cap ${money(capacity)}`} color={C.gold} />
            <Stat big label="Reputation" value={(rep / 100).toFixed(1) + "%"} sub={`${sim.successes}✓ / ${sim.claims} claims`} color={rep >= 5000 ? C.green : C.red} />
            <Stat big label="Pool" value={money(sim.pool)} sub={"premiums"} color={C.blue} />
          </div>
          <div className="grid grid-cols-2" style={{ gap: 12, marginTop: 14 }}>
            <div>
              <span style={{ fontFamily: F.mono, fontSize: 9.5, color: C.faint, letterSpacing: "0.1em" }}>POOL BALANCE</span>
              <Spark data={poolHist} color={C.blue} />
            </div>
            <div>
              <span style={{ fontFamily: F.mono, fontSize: 9.5, color: C.faint, letterSpacing: "0.1em" }}>REPUTATION</span>
              <Spark data={repHist} color={rep >= 5000 ? C.green : C.red} />
            </div>
          </div>
        </div>

        {/* secondary metrics */}
        <div style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div className="grid grid-cols-4" style={{ gap: 8 }}>
            <Stat label="Jobs" value={sim.jobs} />
            <Stat label="Settled" value={sim.successes} color={C.green} />
            <Stat label="Claims" value={sim.claims} color={C.red} />
            <Stat label="In-flight" value={sim.pending.length} color={sim.pending.length ? C.gold : C.dim} />
          </div>
          <div className="grid grid-cols-3" style={{ gap: 8, marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.line}` }}>
            <Stat label="Premiums" value={money(sim.premiums)} color={C.blue} />
            <Stat label="Paid out" value={money(sim.slashed)} color={C.red} />
            <Stat label="Loss ratio" value={lossRatio.toFixed(0) + "%"} sub={lossRatio < 100 ? "solvent" : "underwater"} color={lossRatio < 100 ? C.green : C.red} />
          </div>
        </div>

        {/* activity feed */}
        <div style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div className="flex items-center" style={{ gap: 7, marginBottom: 10 }}>
            <Activity size={14} color={C.dim} />
            <span style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: "0.12em", color: C.dim, textTransform: "uppercase" }}>Activity</span>
          </div>
          <div className="aegis-feed" style={{ maxHeight: 230, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
            {sim.events.length === 0 && <span style={{ color: C.faint, fontSize: 12 }}>Waiting for jobs…</span>}
            {sim.events.map((e) => (
              <div key={e.id} className="aegis-row flex items-center justify-between" style={{ gap: 8 }}>
                <div className="flex items-center" style={{ gap: 9, minWidth: 0 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: evDot(e.type), flexShrink: 0 }} />
                  <span style={{ fontSize: 12.5, color: e.type === "breach" || e.type === "paid" ? C.text : C.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {e.text}
                  </span>
                </div>
                {e.amt != null && (
                  <span style={{ fontFamily: F.mono, fontSize: 11.5, color: evColor(e.type), flexShrink: 0 }}>
                    {e.type === "paid" || e.type === "breach" ? "−" : "+"}{usd(e.amt).slice(1)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* controls */}
        <div style={{ ...card, padding: 16 }}>
          <div className="flex items-center" style={{ gap: 8, marginBottom: 14 }}>
            <button onClick={() => setRunning((r) => !r)}
              className="flex items-center justify-center"
              style={{ flex: 1, gap: 7, padding: "11px 0", borderRadius: 10, border: "none", cursor: "pointer",
                background: running ? C.panel2 : C.gold, color: running ? C.text : "#1a1407", fontFamily: F.sans, fontWeight: 600, fontSize: 13.5 }}>
              {running ? <Pause size={15} /> : <Play size={15} />}{running ? "Pause" : "Play"}
            </button>
            <button onClick={() => { forceBreach.current = true; if (!running) tick(); }}
              className="flex items-center justify-center"
              style={{ flex: 1, gap: 7, padding: "11px 0", borderRadius: 10, cursor: "pointer",
                background: C.panel2, color: C.red, border: `1px solid ${C.line}`, fontFamily: F.sans, fontWeight: 600, fontSize: 13.5 }}>
              <AlertTriangle size={15} /> Inject breach
            </button>
            <button onClick={() => reset(appliedBond)}
              className="flex items-center justify-center"
              style={{ width: 46, padding: "11px 0", borderRadius: 10, cursor: "pointer",
                background: C.panel2, color: C.dim, border: `1px solid ${C.line}` }}>
              <RotateCcw size={15} />
            </button>
          </div>

          <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
            <span className="flex items-center" style={{ gap: 6, fontSize: 12, color: C.dim }}>
              <Coins size={13} color={C.gold} /> Provider bond
            </span>
            <span style={{ fontFamily: F.mono, fontSize: 12.5, color: C.gold }}>{usd(bondInput)}</span>
          </div>
          <input type="range" min={1000} max={25000} step={500} value={bondInput} style={{ width: "100%" }}
            onChange={(e) => { const v = +e.target.value; setBondInput(v); setAppliedBond(v); reset(v); }} />
          <div className="flex items-center justify-between" style={{ marginTop: 14 }}>
            <span className="flex items-center" style={{ gap: 6, fontSize: 12, color: C.dim }}>
              <Gauge size={13} color={C.blue} /> Speed
            </span>
            <div className="flex items-center" style={{ gap: 6 }}>
              {[1, 2, 4].map((s) => (
                <button key={s} onClick={() => setSpeed(s)}
                  style={{ padding: "4px 12px", borderRadius: 8, cursor: "pointer", fontFamily: F.mono, fontSize: 12,
                    background: speed === s ? C.gold : C.panel2, color: speed === s ? "#1a1407" : C.dim,
                    border: `1px solid ${speed === s ? C.gold : C.line}`, fontWeight: 600 }}>
                  {s}×
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between" style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}`, fontFamily: F.mono, fontSize: 10, color: C.faint }}>
            <span>leverage {LEVERAGE}× · premium {(PREMIUM_RATE * 100).toFixed(0)}% · breach {(BREACH_PROB * 100).toFixed(0)}%</span>
          </div>
        </div>

        <p style={{ fontFamily: F.mono, fontSize: 9.5, color: C.faint, lineHeight: 1.6, textAlign: "center", marginTop: 18 }}>
          Interactive prototype — simulates the on-chain Aegis flow.<br />
          Contracts written &amp; tested (M1, 8/8). Live on Arc testnet in M2.
        </p>
      </div>
    </div>
  );
}
