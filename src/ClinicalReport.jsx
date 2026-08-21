/**
 * ClinicalReport.jsx — Interactive Clinical Intelligence Dashboard
 * Apple Health + Epic EHR + Philips IntelliSpace + Bloomberg Terminal aesthetic.
 * Pure SVG + CSS animations. No external charting libraries.
 * Performance: React.memo, IntersectionObserver, requestAnimationFrame, 60 fps.
 */
import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
} from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowLeft, Beaker, Brain, CheckCircle2,
  Clock, Eye, FileText, ListChecks, Printer, ShieldCheck, Sparkles,
  Stethoscope, TrendingDown, TrendingUp, Minus, Zap,
} from "lucide-react";
import "./report.css";

/* ═══════════════════════════════════════════════════════════════════════
   UTILITY FUNCTIONS
   ═══════════════════════════════════════════════════════════════════════ */

function riskNum(level) {
  const l = (level || "").toLowerCase();
  if (l === "critical") return 4;
  if (l === "high") return 3;
  if (l === "elevated") return 2;
  return 1;
}
function riskColor(level) {
  const l = (level || "").toLowerCase();
  if (l === "critical") return "#f43f5e";
  if (l === "high") return "#f97316";
  if (l === "elevated") return "#f59e0b";
  return "#10b981";
}
function statusColor(status) {
  const s = (status || "").toLowerCase();
  if (s === "high") return "#f43f5e";
  if (s === "low") return "#60a5fa";
  if (s === "normal") return "#10b981";
  return "#64748b";
}
function formatClinicianName(name) {
  const value = String(name || "").trim();
  if (!value) return "";
  return /^dr\.?\s/i.test(value) ? value : `Dr. ${value}`;
}
function parseRange(rangeStr) {
  if (!rangeStr) return { low: 0, high: 1 };
  const parts = rangeStr.split(/[–\-]/);
  const low = parseFloat(parts[0]);
  const high = parseFloat(parts[1]);
  return { low: isNaN(low) ? 0 : low, high: isNaN(high) ? 0 : high };
}
function deviationPct(value, low, high) {
  const v = parseFloat(value);
  if (isNaN(v)) return 0;
  if (v > high && high > 0) return ((v - high) / high) * 100;
  if (v < low && low >= 0) return ((low - v) / Math.max(low, 1)) * 100;
  return 0;
}
function likelihoodLabel(confidence) {
  if (confidence >= 81) return "Primary";
  if (confidence >= 61) return "Likely";
  if (confidence >= 31) return "Possible";
  return "Unlikely";
}
function polarToXY(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}
function describeArc(cx, cy, r, startDeg, endDeg) {
  const s = polarToXY(cx, cy, r, startDeg);
  const e = polarToXY(cx, cy, r, endDeg);
  const diff = endDeg - startDeg;
  if (Math.abs(diff) < 0.01) return "";
  const large = diff > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

/* ═══════════════════════════════════════════════════════════════════════
   PERFORMANCE HOOKS
   ═══════════════════════════════════════════════════════════════════════ */

function useScrollReveal(threshold = 0.1) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { threshold }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return [ref, visible];
}

function useCountUp(target, duration = 900, active = true) {
  const [val, setVal] = useState(0);
  const rafRef = useRef(null);
  useEffect(() => {
    if (!active || target == null) return;
    let startTs = null;
    const numTarget = parseFloat(target) || 0;
    const step = (ts) => {
      if (!startTs) startTs = ts;
      const p = Math.min((ts - startTs) / duration, 1);
      setVal(numTarget * (1 - Math.pow(1 - p, 3)));
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration, active]);
  return val;
}

function useAnimAngle(targetAngle, active, duration = 1300) {
  const [angle, setAngle] = useState(-180);
  const rafRef = useRef(null);
  useEffect(() => {
    if (!active) return;
    let st = null;
    const step = (ts) => {
      if (!st) st = ts;
      const p = Math.min((ts - st) / duration, 1);
      setAngle(-180 + (targetAngle + 180) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [targetAngle, active, duration]);
  return angle;
}

/* ═══════════════════════════════════════════════════════════════════════
   TOOLTIP
   ═══════════════════════════════════════════════════════════════════════ */

const CRTooltip = memo(function CRTooltip({ children, content }) {
  const [show, setShow] = useState(false);
  return (
    <div
      className="cr-tooltip-wrap"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
    >
      {children}
      {show && content && (
        <div className="cr-tooltip" role="tooltip">
          {typeof content === "string" ? <p>{content}</p> : content}
        </div>
      )}
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   1. RISK GAUGE — Animated semi-circle arc gauge
   ═══════════════════════════════════════════════════════════════════════ */

const RiskGauge = memo(function RiskGauge({ level }) {
  const [ref, visible] = useScrollReveal(0.4);
  const num = riskNum(level);
  const pct = (num - 1) / 3;
  const targetAngle = -180 + pct * 180;
  const needleAngle = useAnimAngle(targetAngle, visible);
  const color = riskColor(level);
  const cx = 110, cy = 100, r = 82, thick = 20;
  const zones = [
    { start: -180, end: -135, color: "#10b981" },
    { start: -135, end: -90,  color: "#f59e0b" },
    { start: -90,  end: -45,  color: "#f97316" },
    { start: -45,  end: 0,    color: "#f43f5e" },
  ];
  const arcD = describeArc(cx, cy, r, -180, needleAngle);
  const needleRad = ((needleAngle - 90) * Math.PI) / 180;
  const nTip = {
    x: cx + (r - thick / 2) * Math.cos(needleRad),
    y: cy + (r - thick / 2) * Math.sin(needleRad),
  };
  return (
    <div className="cr-gauge-wrap" ref={ref}>
      <svg viewBox="0 0 220 112" className="cr-gauge-svg" aria-label={`Risk: ${level || "Routine"}`} role="img">
        <path d={describeArc(cx, cy, r, -180, 0)} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={thick} />
        {zones.map((z, i) => (
          <path key={i} d={describeArc(cx, cy, r, z.start, z.end)} fill="none" stroke={z.color} strokeWidth={thick - 6} opacity="0.25" />
        ))}
        {arcD && <path d={arcD} fill="none" stroke={color} strokeWidth={thick} strokeLinecap="butt" />}
        <circle cx={cx} cy={cy} r={r - thick - 6} fill="#0a0e1a" />
        {[-135, -90, -45].map((deg, i) => {
          const a = polarToXY(cx, cy, r + thick / 2 + 2, deg);
          const b = polarToXY(cx, cy, r - thick / 2 - 2, deg);
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(0,0,0,0.6)" strokeWidth="1" />;
        })}
        {visible && (
          <>
            <line x1={cx} y1={cy} x2={nTip.x} y2={nTip.y} stroke="white" strokeWidth="2.5" strokeLinecap="round" opacity="0.95" />
            <circle cx={cx} cy={cy} r="5" fill="white" />
            <circle cx={cx} cy={cy} r="2.5" fill={color} />
          </>
        )}
        <text x={cx} y={cy - 14} textAnchor="middle" fontSize="8" fill="rgba(255,255,255,0.35)" fontWeight="700" letterSpacing="2">RISK LEVEL</text>
        <text x={cx} y={cy + 3} textAnchor="middle" fontSize="14" fontWeight="800" fill={color}>{(level || "Routine").toUpperCase()}</text>
        <text x="12" y="107" fontSize="7" fill="#10b981" fontWeight="700">Routine</text>
        <text x="166" y="107" fontSize="7" fill="#f43f5e" fontWeight="700">Critical</text>
      </svg>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   2. PATIENT HERO
   ═══════════════════════════════════════════════════════════════════════ */

const PatientHero = memo(function PatientHero({ report }) {
  const ctx = report.context || {};
  const analysis = report.analysis || {};
  const triage = analysis.pipeline?.triage || {};
  const level = analysis.riskLevel || triage.urgency || "Routine";
  const color = riskColor(level);
  const stats = [
    ctx.age       && { label: "Age",       value: ctx.age },
    ctx.sex       && { label: "Sex",       value: ctx.sex },
    ctx.patientId && { label: "Case ID",   value: ctx.patientId },
    ctx.clinician && { label: "Clinician", value: formatClinicianName(ctx.clinician) },
    report.module && { label: "Module",    value: report.module },
  ].filter(Boolean);

  return (
    <div className="cr-hero" style={{ "--risk-color": color }}>
      <div className="cr-hero-glow" style={{ background: `radial-gradient(ellipse at 20% 50%, ${color}18 0%, transparent 70%)` }} />
      <div className="cr-hero-left">
        <div className="cr-hero-badge" style={{ color, borderColor: `${color}50`, background: `${color}15` }}>
          {level.toUpperCase()} RISK
        </div>
        <h1 className="cr-hero-name">{ctx.patientName || "Patient Report"}</h1>
        {triage.caseType && <p className="cr-hero-casetype">{triage.caseType}</p>}
        <div className="cr-hero-stats">
          {stats.map((s, i) => (
            <div className="cr-hero-stat" key={i}>
              <span className="cr-hero-stat-label">{s.label}</span>
              <span className="cr-hero-stat-value">{s.value}</span>
            </div>
          ))}
        </div>
        {triage.summary && (
          <p className="cr-hero-summary">
            <ShieldCheck size={13} style={{ flexShrink: 0 }} />
            {triage.summary}
          </p>
        )}
      </div>
      <div className="cr-hero-right">
        <RiskGauge level={level} />
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   3. LAB BULLET CHART — Animated reference-range horizontal tracks
   ═══════════════════════════════════════════════════════════════════════ */

function LabBulletRow({ row, visible, delay }) {
  const { low, high } = parseRange(row.range);
  const value = parseFloat(row.value);
  const status = (row.status || "").toLowerCase();
  let wLow = low * 0.55, wHigh = high * 1.45;
  if (wLow === wHigh || wHigh - wLow < 0.01) { wLow = 0; wHigh = Math.max(value * 2, 1); }
  const wSpan = wHigh - wLow || 1;
  const nStart = ((low - wLow) / wSpan) * 100;
  const nWidth = ((high - low) / wSpan) * 100;
  const vPct = Math.min(100, Math.max(0, ((value - wLow) / wSpan) * 100));
  const mColor = statusColor(row.status);
  const tooltip = (
    <div className="cr-lab-tip">
      <strong>{row.label}</strong>
      <p>Value: <b style={{ color: mColor }}>{row.value} {row.unit}</b></p>
      <p>Reference: {row.range} {row.unit}</p>
      <p>Status: <b style={{ color: mColor }}>{row.status}</b></p>
    </div>
  );
  return (
    <CRTooltip content={tooltip}>
      <div className={`cr-lab-row ${status !== "normal" && status !== "missing" ? "cr-lab-row-abn" : ""}`}>
        <div className="cr-lab-row-info">
          <span className="cr-lab-name">{row.label}</span>
          <span className="cr-lab-val" style={{ color: mColor }}>
            {row.value}<small> {row.unit}</small>
          </span>
          <span className="cr-lab-range-txt">{row.range}</span>
        </div>
        <div className="cr-lab-track-wrap">
          <div className="cr-lab-track">
            <div className="cr-lab-normal" style={{ left: `${nStart}%`, width: `${nWidth}%` }} />
            {status === "high" && (
              <div className="cr-lab-dev-high" style={{
                left: `${nStart + nWidth}%`,
                width: visible ? `${Math.min(Math.max(vPct - (nStart + nWidth), 0), 45)}%` : "0%",
                transitionDelay: `${delay + 200}ms`,
              }} />
            )}
            {status === "low" && (
              <div className="cr-lab-dev-low" style={{
                left: visible ? `${Math.max(vPct, 0)}%` : `${nStart}%`,
                width: visible ? `${Math.max(nStart - vPct, 0)}%` : "0%",
                transitionDelay: `${delay + 200}ms`,
              }} />
            )}
            <div
              className={`cr-lab-marker ${status === "high" ? "cr-marker-high" : status === "low" ? "cr-marker-low" : "cr-marker-normal"}`}
              style={{ left: visible ? `${vPct}%` : `${nStart + nWidth / 2}%`, background: mColor, transitionDelay: `${delay}ms` }}
            />
          </div>
          <div className="cr-lab-axis">
            <span>{low}</span>
            <span className="cr-lab-normal-label">Normal</span>
            <span>{high}</span>
          </div>
        </div>
        <div className={`cr-lab-chip cr-lab-chip-${status}`}>
          {status === "high" && <TrendingUp size={10} />}
          {status === "low" && <TrendingDown size={10} />}
          {status === "normal" && <Minus size={10} />}
          {row.status}
        </div>
      </div>
    </CRTooltip>
  );
}

const LabBulletChart = memo(function LabBulletChart({ values }) {
  const [ref, visible] = useScrollReveal();
  const groups = useMemo(() => {
    const entered = (values || []).filter(v => v.status !== "Missing" && v.value != null && v.value !== "");
    const g = {};
    for (const row of entered) {
      const cat = row.category || "Other";
      if (!g[cat]) g[cat] = [];
      g[cat].push(row);
    }
    return g;
  }, [values]);
  if (Object.keys(groups).length === 0) return null;
  let gi = 0;
  return (
    <div className="cr-card cr-lab-card" ref={ref}>
      <div className="cr-section-head">
        <Beaker size={15} /><h3>Laboratory Values</h3>
        <span className="cr-section-sub">Animated reference range indicators</span>
      </div>
      <div className="cr-lab-body">
        {Object.entries(groups).map(([cat, rows]) => (
          <div className="cr-lab-category" key={cat}>
            <div className="cr-lab-cat-label">{cat}</div>
            {rows.map((row) => <LabBulletRow key={row.key} row={row} visible={visible} delay={gi++ * 55} />)}
          </div>
        ))}
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   4. DISEASE PROBABILITY DONUT — Multi-segment animated donut
   ═══════════════════════════════════════════════════════════════════════ */

const DONUT_COLORS = ["#8b5cf6","#06b6d4","#10b981","#f59e0b","#ec4899","#3b82f6","#f97316","#a78bfa"];

const DiseaseProbabilityDonut = memo(function DiseaseProbabilityDonut({ diagnoses }) {
  const [ref, visible] = useScrollReveal();
  const [progress, setProgress] = useState(0);
  const [hovered, setHovered] = useState(null);
  const rafRef = useRef(null);
  useEffect(() => {
    if (!visible) return;
    let st = null;
    const dur = 1400;
    const step = (ts) => {
      if (!st) st = ts;
      const p = Math.min((ts - st) / dur, 1);
      setProgress(1 - Math.pow(1 - p, 2.5));
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [visible]);

  const cx = 80, cy = 80, r = 60;
  const circ = 2 * Math.PI * r;
  const sorted = useMemo(() => [...(diagnoses || [])].sort((a, b) => b.confidence - a.confidence), [diagnoses]);
  const total = sorted.reduce((s, d) => s + (d.confidence || 0), 0) || 1;
  let cumLen = 0;
  const segments = sorted.map((d, i) => {
    const segLen = ((d.confidence || 0) / total) * circ * progress;
    const dashOffset = circ - cumLen;
    cumLen += ((d.confidence || 0) / total) * circ * progress;
    return { ...d, segLen, dashOffset, idx: i };
  });
  const top = sorted[0];
  const hov = hovered != null ? sorted[hovered] : null;

  return (
    <div className="cr-card cr-donut-card" ref={ref}>
      <div className="cr-section-head">
        <Brain size={15} /><h3>Disease Probability</h3>
        <span className="cr-section-sub">Evidence-based differential diagnosis</span>
      </div>
      <div className="cr-donut-body">
        <div className="cr-donut-svg-wrap">
          <svg viewBox="0 0 160 160" className="cr-donut-svg" aria-hidden="true">
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="22" />
            {segments.map((seg, i) => (
              <circle key={i} cx={cx} cy={cy} r={r} fill="none"
                stroke={DONUT_COLORS[i % DONUT_COLORS.length]}
                strokeWidth={hovered === i ? 28 : 22}
                strokeDasharray={`${seg.segLen} ${circ}`}
                strokeDashoffset={seg.dashOffset}
                style={{ transition: "stroke-width 0.2s" }}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                className="cr-donut-seg"
              />
            ))}
            {hov ? (
              <>
                <text x={cx} y={cy - 10} textAnchor="middle" fontSize="8" fill={DONUT_COLORS[hov.idx % DONUT_COLORS.length]} fontWeight="700">{likelihoodLabel(hov.confidence)}</text>
                <text x={cx} y={cy + 4} textAnchor="middle" fontSize="7" fill="white">{hov.name.length > 18 ? hov.name.slice(0,16)+"…" : hov.name}</text>
              </>
            ) : top ? (
              <>
                <text x={cx} y={cy - 10} textAnchor="middle" fontSize="7.5" fill="rgba(255,255,255,0.4)" fontWeight="600">PRIMARY</text>
                <text x={cx} y={cy + 4} textAnchor="middle" fontSize="7" fill="white">{top.name.length > 18 ? top.name.slice(0,16)+"…" : top.name}</text>
              </>
            ) : null}
          </svg>
        </div>
        <div className="cr-donut-legend">
          {sorted.slice(0, 5).map((d, i) => (
            <div key={i} className={`cr-donut-item ${hovered === i ? "cr-donut-item-hov" : ""}`}
              onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)}>
              <span className="cr-donut-swatch" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
              <span className="cr-donut-name">{d.name}</span>
              <span className="cr-donut-like" style={{ color: DONUT_COLORS[i % DONUT_COLORS.length] }}>{likelihoodLabel(d.confidence)}</span>
            </div>
          ))}
        </div>
      </div>
      {hov?.rationale && (
        <div className="cr-donut-rationale">
          <strong>{hov.name}</strong> — {hov.rationale}
        </div>
      )}
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   5. EVIDENCE DISTRIBUTION BAR — Stacked horizontal bar
   ═══════════════════════════════════════════════════════════════════════ */

function EvidenceCountUp({ target, active, color, label, Icon }) {
  const val = useCountUp(target, 800, active);
  return (
    <div className="cr-evidence-item">
      <Icon size={13} style={{ color }} />
      <span className="cr-evidence-label">{label}</span>
      <span className="cr-evidence-count" style={{ color }}>{Math.round(val)}</span>
    </div>
  );
}

const EvidenceDistributionBar = memo(function EvidenceDistributionBar({ extracted, values, vision }) {
  const [ref, visible] = useScrollReveal();
  const segments = useMemo(() => {
    const raw = [
      { label: "Clinical Facts",   value: extracted?.facts?.length || 0,        color: "#3b82f6", Icon: FileText },
      { label: "Abnormalities",    value: extracted?.abnormalities?.length || 0, color: "#f43f5e", Icon: AlertTriangle },
      { label: "Lab Markers",      value: (values || []).filter(v => v.status !== "Missing").length, color: "#10b981", Icon: Beaker },
      { label: "Imaging Findings", value: vision?.findings?.length || 0,         color: "#ec4899", Icon: Eye },
    ];
    return raw.filter(s => s.value > 0);
  }, [extracted, values, vision]);
  const total = segments.reduce((s, x) => s + x.value, 0);
  if (total === 0) return null;
  return (
    <div className="cr-card cr-evidence-card" ref={ref}>
      <div className="cr-section-head">
        <Activity size={15} /><h3>Evidence Distribution</h3>
        <span className="cr-section-sub">Evidence sources contributing to this analysis</span>
      </div>
      <div className="cr-evidence-body">
        <div className="cr-evidence-bar">
          {segments.map((seg, i) => (
            <CRTooltip key={i} content={`${seg.label}: ${seg.value} item${seg.value !== 1 ? "s" : ""}`}>
              <div className="cr-evidence-seg" style={{
                width: visible ? `${(seg.value / total) * 100}%` : "0%",
                background: seg.color,
                transitionDelay: `${i * 110}ms`,
              }} />
            </CRTooltip>
          ))}
        </div>
        <div className="cr-evidence-legend">
          {segments.map((seg, i) => (
            <EvidenceCountUp key={i} target={seg.value} active={visible} color={seg.color} label={seg.label} Icon={seg.Icon} />
          ))}
        </div>
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   6. ABNORMAL FINDINGS CHART — Ranked deviation bars
   ═══════════════════════════════════════════════════════════════════════ */

const AbnormalFindingsChart = memo(function AbnormalFindingsChart({ values }) {
  const [ref, visible] = useScrollReveal();
  const abnormal = useMemo(() => {
    if (!values) return [];
    return values.filter(v => v.status === "High" || v.status === "Low")
      .map(v => {
        const { low, high } = parseRange(v.range);
        return { ...v, deviation: deviationPct(parseFloat(v.value), low, high) };
      })
      .sort((a, b) => b.deviation - a.deviation).slice(0, 8);
  }, [values]);
  if (abnormal.length === 0) return null;
  const maxDev = Math.max(...abnormal.map(a => a.deviation), 1);
  return (
    <div className="cr-card cr-abnormal-card" ref={ref}>
      <div className="cr-section-head">
        <AlertTriangle size={15} /><h3>Abnormal Findings</h3>
        <span className="cr-section-sub">Ranked by % deviation from reference range</span>
      </div>
      <div className="cr-abnormal-body">
        {abnormal.map((item, i) => {
          const barPct = (item.deviation / maxDev) * 100;
          const color = statusColor(item.status);
          const tooltip = (
            <div>
              <strong>{item.label}</strong>
              <p>Value: {item.value} {item.unit}</p>
              <p>Reference: {item.range} {item.unit}</p>
              <p>Deviation: {item.deviation.toFixed(1)}%</p>
            </div>
          );
          return (
            <CRTooltip key={item.key || i} content={tooltip}>
              <div className="cr-abn-row">
                <span className="cr-abn-label">{item.label}</span>
                <div className="cr-abn-track">
                  <div className="cr-abn-bar" style={{
                    width: visible ? `${barPct}%` : "0%",
                    background: `linear-gradient(90deg, ${color}30, ${color})`,
                    borderRight: `2px solid ${color}`,
                    transitionDelay: `${i * 70}ms`,
                  }} />
                </div>
                <div className="cr-abn-meta">
                  <span style={{ color }}>{item.value} <small>{item.unit}</small></span>
                  <span className="cr-abn-dev" style={{ color }}>
                    {item.status === "High" ? "+" : "-"}{item.deviation.toFixed(0)}%
                  </span>
                </div>
              </div>
            </CRTooltip>
          );
        })}
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   7. REASONING FLOW — Animated particle flow timeline
   ═══════════════════════════════════════════════════════════════════════ */

const FLOW_COLORS = ["#3b82f6","#06b6d4","#8b5cf6","#f59e0b","#ec4899","#10b981","#f97316"];

const ReasoningFlow = memo(function ReasoningFlow({ reasoning }) {
  const [ref, visible] = useScrollReveal();
  const steps = (reasoning || []).slice(0, 7);
  if (steps.length === 0) return null;
  return (
    <div className="cr-card cr-flow-card" ref={ref}>
      <div className="cr-section-head">
        <Sparkles size={15} /><h3>AI Reasoning Flow</h3>
        <span className="cr-section-sub">Step-by-step clinical logic chain from the 6-agent pipeline</span>
      </div>
      <div className="cr-flow-body">
        {steps.map((step, i) => {
          const color = FLOW_COLORS[i % FLOW_COLORS.length];
          const isLast = i === steps.length - 1;
          return (
            <div key={i} className={`cr-flow-step ${visible ? "cr-flow-step-in" : ""}`} style={{ animationDelay: `${i * 120}ms` }}>
              <div className="cr-flow-left">
                <div className="cr-flow-node" style={{ background: `${color}20`, borderColor: color, color }}>
                  <span>{i + 1}</span>
                </div>
                {!isLast && (
                  <div className="cr-flow-connector">
                    <div className="cr-flow-line" style={{ background: `linear-gradient(180deg, ${color}60, ${FLOW_COLORS[(i+1)%FLOW_COLORS.length]}60)` }} />
                    <div className="cr-flow-particle" style={{ background: color, animationDelay: `${i * 0.5}s` }} />
                    <div className="cr-flow-particle" style={{ background: color, animationDelay: `${i * 0.5 + 0.75}s` }} />
                  </div>
                )}
              </div>
              <div className="cr-flow-content">
                <p>{step}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   8. INVESTIGATION PRIORITY LANES — Three-lane priority view
   ═══════════════════════════════════════════════════════════════════════ */

const INV_CFG = {
  Urgent:  { color: "#f43f5e", bg: "rgba(244,63,94,0.07)",  border: "rgba(244,63,94,0.2)" },
  Soon:    { color: "#f59e0b", bg: "rgba(245,158,11,0.07)", border: "rgba(245,158,11,0.2)" },
  Routine: { color: "#10b981", bg: "rgba(16,185,129,0.07)", border: "rgba(16,185,129,0.2)" },
};

const InvestigationsPriorityLanes = memo(function InvestigationsPriorityLanes({ tests }) {
  const [ref, visible] = useScrollReveal();
  const list = tests?.tests || [];
  const lanes = useMemo(() => ({
    Urgent:  list.filter(t => t.priority === "Urgent"),
    Soon:    list.filter(t => t.priority === "Soon"),
    Routine: list.filter(t => t.priority === "Routine"),
  }), [list]);
  if (list.length === 0) return null;
  return (
    <div className="cr-card cr-inv-card" ref={ref}>
      <div className="cr-section-head">
        <ListChecks size={15} /><h3>Recommended Investigations</h3>
        <span className="cr-section-sub">{list.length} tests — prioritized by urgency</span>
      </div>
      <div className="cr-inv-lanes">
        {Object.entries(lanes).map(([priority, items]) => {
          const cfg = INV_CFG[priority];
          return (
            <div key={priority} className="cr-inv-lane" style={{ background: cfg.bg, borderColor: cfg.border }}>
              <div className="cr-inv-lane-head">
                <span className="cr-inv-badge" style={{ background: cfg.color }}>{priority.toUpperCase()}</span>
                <span style={{ color: cfg.color, fontSize: "0.78rem", fontWeight: 600 }}>
                  {items.length} test{items.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="cr-inv-items">
                {items.length === 0 ? (
                  <span className="cr-inv-none">None required</span>
                ) : items.map((t, i) => (
                  <CRTooltip key={i} content={t.reason || undefined}>
                    <div className={`cr-inv-item ${visible ? "cr-inv-item-in" : ""}`}
                      style={{ "--item-color": cfg.color, animationDelay: `${i * 75}ms` }}>
                      <span className="cr-inv-name">{t.name}</span>
                      {t.reason && <span className="cr-inv-reason">{t.reason}</span>}
                    </div>
                  </CRTooltip>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   9. SAFETY RING CHART
   ═══════════════════════════════════════════════════════════════════════ */

const SafetyRingChart = memo(function SafetyRingChart({ safety }) {
  const [ref, visible] = useScrollReveal();
  const approved = safety?.approved !== false;
  const flags = safety?.flags || [];
  const [animPct, setAnimPct] = useState(0);
  const rafRef = useRef(null);
  const targetPct = approved ? (flags.length === 0 ? 1 : 0.88) : Math.max(0.2, 1 - flags.length * 0.15);
  useEffect(() => {
    if (!visible) return;
    let st = null;
    const step = (ts) => {
      if (!st) st = ts;
      const p = Math.min((ts - st) / 1100, 1);
      setAnimPct(targetPct * (1 - Math.pow(1 - p, 2)));
      if (p < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [visible, targetPct]);
  const r = 50, cx = 60, cy = 60;
  const circ = 2 * Math.PI * r;
  const dashLen = animPct * circ;
  const ringColor = approved ? (flags.length === 0 ? "#10b981" : "#f59e0b") : "#f43f5e";
  return (
    <div className="cr-card cr-safety-card" ref={ref}>
      <div className="cr-section-head">
        <ShieldCheck size={15} /><h3>Safety Review</h3>
        <span className="cr-section-sub">AI output clinical validation</span>
      </div>
      <div className="cr-safety-body">
        <div className="cr-safety-ring-wrap">
          <svg viewBox="0 0 120 120" className="cr-safety-svg" aria-hidden="true">
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="18" />
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={ringColor} strokeWidth="18"
              strokeDasharray={`${dashLen} ${circ}`} strokeDashoffset={circ * 0.25} strokeLinecap="round" />
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={ringColor} strokeWidth="2"
              strokeDasharray={`${dashLen} ${circ}`} strokeDashoffset={circ * 0.25} opacity="0.25" />
            <text x={cx} y={cy - 6} textAnchor="middle" fontSize="22" fill={ringColor} fontWeight="800">
              {approved ? "✓" : "!"}
            </text>
            <text x={cx} y={cy + 11} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.5)" fontWeight="700" letterSpacing="1">
              {approved ? "PASSED" : "FLAGGED"}
            </text>
          </svg>
        </div>
        <div className="cr-safety-detail">
          {safety?.notes && <p className="cr-safety-note">{safety.notes}</p>}
          {safety?.confidenceAdjusted && (
            <div className="cr-safety-adj"><Zap size={12} />Confidence scores adjusted by safety reviewer</div>
          )}
          {flags.length > 0 ? (
            <div className="cr-safety-flags">
              {flags.map((f, i) => <div className="cr-safety-flag" key={i}><AlertTriangle size={11} />{f}</div>)}
            </div>
          ) : approved ? (
            <div className="cr-safety-ok"><CheckCircle2 size={14} />All safety checks passed — no flags raised</div>
          ) : null}
        </div>
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   10. IMAGING FINDINGS VIZ
   ═══════════════════════════════════════════════════════════════════════ */

const ImagingFindingsViz = memo(function ImagingFindingsViz({ vision, image }) {
  const [ref, visible] = useScrollReveal();
  if (!vision || vision.modality === "Unknown") return null;
  const findings = vision.findings || [];
  const urgents = vision.urgentConcerns || [];
  const maxConf = Math.max(...findings.map(f => f.confidence || 0), 1);
  const SEV = { Mild: "#f59e0b", Moderate: "#f97316", Severe: "#f43f5e" };
  const QUAL = { Good: { color: "#10b981", label: "Good Quality" }, Acceptable: { color: "#f59e0b", label: "Acceptable" }, Poor: { color: "#f43f5e", label: "Poor Quality" } };
  const qcfg = QUAL[vision.imageQuality] || QUAL.Acceptable;
  return (
    <div className="cr-card cr-imaging-card" ref={ref}>
      <div className="cr-section-head">
        <Eye size={15} /><h3>Imaging Analysis</h3>
        <span className="cr-section-sub">{vision.modality} · {vision.anatomy}</span>
        <span className="cr-imaging-qual" style={{ color: qcfg.color, borderColor: qcfg.color }}>{qcfg.label}</span>
      </div>
      {urgents.length > 0 && (
        <div className="cr-imaging-urgent">
          <AlertTriangle size={14} />
          <div><strong>Urgent Concern{urgents.length > 1 ? "s" : ""}:</strong>
            <ul>{urgents.map((u, i) => <li key={i}>{u}</li>)}</ul>
          </div>
        </div>
      )}
      <div className="cr-imaging-body">
        {image && (
          <div className="cr-imaging-img-wrap">
            <img src={image} alt={`${vision.modality} — ${vision.anatomy}`} className="cr-imaging-img" />
            <div className="cr-imaging-img-label">{vision.modality} · {vision.anatomy}</div>
          </div>
        )}
        <div className="cr-imaging-findings-list">
          <div className="cr-imaging-findings-head">{findings.length} Finding{findings.length !== 1 ? "s" : ""} Detected</div>
          {findings.map((f, i) => {
            const sc = SEV[f.severity] || "#94a3b8";
            const cp = ((f.confidence || 0) / maxConf) * 100;
            return (
              <div className="cr-imaging-finding" key={i}>
                <div className="cr-imaging-finding-head">
                  <span className="cr-imaging-sev" style={{ color: sc, borderColor: sc }}>{f.severity}</span>
                  <span className="cr-imaging-loc">{f.location}</span>
                </div>
                <p className="cr-imaging-desc">{f.description}</p>
                <div className="cr-imaging-conf-row">
                  <div className="cr-imaging-conf-track">
                    <div className="cr-imaging-conf-fill" style={{ width: visible ? `${cp}%` : "0%", background: sc, transitionDelay: `${i * 100}ms` }} />
                  </div>
                  <span style={{ color: sc, fontSize: "0.72rem", fontWeight: 700 }}>{f.confidence}%</span>
                </div>
              </div>
            );
          })}
          {vision.overallImpression && (
            <div className="cr-imaging-impression">
              <span className="cr-imaging-imp-label">Overall Impression</span>
              <p>{vision.overallImpression}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   11. AGENT NETWORK MINI — SVG node graph with animated particles
   ═══════════════════════════════════════════════════════════════════════ */

const AgentNetworkMini = memo(function AgentNetworkMini({ pipeline, hasVision }) {
  const [ref, visible] = useScrollReveal();
  const NODE_H = hasVision ? 54 : 63;
  const nodes = useMemo(() => {
    const list = [
      ...(hasVision ? [{ id: "vision",    label: "Vision",   sub: "Gemma 26B",  color: "#ec4899", x: 160 }] : []),
      { id: "triage",     label: "Triage",    sub: "Llama 8B",   color: "#3b82f6", x: 160 },
      { id: "extract",    label: "Evidence",  sub: "Llama 8B",   color: "#06b6d4", x: 160 },
      { id: "diagnose",   label: "Diagnose",  sub: "Llama 70B",  color: "#8b5cf6", x: 76  },
      { id: "tests",      label: "Tests",     sub: "Llama 70B",  color: "#14b8a6", x: 244 },
      { id: "safety",     label: "Safety",    sub: "Llama 8B",   color: "#f59e0b", x: 160 },
      { id: "synthesize", label: "Synthesis", sub: "Llama 70B",  color: "#10b981", x: 160 },
    ];
    return list.map((n, i) => ({ ...n, y: 28 + i * NODE_H }));
  }, [hasVision, NODE_H]);
  const edges = [
    ...(hasVision ? [["vision","triage"]] : []),
    ["triage","extract"],["extract","diagnose"],["extract","tests"],
    ["diagnose","safety"],["tests","safety"],["safety","synthesize"],
  ];
  const nm = {};
  nodes.forEach(n => nm[n.id] = n);
  const svgH = 28 + nodes.length * NODE_H + 8;
  return (
    <div className="cr-card cr-network-card" ref={ref}>
      <div className="cr-section-head">
        <Zap size={15} /><h3>Agent Collaboration Network</h3>
        <span className="cr-section-sub">{hasVision ? "7" : "6"}-agent orchestration pipeline</span>
      </div>
      <div className="cr-network-body">
        <svg viewBox={`0 0 320 ${svgH}`} className={`cr-network-svg ${visible ? "cr-net-vis" : ""}`} aria-hidden="true">
          <defs>
            {edges.map(([f, t], i) => {
              const fn = nm[f], tn = nm[t];
              if (!fn || !tn) return null;
              return <path key={`pd-${i}`} id={`fp-${i}`} d={`M${fn.x},${fn.y} C${fn.x},${(fn.y+tn.y)/2} ${tn.x},${(fn.y+tn.y)/2} ${tn.x},${tn.y}`} fill="none" />;
            })}
          </defs>
          {edges.map(([f, t], i) => {
            const fn = nm[f], tn = nm[t];
            if (!fn || !tn) return null;
            return <path key={i} d={`M${fn.x},${fn.y} C${fn.x},${(fn.y+tn.y)/2} ${tn.x},${(fn.y+tn.y)/2} ${tn.x},${tn.y}`} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />;
          })}
          {visible && edges.map(([f], i) => {
            const col = nm[f]?.color || "white";
            return (
              <circle key={`pt-${i}`} r="2.5" fill={col} opacity="0.9">
                <animateMotion dur={`${2.5 + i * 0.2}s`} repeatCount="indefinite" begin={`${i * 0.35}s`}>
                  <mpath href={`#fp-${i}`} />
                </animateMotion>
              </circle>
            );
          })}
          {nodes.map((n, i) => (
            <g key={n.id} className={`cr-net-node ${visible ? "cr-net-node-in" : ""}`} style={{ animationDelay: `${i * 80}ms` }}>
              <circle cx={n.x} cy={n.y} r="20" fill={n.color} opacity="0.08" />
              <circle cx={n.x} cy={n.y} r="15" fill="rgba(8,12,24,0.9)" stroke={n.color} strokeWidth="1.8" />
              <text x={n.x} y={n.y + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill={n.color}>{n.label[0]}</text>
              <text x={n.x} y={n.y + 30} textAnchor="middle" fontSize="7.5" fill="rgba(255,255,255,0.7)" fontWeight="600">{n.label}</text>
              <text x={n.x} y={n.y + 40} textAnchor="middle" fontSize="6" fill="rgba(255,255,255,0.3)">{n.sub}</text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   12. CLINICAL NARRATIVE
   ═══════════════════════════════════════════════════════════════════════ */

const ClinicalNarrative = memo(function ClinicalNarrative({ narrative, findings }) {
  const [ref, visible] = useScrollReveal();
  const [expanded, setExpanded] = useState(false);
  if (!narrative && (!findings || findings.length === 0)) return null;
  const needsToggle = narrative && narrative.length > 400;
  const display = needsToggle && !expanded ? narrative.slice(0, 380) + "…" : narrative;
  return (
    <div className={`cr-card cr-narrative-card ${visible ? "cr-nar-in" : ""}`} ref={ref}>
      <div className="cr-section-head">
        <FileText size={15} /><h3>Clinical Narrative</h3>
        <span className="cr-section-sub">AI-synthesized clinical summary</span>
      </div>
      <div className="cr-narrative-body">
        {findings && findings.length > 0 && (
          <div className="cr-findings-list">
            {findings.map((f, i) => (
              <div className="cr-finding-item" key={i}>
                <span className="cr-finding-bullet" />
                {f}
              </div>
            ))}
          </div>
        )}
        {narrative && (
          <div className="cr-narrative-text">
            <p>{display}</p>
            {needsToggle && (
              <button className="cr-nar-toggle" onClick={() => setExpanded(e => !e)}>
                {expanded ? "Show less ↑" : "Read full narrative ↓"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   13. DOCTOR SIGN-OFF
   ═══════════════════════════════════════════════════════════════════════ */

function DoctorSignoff({ doctorReview, disclaimer }) {
  return (
    <div className="cr-signoff">
      <div className="cr-signoff-notice">
        <ShieldCheck size={18} />
        <div>
          <strong>Doctor Review Required</strong>
          <p>{disclaimer || "AI assists with screening and report preparation. A qualified doctor or specialist must confirm every finding, diagnosis, and treatment decision."}</p>
        </div>
      </div>
      <div className="cr-signoff-status">
        <Clock size={13} />{doctorReview?.status || "Pending Doctor Review"}
      </div>
      <div className="cr-signoff-lines">
        {["Reviewing Physician Signature", "Date & Stamp", "Registration Number"].map((label) => (
          <div key={label} className="cr-sig-block">
            <span>{label}</span>
            <div className="cr-sig-line" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   MAIN EXPORT — ClinicalReportView
   ═══════════════════════════════════════════════════════════════════════ */

export function ClinicalReportView({ report }) {
  const analysis = report.analysis || {};
  const pipeline = analysis.pipeline || {};
  const hasDiagnoses = (pipeline.diagnoses?.diagnoses?.length ?? 0) > 0;
  const hasTests     = (pipeline.tests?.tests?.length ?? 0) > 0;
  const hasBlood     = (analysis.values?.length ?? 0) > 0;
  const hasVision    = !!(pipeline.vision && pipeline.vision.modality !== "Unknown");
  const hasSafety    = !!pipeline.safety;
  const hasEvidence  =
    (pipeline.extracted?.facts?.length ?? 0) > 0 ||
    (pipeline.extracted?.abnormalities?.length ?? 0) > 0 ||
    hasBlood || hasVision;
  const hasAbnormal  = hasBlood && (analysis.values || []).some(v => v.status === "High" || v.status === "Low");
  const showDiagRow  = hasDiagnoses || hasEvidence;
  const showMidRow   = hasAbnormal || hasTests;
  const showAgentRow = hasSafety || true; // always show agent network

  return (
    <div className="cr-page">
      <div className="cr-toolbar">
        <Link to="/" className="cr-back"><ArrowLeft size={16} />Dashboard</Link>
        <button className="cr-print" onClick={() => window.print()}><Printer size={15} />Print Report</button>
      </div>
      <div className="cr-sheet">
        <PatientHero report={report} />
        {showDiagRow && (
          <div className="cr-grid-2">
            {hasDiagnoses && <DiseaseProbabilityDonut diagnoses={pipeline.diagnoses.diagnoses} />}
            {hasEvidence && <EvidenceDistributionBar extracted={pipeline.extracted} values={analysis.values} vision={pipeline.vision} />}
          </div>
        )}
        {hasBlood && <LabBulletChart values={analysis.values} />}
        {hasVision && <ImagingFindingsViz vision={pipeline.vision} image={analysis.image} />}
        {showMidRow && (
          <div className="cr-grid-2">
            {hasAbnormal && <AbnormalFindingsChart values={analysis.values} />}
            {hasTests && <InvestigationsPriorityLanes tests={pipeline.tests} />}
          </div>
        )}
        <ReasoningFlow reasoning={analysis.reasoning} />
        <div className="cr-grid-2">
          {hasSafety && <SafetyRingChart safety={pipeline.safety} />}
          <AgentNetworkMini pipeline={pipeline} hasVision={hasVision} />
        </div>
        <ClinicalNarrative narrative={analysis.narrative} findings={analysis.findings} />
        <DoctorSignoff doctorReview={report.doctorReview} disclaimer={report.disclaimer} />
      </div>
    </div>
  );
}
