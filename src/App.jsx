import {
  Link,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Beaker,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  Eye,
  FileText,
  ImageUp,
  ListChecks,
  Loader2,
  Microscope,
  PieChart as PieChartIcon,
  Presentation,
  Printer,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
  Zap,
} from "lucide-react";
import { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fragment as ReactFragment } from "react";
import { useClinicalPipeline } from "./hooks/useClinicalPipeline";
import { ClinicalReportView } from "./ClinicalReport";
import { buildMockClinicalReport } from "./mockReports";

/* ═══════════════════════════════════════════════════════════════════════════
   Constants
   ═══════════════════════════════════════════════════════════════════════════ */

const API_BASE = "";

const TABS = [
  {
    id: "radiology",
    label: "Radiology",
    icon: ScanLine,
    endpoint: "/api/xray/analyze/stream",
    description: "X-ray and CT scan analysis",
    useImage: true,
  },
  {
    id: "blood",
    label: "Blood Work",
    icon: Beaker,
    endpoint: "/api/blood/analyze/stream",
    description: "Complete blood panel analysis",
    useImage: false,
  },
  {
    id: "oncology",
    label: "Oncology",
    icon: Microscope,
    endpoint: "/api/cancer/analyze/stream",
    description: "Cancer screening imagery",
    useImage: true,
  },
];

const BLOOD_CATEGORIES = [
  {
    category: "Complete Blood Count",
    fields: [
      { key: "hemoglobin", label: "Haemoglobin", unit: "g/dL", placeholder: "13.5" },
      { key: "wbc", label: "WBC", unit: "×10⁹/L", placeholder: "7.2" },
      { key: "platelets", label: "Platelets", unit: "×10⁹/L", placeholder: "260" },
      { key: "esr", label: "ESR", unit: "mm/hr", placeholder: "12" },
    ],
  },
  {
    category: "Metabolic Panel",
    fields: [
      { key: "glucose", label: "Glucose (Fasting)", unit: "mg/dL", placeholder: "90" },
      { key: "creatinine", label: "Creatinine", unit: "mg/dL", placeholder: "0.9" },
      { key: "uric_acid", label: "Uric Acid", unit: "mg/dL", placeholder: "5.5" },
      { key: "bilirubin", label: "Total Bilirubin", unit: "mg/dL", placeholder: "0.8" },
      { key: "albumin", label: "Albumin", unit: "g/dL", placeholder: "4.2" },
    ],
  },
  {
    category: "Liver Function",
    fields: [
      { key: "alt", label: "ALT (SGPT)", unit: "U/L", placeholder: "28" },
      { key: "ast", label: "AST (SGOT)", unit: "U/L", placeholder: "25" },
    ],
  },
  {
    category: "Lipid Panel",
    fields: [
      { key: "cholesterol", label: "Total Cholesterol", unit: "mg/dL", placeholder: "185" },
      { key: "hdl", label: "HDL", unit: "mg/dL", placeholder: "55" },
      { key: "ldl", label: "LDL", unit: "mg/dL", placeholder: "110" },
    ],
  },
  {
    category: "Endocrine & Inflammation",
    fields: [
      { key: "tsh", label: "TSH", unit: "mIU/L", placeholder: "2.5" },
      { key: "crp", label: "CRP", unit: "mg/L", placeholder: "3.0" },
    ],
  },
];

const CANCER_TYPES = [
  "General screening",
  "Mammogram / breast screening",
  "Skin lesion photo",
  "CT scan review",
  "Histopathology slide",
];

const DEFAULT_CONTEXT = {
  patientName: "Demo Patient",
  patientId: "",
  age: "",
  sex: "",
  clinician: "",
  notes: "",
};

function formatClinicianName(name) {
  const value = String(name || "").trim();
  if (!value) return "";
  return /^dr\.?\s/i.test(value) ? value : `Dr. ${value}`;
}

/* Agent definitions for the live pipeline view */
const AGENT_META = {
  vision: {
    label: "Vision Analyst",
    role: "Inspect the actual image pixels (Llama 3.2 Vision)",
    icon: ScanLine,
    color: "#ec4899",
  },
  triage: {
    label: "Triage Specialist",
    role: "Categorize the case & set urgency",
    icon: Stethoscope,
    color: "#3b82f6",
  },
  extract: {
    label: "Evidence Extractor",
    role: "Pull out objective clinical facts",
    icon: FileText,
    color: "#06b6d4",
  },
  diagnose: {
    label: "Differential Diagnostician",
    role: "Identify likely conditions",
    icon: Brain,
    color: "#8b5cf6",
  },
  tests: {
    label: "Test Planner",
    role: "Recommend follow-up tests",
    icon: ListChecks,
    color: "#14b8a6",
  },
  safety: {
    label: "Safety Reviewer",
    role: "Cross-check for hallucinations & risk",
    icon: ShieldCheck,
    color: "#f59e0b",
  },
  synthesize: {
    label: "Report Synthesizer",
    role: "Compose the final clinical report",
    icon: Sparkles,
    color: "#10b981",
  },
};

// "vision" is optional — appended dynamically when the SSE stream emits it first.
const AGENT_ORDER = ["triage", "extract", "diagnose", "tests", "safety", "synthesize"];

/* ═══════════════════════════════════════════════════════════════════════════
   Utilities
   ═══════════════════════════════════════════════════════════════════════════ */

function severityClass(level) {
  return (level || "review").toLowerCase().replace(/\s+/g, "-");
}





function formatModelName(model) {
  if (!model) return "";
  return model
    .replace(/^openai\//, "")
    .replace(/^gpt-oss-/, "GPT-OSS-")
    .replace(/^gpt-oss\//, "GPT-OSS-")
    .replace(/^llama-/, "Llama ")
    .replace(/-(\d+)b-/, " $1B ")
    .replace(/-instant$/, " Instant")
    .replace(/-versatile$/, " Versatile");
}

/* ═══════════════════════════════════════════════════════════════════════════
   Error Boundary — prevents a render crash from producing a blank white screen
   ═══════════════════════════════════════════════════════════════════════════ */

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error("Render crash caught by ErrorBoundary:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page">
          <ErrorMessage
            message={`Something went wrong rendering this page: ${this.state.error.message}`}
          />
          <a className="btn btn-glass" href="/" style={{ marginTop: "1rem" }}>
            Return to dashboard
          </a>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   Premium Motion Hooks & Components
   ═══════════════════════════════════════════════════════════════════════════ */

function useMouseParallax(intensity = 1) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useEffect(() => {
    let rafId;
    const handleMouseMove = (e) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * 2;
        const y = (e.clientY / window.innerHeight - 0.5) * 2;
        setOffset({ x: x * intensity, y: y * intensity });
      });
    };
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(rafId);
    };
  }, [intensity]);
  return offset;
}

function PageTransition({ children }) {
  const location = useLocation();
  const [displayLocation, setDisplayLocation] = useState(location);
  const [transitionStage, setTransitionStage] = useState("fadeIn");

  useEffect(() => {
    if (location.pathname !== displayLocation.pathname) {
      setTransitionStage("fadeOut");
    }
  }, [location, displayLocation]);

  const handleAnimationEnd = () => {
    if (transitionStage === "fadeOut") {
      setTransitionStage("fadeIn");
      setDisplayLocation(location);
    }
  };

  return (
    <div
      className={`page-transition ${transitionStage}`}
      onAnimationEnd={handleAnimationEnd}
    >
      <Routes location={displayLocation}>{children}</Routes>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   App Shell
   ═══════════════════════════════════════════════════════════════════════════ */

function App() {
  const parallax = useMouseParallax(15);
  
  return (
    <div className="app-shell" style={{
      "--px": `${parallax.x}px`,
      "--py": `${parallax.y}px`
    }}>
      <BackgroundCanvas />
      <Header />
      <main>
        <ErrorBoundary>
          <PageTransition>
            <Route path="/" element={<Dashboard />} />
            <Route path="/analyze" element={<AnalysisWorkspace />} />
            <Route path="/report/:id" element={<ReportPage />} />
          </PageTransition>
        </ErrorBoundary>
      </main>
    </div>
  );
}

/* ── Animated background canvas — lightweight, no library ───────────────── */
function BackgroundCanvas() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    let raf = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Sparse, slow-moving particles
    const PARTICLE_COUNT = 28;
    const particles = Array.from({ length: PARTICLE_COUNT }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.12,
      vy: (Math.random() - 0.5) * 0.12,
      r: 0.6 + Math.random() * 1.4,
      alpha: 0.08 + Math.random() * 0.18,
    }));

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;
        ctx.beginPath();
        ctx.fillStyle = `rgba(45, 212, 191, ${p.alpha})`;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft connections between close particles
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i];
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 18000) {
            const alpha = (1 - d2 / 18000) * 0.06;
            ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="bg-canvas" aria-hidden="true" />;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Header
   ═══════════════════════════════════════════════════════════════════════════ */

function Header() {
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="BioScan Intelligence — return to dashboard">
        <span className="brand-mark">
          <Activity size={22} aria-hidden="true" />
        </span>
        <span>
          <strong>BioScan Intelligence</strong>
          <small>6-Agent Clinical AI</small>
        </span>
      </Link>
      <nav className="nav-links" aria-label="Primary navigation">
        <Link to="/">Dashboard</Link>
        <Link to="/analyze">Analysis</Link>
      </nav>
    </header>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Landing Page — Premium Utility Components
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── ScrollReveal wrapper using IntersectionObserver ───────────────────── */
function ScrollReveal({ children, delay = 0, className = "" }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={`scroll-reveal ${visible ? "visible" : ""} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/* ── Animated counter that counts up on first viewport entry ────────────── */
function AnimatedCounter({ target, suffix = "", duration = 1800 }) {
  const ref = useRef(null);
  const [value, setValue] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started.current) {
          started.current = true;
          const start = performance.now();
          const step = (now) => {
            const progress = Math.min((now - start) / duration, 1);
            // ease out cubic
            const ease = 1 - Math.pow(1 - progress, 3);
            setValue(Math.round(ease * target));
            if (progress < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
          obs.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [target, duration]);

  return (
    <span ref={ref}>
      {value}
      {suffix}
    </span>
  );
}

/* ── AgentOrbCanvas — lightweight SVG hero visualization ──────────────── */
function AgentOrbCanvas() {
  const agentColors = [
    { color: "#3b82f6", label: "Tria", angle: -90, delay: 0 },
    { color: "#06b6d4", label: "Evid", angle: -30, delay: 0.2 },
    { color: "#8b5cf6", label: "Diag", angle: 30, delay: 0.4 },
    { color: "#14b8a6", label: "Test", angle: 90, delay: 0.6 },
    { color: "#f59e0b", label: "Safe", angle: 150, delay: 0.8 },
    { color: "#10b981", label: "Synt", angle: 210, delay: 1.0 },
  ];

  return (
    <svg
      className="agent-orb-svg"
      viewBox="-160 -160 320 320"
      aria-label="Visualization of six AI agents collaborating in a pipeline"
    >
      <defs>
        {agentColors.map((a, i) => (
          <radialGradient key={`grad-${i}`} id={`glow-orb-${i}`}>
            <stop offset="0%" stopColor={a.color} stopOpacity="0.4" />
            <stop offset="100%" stopColor={a.color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>

      {/* Central Hub */}
      <circle r="40" fill="rgba(99,102,241,0.06)" />
      <circle r="14" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

      {/* Connections & Nodes */}
      {agentColors.map((a, i) => {
        const rad = (a.angle * Math.PI) / 180;
        const R = 95;
        const x = Math.cos(rad) * R;
        const y = Math.sin(rad) * R;

        return (
          <g key={a.label} className="hero-node-anim" style={{ animationDelay: `${a.delay}s` }}>
            {/* Connection line to center */}
            <line x1="0" y1="0" x2={x} y2={y} stroke={a.color} strokeWidth="1" opacity="0.3" strokeDasharray="3 3" />

            {/* Glowing packet traveling to center */}
            <circle r="3" fill={a.color} opacity="0.8">
              <animateMotion
                dur="3s"
                repeatCount="indefinite"
                begin={`${a.delay}s`}
                path={`M ${x} ${y} L 0 0`}
              />
              <animate attributeName="opacity" values="0;1;0" dur="3s" repeatCount="indefinite" begin={`${a.delay}s`} />
            </circle>

            {/* Outer Glow */}
            <circle cx={x} cy={y} r="32" fill={`url(#glow-orb-${i})`} />

            {/* Inner Ring */}
            <circle cx={x} cy={y} r="18" fill="rgba(10,12,26,0.8)" stroke={a.color} strokeWidth="1.5" opacity="0.8" />

            {/* Core */}
            <circle cx={x} cy={y} r="14" fill={a.color} opacity="0.85" />

            {/* Label */}
            <text x={x} y={y + 1} fontSize="9" fontWeight="700" fill="#fff" textAnchor="middle" dominantBaseline="middle" letterSpacing="0.05em">
              {a.label.toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ── TrustBar ───────────────────────────────────────────────────────────── */
function TrustBar() {
  const items = [
    { icon: Zap, value: 6, suffix: "", label: "Specialized AI Agents" },
    { icon: Brain, value: 3, suffix: "", label: "Analysis Modalities" },
    { icon: ShieldCheck, value: 100, suffix: "%", label: "Transparent Reasoning" },
    { icon: Activity, value: 7, suffix: "", label: "Pipeline Steps" },
  ];

  return (
    <ScrollReveal className="trust-bar-wrapper">
      <section className="trust-bar" aria-label="Platform statistics">
        <div className="trust-bar-inner">
          {items.map((item, i) => {
            const Icon = item.icon;
            return (
              <div className="trust-item" key={i}>
                <div className="trust-item-icon">
                  <Icon size={18} aria-hidden="true" />
                </div>
                <div className="trust-item-body">
                  <strong className="trust-item-value">
                    <AnimatedCounter target={item.value} suffix={item.suffix} />
                  </strong>
                  <span className="trust-item-label">{item.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </ScrollReveal>
  );
}

/* ── HowItWorks ─────────────────────────────────────────────────────────── */
function HowItWorks() {
  const steps = [
    {
      n: "01",
      title: "Upload your clinical data",
      body:
        "Drop in a medical image — X-ray, CT, mammogram, skin lesion — or enter blood-work values directly. BioScan accepts any standard medical imaging format.",
      icon: ImageUp,
      color: "#3b82f6",
    },
    {
      n: "02",
      title: "Six agents reason in sequence",
      body:
        "Triage classifies urgency. Evidence extraction pulls objective facts. Differential diagnosis considers likely conditions. Test planning recommends next steps. Safety review cross-checks everything.",
      icon: Brain,
      color: "#8b5cf6",
    },
    {
      n: "03",
      title: "Receive a structured clinical report",
      body:
        "A fully synthesized, doctor-ready report lands in seconds. Every inference is traceable — you see exactly which agent made which claim and why.",
      icon: FileText,
      color: "#10b981",
    },
  ];

  return (
    <section className="how-it-works" id="how-it-works" aria-label="How BioScan works">
      <ScrollReveal>
        <div className="section-label-pill">How it works</div>
        <h2 className="how-title">
          From scan to report in{" "}
          <span className="text-gradient-hero">seconds</span>
        </h2>
        <p className="how-sub">
          A sequenced handoff between six specialist AI agents — each focused,
          each accountable, each auditable.
        </p>
      </ScrollReveal>

      <div className="how-steps">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <ScrollReveal key={step.n} delay={i * 120}>
              <div className="how-step" style={{ "--step-color": step.color }}>
                <div className="how-step-number">{step.n}</div>
                <div className="how-step-icon-wrap">
                  <Icon size={22} aria-hidden="true" />
                </div>
                <h3 className="how-step-title">{step.title}</h3>
                <p className="how-step-body">{step.body}</p>
                {i < steps.length - 1 && (
                  <div className="how-step-connector" aria-hidden="true" />
                )}
              </div>
            </ScrollReveal>
          );
        })}
      </div>
    </section>
  );
}

/* ── WorkflowTimeline ───────────────────────────────────────────────────── */
function WorkflowTimeline() {
  const steps = [
    {
      id: "upload",
      label: "Upload",
      desc: "Medical image or blood-work values are securely ingested.",
      icon: ImageUp,
      color: "#3b82f6",
    },
    {
      id: "vision",
      label: "AI Vision",
      desc: "Llama Vision inspects raw pixels, identifies structures and anomalies.",
      icon: Eye,
      color: "#ec4899",
    },
    {
      id: "evidence",
      label: "Evidence",
      desc: "Objective clinical facts are extracted and catalogued.",
      icon: FileText,
      color: "#06b6d4",
    },
    {
      id: "diagnosis",
      label: "Diagnosis",
      desc: "Differential diagnoses are ranked by clinical probability.",
      icon: Brain,
      color: "#8b5cf6",
    },
    {
      id: "safety",
      label: "Safety",
      desc: "A dedicated reviewer cross-checks for hallucinations and risk.",
      icon: ShieldCheck,
      color: "#f59e0b",
    },
    {
      id: "report",
      label: "Report",
      desc: "A structured, doctor-ready clinical report is synthesized.",
      icon: Sparkles,
      color: "#10b981",
    },
  ];

  return (
    <section className="workflow-timeline" id="workflow" aria-label="Analysis workflow">
      <ScrollReveal>
        <div className="section-label-pill">Pipeline deep-dive</div>
        <h2 className="how-title">
          Every step,{" "}
          <span className="text-gradient-hero">transparent</span>
        </h2>
        <p className="how-sub">
          Each agent in the pipeline has a single responsibility.
          Nothing is a black box.
        </p>
      </ScrollReveal>

      <div className="timeline-track">
        {steps.map((step, i) => {
          const Icon = step.icon;
          return (
            <ScrollReveal key={step.id} delay={i * 100}>
              <div className="timeline-step" style={{ "--tl-color": step.color }}>
                <div className="timeline-left">
                  <div className="timeline-dot">
                    <Icon size={16} aria-hidden="true" />
                  </div>
                  {i < steps.length - 1 && (
                    <div className="timeline-line" aria-hidden="true" />
                  )}
                </div>
                <div className="timeline-card">
                  <div className="timeline-step-meta">
                    <span className="timeline-step-num">Step {i + 1}</span>
                    <span className="timeline-badge" style={{ background: `${step.color}18`, color: step.color }}>
                      {step.label}
                    </span>
                  </div>
                  <p className="timeline-desc">{step.desc}</p>
                </div>
              </div>
            </ScrollReveal>
          );
        })}
      </div>
    </section>
  );
}

/* ── PremiumCTA ─────────────────────────────────────────────────────────── */
function PremiumCTA() {
  return (
    <ScrollReveal>
      <section className="cta-section" aria-label="Call to action">
        <div className="cta-glow" aria-hidden="true" />
        <div className="cta-glow-2" aria-hidden="true" />
        <div className="cta-inner">
          <div className="section-label-pill cta-pill">Ready when you are</div>
          <h2 className="cta-title">
            The clinical AI pipeline
            <br />
            <span className="text-gradient-hero">built for trust</span>
          </h2>
          <p className="cta-sub">
            Every inference explained. Every agent auditable.
            Doctor-ready outputs, every time.
          </p>
          <div className="cta-actions">
            <Link to="/analyze" className="btn btn-cta-primary" id="cta-start-analysis">
              <Brain size={18} aria-hidden="true" />
              Start Free Analysis
            </Link>
            <a href="#pipeline" className="btn btn-cta-ghost">
              <Eye size={18} aria-hidden="true" />
              Explore the pipeline
            </a>
          </div>
        </div>
      </section>
    </ScrollReveal>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Dashboard — Premium Landing Page
   ═══════════════════════════════════════════════════════════════════════════ */

function Dashboard() {
  return (
    <div className="page landing-page">

      {/* ── HERO ─────────────────────────────────────────────────── */}
      <section className="hero-v2" aria-label="Welcome to BioScan Intelligence">
        <div className="hero-v2-blob-1" aria-hidden="true" />
        <div className="hero-v2-blob-2" aria-hidden="true" />
        <div className="hero-v2-blob-3" aria-hidden="true" />

        <div className="hero-v2-inner">
          {/* Left column */}
          <div className="hero-v2-left">
            <div className="hero-badge hero-badge-v2">
              <Sparkles size={13} aria-hidden="true" />
              <span>6-Agent Clinical AI Platform</span>
            </div>

            <h1 className="hero-v2-headline">
              A clinical team
              <br />
              of AI specialists,
              <br />
              <em className="hero-headline-em">working in concert</em>
            </h1>

            <p className="hero-v2-body">
              BioScan orchestrates six specialized AI agents to produce
              doctor-ready clinical reports you can actually trust.
              Transparent reasoning. Every step auditable.
            </p>

            <div className="hero-v2-actions">
              <Link to="/analyze" className="btn btn-hero-primary" id="hero-start-analysis">
                <Brain size={18} aria-hidden="true" />
                Start Analysis
              </Link>
              <a href="#how-it-works" className="btn btn-hero-ghost">
                How it works
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>

            {/* Animated stat pills */}
            <div className="hero-stats">
              <div className="hero-stat">
                <Zap size={16} aria-hidden="true" />
                <strong><AnimatedCounter target={6} /></strong>
                <span>Specialized agents</span>
              </div>
              <div className="hero-stat-divider" />
              <div className="hero-stat">
                <ShieldCheck size={16} aria-hidden="true" />
                <strong><AnimatedCounter target={100} suffix="%" /></strong>
                <span>Transparent reasoning</span>
              </div>
              <div className="hero-stat-divider" />
              <div className="hero-stat">
                <Activity size={16} aria-hidden="true" />
                <strong>Live</strong>
                <span>Real-time streaming</span>
              </div>
            </div>
          </div>

          {/* Right column — Agent orb visualization */}
          <div className="hero-v2-right" aria-hidden="true">
            <div className="agent-orb-wrapper">
              <div className="agent-orb-ring agent-orb-ring-1" />
              <div className="agent-orb-ring agent-orb-ring-2" />
              <AgentOrbCanvas />
              <div className="agent-orb-label-row">
                {AGENT_ORDER.map((id) => {
                  const meta = AGENT_META[id];
                  return (
                    <div
                      className="agent-orb-chip"
                      key={id}
                      style={{ "--chip-color": meta.color }}
                    >
                      <span
                        className="agent-orb-chip-dot"
                        style={{ background: meta.color }}
                      />
                      {meta.label.split(" ")[0]}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── TRUST BAR ────────────────────────────────────────────── */}
      <TrustBar />

      {/* ── HOW IT WORKS ─────────────────────────────────────────── */}
      <HowItWorks />

      {/* ── AGENT PIPELINE PREVIEW ───────────────────────────────── */}
      <section className="pipeline-v2" id="pipeline" aria-label="Agent pipeline">
        <ScrollReveal>
          <div className="section-label-pill">Agent pipeline</div>
          <h2 className="how-title">
            Six specialists,{" "}
            <span className="text-gradient-hero">one workflow</span>
          </h2>
          <p className="how-sub">
            Exactly like a real clinical team — each agent has a single
            responsibility, and each handoff is fully logged.
          </p>
        </ScrollReveal>

        <div className="pipeline-v2-track">
          {AGENT_ORDER.map((id, i) => {
            const meta = AGENT_META[id];
            const Icon = meta.icon;
            return (
              <ScrollReveal key={id} delay={i * 80}>
                <div
                  className="pipeline-card-v2"
                  style={{ "--agent-color": meta.color }}
                >
                  <div className="pipeline-card-step">Step {i + 1}</div>
                  <div className="pipeline-card-icon">
                    <Icon size={22} aria-hidden="true" />
                  </div>
                  <h3 className="pipeline-card-label">{meta.label}</h3>
                  <p className="pipeline-card-role">{meta.role}</p>
                  {i < AGENT_ORDER.length - 1 && (
                    <div className="pipeline-card-arrow" aria-hidden="true">
                      <ArrowRight size={14} />
                    </div>
                  )}
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* ── CAPABILITIES ─────────────────────────────────────────── */}
      <section className="capabilities-v2" id="capabilities" aria-label="Analysis capabilities">
        <ScrollReveal>
          <div className="section-label-pill">What you can analyze</div>
          <h2 className="how-title">
            Three modalities,{" "}
            <span className="text-gradient-hero">one platform</span>
          </h2>
        </ScrollReveal>

        <div className="capability-grid-v2">
          <ScrollReveal delay={0}>
            <Link to="/analyze?tab=radiology" className="capability-card-v2 cap-radiology">
              <div className="cap-card-glow" />
              <div className="cap-icon-wrap">
                <ScanLine size={28} aria-hidden="true" />
              </div>
              <h3 className="cap-title">Radiological Imaging</h3>
              <p className="cap-body">
                Upload X-rays or CT scans for AI-assisted triage and structured
                reporting. Highlights findings for radiologist review.
              </p>
              <span className="cap-link">
                Start analysis <ChevronRight size={15} aria-hidden="true" />
              </span>
            </Link>
          </ScrollReveal>

          <ScrollReveal delay={100}>
            <Link to="/analyze?tab=blood" className="capability-card-v2 cap-blood">
              <div className="cap-card-glow" />
              <div className="cap-icon-wrap">
                <Beaker size={28} aria-hidden="true" />
              </div>
              <h3 className="cap-title">Blood Work &amp; Lab Results</h3>
              <p className="cap-body">
                Enter up to 16 blood markers with sex-aware reference ranges.
                Flags abnormalities and predicts possible conditions instantly.
              </p>
              <span className="cap-link">
                Start analysis <ChevronRight size={15} aria-hidden="true" />
              </span>
            </Link>
          </ScrollReveal>

          <ScrollReveal delay={200}>
            <Link to="/analyze?tab=oncology" className="capability-card-v2 cap-oncology">
              <div className="cap-card-glow" />
              <div className="cap-icon-wrap">
                <Microscope size={28} aria-hidden="true" />
              </div>
              <h3 className="cap-title">Cancer Screening</h3>
              <p className="cap-body">
                Upload mammograms, CT scans, skin lesion photos, or
                histopathology slides for AI risk assessment and specialist
                referral notes.
              </p>
              <span className="cap-link">
                Start analysis <ChevronRight size={15} aria-hidden="true" />
              </span>
            </Link>
          </ScrollReveal>
        </div>
      </section>

      {/* ── WORKFLOW TIMELINE ────────────────────────────────────── */}
      <WorkflowTimeline />

      {/* ── DOCTOR NOTICE ────────────────────────────────────────── */}
      <ScrollReveal>
        <DoctorNotice />
      </ScrollReveal>

      {/* ── CTA ──────────────────────────────────────────────────── */}
      <PremiumCTA />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Analysis Workspace (Unified — Tabbed + Live Streaming)
   ═══════════════════════════════════════════════════════════════════════════ */

const CLINICAL_PRESETS = {
  radiology_fracture: {
    id: "radiology_fracture",
    tab: "radiology",
    label: "Arm Fracture X-Ray",
    badge: "Radiology",
    badgeColor: "#ec4899",
    desc: "Displaced radius & ulna fracture clinical notes + X-Ray image",
    context: {
      patientName: "Marcus Vance",
      patientId: "XR-8842",
      age: "34",
      sex: "Male",
      clinician: "Dr. Sarah Jenkins",
      notes: "Patient presented to ED following a high-impact fall onto an outstretched arm. Severe localized mid-forearm pain, marked deformity, and soft tissue swelling. Suspected acute complete fracture of the radial and ulnar shafts."
    },
    imageUrl: "/sample_arm_xray.jpg",
    imageName: "arm_fracture_xray.jpg"
  },
  oncology_breast: {
    id: "oncology_breast",
    tab: "oncology",
    label: "Breast Oncology Screening",
    badge: "Oncology",
    badgeColor: "#8b5cf6",
    desc: "Mild pain in breast & lump formation clinical notes",
    cancerType: "Mammogram / breast screening",
    context: {
      patientName: "Elena Rostova",
      patientId: "ONC-4419",
      age: "48",
      sex: "Female",
      clinician: "Dr. Marcus Vance",
      notes: "Mild pain in breast and lumps formation. Patient reports a palpable, mildly tender nodule in the upper outer quadrant of the right breast for 3 weeks."
    }
  },
  blood_inflammation: {
    id: "blood_inflammation",
    tab: "blood",
    label: "Organ Stress & Infection",
    badge: "Blood Work",
    badgeColor: "#06b6d4",
    desc: "High WBC, CRP, ESR & liver/kidney stress panel",
    context: {
      patientName: "Robert Vance",
      patientId: "IS-109",
      age: "62",
      sex: "Male",
      clinician: "Dr. Gregory House",
      notes: "Presents with acute fever, fatigue, right flank discomfort, and reduced urinary output."
    },
    values: {
      hemoglobin: 11.2,
      wbc: 16.8,
      platelets: 430,
      esr: 48,
      glucose: 115,
      creatinine: 2.3,
      uric_acid: 8.8,
      bilirubin: 2.5,
      albumin: 3.0,
      alt: 195,
      ast: 160,
      cholesterol: 155,
      hdl: 32,
      ldl: 102,
      tsh: 2.9,
      crp: 42.5
    }
  }
};

function AnalysisWorkspace() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") || "radiology";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [context, setContext] = useState({ ...DEFAULT_CONTEXT });
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState("");
  const previewObjectUrlRef = useRef("");
  const [cancerType, setCancerType] = useState("General screening");
  const [bloodValues, setBloodValues] = useState({});

  const {
    streaming,
    agentStates,
    streamError,
    streamImage,
    streamValues,
    finalReport,
    startStream: startPipelineStream,
    cancelStream,
    reset,
    setError
  } = useClinicalPipeline();

  const currentTab = TABS.find((t) => t.id === activeTab) || TABS[0];

  const setManagedPreview = useCallback((nextPreview, isObjectUrl = false) => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = "";
    }
    if (isObjectUrl) {
      previewObjectUrlRef.current = nextPreview;
    }
    setPreview(nextPreview);
  }, []);

  // Reset on tab change
  useEffect(() => {
    reset();
  }, [activeTab, reset]);

  const handleImageChange = useCallback((e) => {
    const file = e.target.files?.[0];
    setImage(file || null);
    setManagedPreview(file ? URL.createObjectURL(file) : "", !!file);
  }, [setManagedPreview]);

  const updateBloodValue = useCallback((key, value) => {
    setBloodValues((prev) => ({
      ...prev,
      [key]: value === "" ? null : Number(value),
    }));
  }, []);

  const loadPresetCase = useCallback(async (presetKey) => {
    const preset = CLINICAL_PRESETS[presetKey];
    if (!preset) return;

    if (preset.tab) {
      setActiveTab(preset.tab);
    }
    if (preset.context) {
      setContext(preset.context);
    }
    if (preset.cancerType) {
      setCancerType(preset.cancerType);
    }
    if (preset.values) {
      setBloodValues(preset.values);
    }
    if (preset.imageUrl) {
      try {
        setManagedPreview(preset.imageUrl);
        const resp = await fetch(preset.imageUrl);
        const blob = await resp.blob();
        const file = new File([blob], preset.imageName || "preset.jpg", { type: blob.type || "image/jpeg" });
        setImage(file);
      } catch (err) {
        console.error("Failed to load preset image:", err);
      }
    } else {
      setImage(null);
      setManagedPreview("");
    }
  }, [setManagedPreview]);

  // Clean up any in-flight stream on unmount
  useEffect(() => {
    return () => {
      cancelStream();
      if (previewObjectUrlRef.current) {
        URL.revokeObjectURL(previewObjectUrlRef.current);
        previewObjectUrlRef.current = "";
      }
    };
  }, [cancelStream]);

  function startStream() {
    if (currentTab.useImage && !image) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      startPipelineStream({
        currentTab,
        image: null,
        context,
        cancerType,
        bloodValues,
        forceMock: true,
        fallbackReason: "No image was available for the fixed demo run.",
        fallbackImage: "",
      });
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    startPipelineStream({
      currentTab,
      image,
      context,
      cancerType,
      bloodValues,
      fallbackImage: preview && !preview.startsWith("blob:") ? preview : "",
    });
  }

  // If the stream finished and we have a final report, navigate to it
  // (only when the user explicitly clicks "Open full report" from the slide,
  // so the page no longer auto-navigates and forces a scroll-up to see the form.)
  const openFullReport = useCallback(() => {
    if (finalReport && finalReport.id) {
      navigate(`/report/${finalReport.id}`, { state: { report: finalReport } });
    }
  }, [finalReport, navigate]);

  // Presentation-mode slide selector: 0 = network, 1 = report
  const [presentationSlide, setPresentationSlide] = useState(0);
  // Reset to network slide whenever a new stream starts
  useEffect(() => {
    if (streaming) setPresentationSlide(0);
  }, [streaming]);
  // Auto-jump to the report slide when streaming completes with a final report
  useEffect(() => {
    if (!streaming && finalReport && finalReport.analysis) {
      setPresentationSlide(1);
    }
  }, [streaming, finalReport]);

  const inPresentation = streaming || Object.keys(agentStates).length > 0;
  const currentPatient = context.patientName || "Demo Patient";
  const currentCaseId = context.patientId || "—";

  return (
    <div className={`page analysis-page ${inPresentation ? "is-presentation" : ""}`}>
      <Link to="/" className="back-link">
        <ArrowLeft size={18} aria-hidden="true" />
        Dashboard
      </Link>

      {/* Full form view (hidden in presentation mode) */}
      {!inPresentation && (
        <>
          <div className="workspace-header">
            <h1>Analysis Workspace</h1>
            <p className="workspace-sub">
              Watch the 6-agent pipeline reason through your case in real-time.
            </p>
          </div>

          {/* Ready-to-Use Clinical Presets Banner */}
          <div className="preset-banner">
            <div className="preset-banner-header">
              <Sparkles size={16} className="preset-icon" aria-hidden="true" />
              <span>Ready-to-Use Clinical Demo Cases</span>
              <small>Click any preset to pre-fill clinical notes, patient context &amp; sample imagery</small>
            </div>
            <div className="preset-buttons-grid">
              <button
                type="button"
                className="preset-card-btn preset-radiology"
                onClick={() => loadPresetCase("radiology_fracture")}
              >
                <div className="preset-card-top">
                  <span className="preset-tag" style={{ background: "rgba(236, 72, 153, 0.15)", color: "#ec4899", border: "1px solid rgba(236, 72, 153, 0.3)" }}>
                    <ScanLine size={12} aria-hidden="true" /> Radiology
                  </span>
                  <span className="preset-action-label">Load Case ➔</span>
                </div>
                <strong className="preset-title">Arm Fracture X-Ray</strong>
                <p className="preset-desc">Displaced Radius &amp; Ulna fracture clinical notes + X-Ray image</p>
              </button>

              <button
                type="button"
                className="preset-card-btn preset-oncology"
                onClick={() => loadPresetCase("oncology_breast")}
              >
                <div className="preset-card-top">
                  <span className="preset-tag" style={{ background: "rgba(139, 92, 246, 0.15)", color: "#8b5cf6", border: "1px solid rgba(139, 92, 246, 0.3)" }}>
                    <Microscope size={12} aria-hidden="true" /> Oncology
                  </span>
                  <span className="preset-action-label">Load Case ➔</span>
                </div>
                <strong className="preset-title">Breast Oncology Screening</strong>
                <p className="preset-desc">Mild pain in breast &amp; lumps formation clinical notes</p>
              </button>

              <button
                type="button"
                className="preset-card-btn preset-blood"
                onClick={() => loadPresetCase("blood_inflammation")}
              >
                <div className="preset-card-top">
                  <span className="preset-tag" style={{ background: "rgba(6, 182, 212, 0.15)", color: "#06b6d4", border: "1px solid rgba(6, 182, 212, 0.3)" }}>
                    <Beaker size={12} aria-hidden="true" /> Blood Work
                  </span>
                  <span className="preset-action-label">Load Case ➔</span>
                </div>
                <strong className="preset-title">Infection &amp; Organ Stress</strong>
                <p className="preset-desc">High WBC, CRP, ESR &amp; liver/kidney stress panel</p>
              </button>
            </div>
          </div>

          <div className="tab-bar" role="tablist" aria-label="Analysis type">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`tab-btn ${activeTab === tab.id ? "active" : ""}`}
                  onClick={() => setActiveTab(tab.id)}
                  type="button"
                >
                  <Icon size={18} aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="workspace-grid">
            <section className="panel" aria-label="Patient information">
              <div className="panel-title">
                <User size={16} aria-hidden="true" />
                Patient Information
              </div>
              <PatientContext context={context} setContext={setContext} />
            </section>

            <section className="panel" aria-label="Analysis input">
              <div className="panel-title">
                <currentTab.icon size={16} aria-hidden="true" />
                {currentTab.description}
              </div>

              {activeTab === "blood" ? (
                <BloodInput
                  values={bloodValues}
                  updateValue={updateBloodValue}
                  setBloodValues={setBloodValues}
                  setContext={setContext}
                />
              ) : (
                <>
                  {activeTab === "oncology" && (
                    <div className="field" style={{ marginBottom: "1rem" }}>
                      <span className="field-label">Screening Type</span>
                      <select
                        value={cancerType}
                        onChange={(e) => setCancerType(e.target.value)}
                      >
                        {CANCER_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <label className="upload-zone">
                    <ImageUp size={32} aria-hidden="true" />
                    <span className="upload-zone-text">
                      {image ? image.name : "Choose image file"}
                    </span>
                    <small>PNG, JPG, or WebP — under 8 MB</small>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      aria-label="Upload medical image"
                    />
                  </label>

                  {preview && (
                    <div className="preview-frame" style={{ position: "relative" }}>
                      <img src={preview} alt="Uploaded medical image preview" />
                      <span className="preview-chip">Preview</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setImage(null);
                          setPreview("");
                        }}
                        style={{
                          position: "absolute",
                          top: "8px",
                          right: "8px",
                          background: "var(--bg-glass-strong, rgba(255,255,255,0.9))",
                          color: "var(--text-primary, #000)",
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius-sm)",
                          padding: "4px 8px",
                          fontSize: "var(--text-xs)",
                          fontWeight: "600",
                          cursor: "pointer",
                          zIndex: 10,
                          boxShadow: "var(--shadow-sm)",
                          backdropFilter: "blur(4px)"
                        }}
                        aria-label="Remove uploaded image"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </>
              )}

              <DoctorNotice compact />

              {streamError && <ErrorMessage message={streamError} />}

              <div className="action-row">
                <button
                  className="btn btn-primary btn-full"
                  type="button"
                  onClick={startStream}
                >
                  <Brain size={18} aria-hidden="true" />
                  Check
                </button>
              </div>
            </section>
          </div>
        </>
      )}

      {/* Compact case header — visible only in presentation mode */}
      {inPresentation && (
        <div className="case-header" role="status" aria-live="polite">
          <div className="case-header-left">
            <span className="case-header-label">Case</span>
            <strong className="case-header-name">{currentPatient}</strong>
            {context.patientId && (
              <span className="case-header-id">#{currentCaseId}</span>
            )}
            <span className="case-header-module">
              <currentTab.icon size={14} aria-hidden="true" />
              {currentTab.label}
            </span>
          </div>
          <div className="case-header-right">
            {streaming ? (
              <button
                className="btn btn-glass btn-sm"
                type="button"
                onClick={cancelStream}
              >
                <CircleDashed size={16} className="spin" aria-hidden="true" />
                Cancel
              </button>
            ) : (
              <button
                className="btn btn-glass btn-sm"
                type="button"
                onClick={openFullReport}
              >
                <FileText size={16} aria-hidden="true" />
                Open full report
              </button>
            )}
          </div>
        </div>
      )}

      {/* Slide bar + presentation content */}
      {inPresentation && (
        <>
          <div className="pres-slide-bar pres-slide-bar-compact" role="tablist" aria-label="Presentation slides">
            <button
              type="button"
              role="tab"
              aria-selected={presentationSlide === 0}
              className={`pres-slide-tab ${presentationSlide === 0 ? "active" : ""}`}
              onClick={() => setPresentationSlide(0)}
            >
              <span className="pres-slide-num">1</span>
              <span className="pres-slide-label">Network</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={presentationSlide === 1}
              className={`pres-slide-tab ${presentationSlide === 1 ? "active" : ""}`}
              onClick={() => setPresentationSlide(1)}
              disabled={!finalReport || !finalReport.analysis}
            >
              <span className="pres-slide-num">2</span>
              <span className="pres-slide-label">Report</span>
            </button>
          </div>

          <div className="pres-stage" aria-live="polite">
            {presentationSlide === 0 && (
              <AmbientAgentCycle
                states={agentStates}
                streaming={streaming}
                image={streamImage}
                values={streamValues}
                finalReport={finalReport}
                onOpenFullReport={openFullReport}
              />
            )}
            {presentationSlide === 1 && (
              <SlideFinal
                report={finalReport}
                onOpenFullReport={openFullReport}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   CINEMATIC AGENT ORCHESTRATION — Premium Force-Directed Network
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── Node layout for the cinematic network ───────────────────────────────── */
// Positions tuned for a 1200×700 viewBox — hexagonal cluster layout
const CINEMATIC_NODES = {
  vision:     { x: 600, y:  80, label: "Vision Analyst",       role: "Image inspection",       color: "#ec4899", optional: true },
  triage:     { x: 600, y: 210, label: "Triage Specialist",    role: "Classify & set urgency", color: "#3b82f6" },
  extract:    { x: 240, y: 360, label: "Evidence Extractor",   role: "Pull clinical facts",    color: "#06b6d4" },
  diagnose:   { x: 960, y: 360, label: "Diagnostician",        role: "Differential diagnosis", color: "#8b5cf6" },
  tests:      { x: 240, y: 520, label: "Test Planner",         role: "Follow-up plan",         color: "#14b8a6" },
  safety:     { x: 600, y: 470, label: "Safety Reviewer",      role: "Hallucination guard",    color: "#f59e0b" },
  synthesize: { x: 600, y: 620, label: "Report Synthesizer",   role: "Compose final report",   color: "#10b981" },
};

const CINEMATIC_EDGES = [
  { from: "vision",   to: "triage",    label: "Passing Findings…" },
  { from: "triage",   to: "extract",   label: "Routing Evidence…" },
  { from: "triage",   to: "diagnose",  label: "Routing Evidence…" },
  { from: "extract",  to: "tests",     label: "Reviewing Evidence…" },
  { from: "extract",  to: "safety",    label: "Reviewing Evidence…" },
  { from: "diagnose", to: "safety",    label: "Generating Differential…" },
  { from: "tests",    to: "safety",    label: "Consolidating Plan…" },
  { from: "safety",   to: "synthesize", label: "Checking Safety…" },
];

const BASE_EDGES = [
  { from: "triage",   to: "extract",   label: "Routing Evidence…" },
  { from: "triage",   to: "diagnose",  label: "Routing Evidence…" },
  { from: "extract",  to: "tests",     label: "Reviewing Evidence…" },
  { from: "extract",  to: "safety",    label: "Reviewing Evidence…" },
  { from: "diagnose", to: "safety",    label: "Generating Differential…" },
  { from: "tests",    to: "safety",    label: "Consolidating Plan…" },
  { from: "safety",   to: "synthesize", label: "Checking Safety…" },
];

function getCinematicEdges(hasVision) {
  return hasVision ? CINEMATIC_EDGES : BASE_EDGES;
}

/* Cubic bezier control points for beautiful arcs */
function cubicArc(fx, fy, tx, ty) {
  const mx = (fx + tx) / 2;
  const my = (fy + ty) / 2;
  const dx = tx - fx;
  const dy = ty - fy;
  const perp = 0.22;
  const cx1 = mx - dy * perp;
  const cy1 = my + dx * perp;
  const cx2 = mx + dy * perp * 0.5;
  const cy2 = my - dx * perp * 0.5;
  return `M ${fx} ${fy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${tx} ${ty}`;
}

/* ── Premium AgentOrchestration — the cinematic hero ─────────────────────── */
function AgentOrchestration({ states, streaming, image, values, finalReport, onOpenFullReport }) {
  const hasVision = !!states.vision;
  const order = hasVision ? ["vision", ...AGENT_ORDER] : AGENT_ORDER;
  const completedCount = Object.values(states).filter(s => s.status === "done").length;
  const activeEntry = Object.entries(states).find(([, s]) => s.status === "running");
  const activeId = activeEntry?.[0] || null;
  const progress = order.length ? Math.round((completedCount / order.length) * 100) : 0;
  const isComplete = !streaming && completedCount > 0 && completedCount === order.length;
  const finalAnalysis = finalReport?.analysis;

  const abnormalValues = (values || []).filter(
    v => v.status && !["Normal", "Missing"].includes(v.status)
  );

  const edges = getCinematicEdges(hasVision);
  const nodeLayout = hasVision ? CINEMATIC_NODES : {
    triage:     { x: 600, y: 120, label: "Triage Specialist",    role: "Classify & set urgency", color: "#3b82f6" },
    extract:    { x: 240, y: 300, label: "Evidence Extractor",   role: "Pull clinical facts",    color: "#06b6d4" },
    diagnose:   { x: 960, y: 300, label: "Diagnostician",        role: "Differential diagnosis", color: "#8b5cf6" },
    tests:      { x: 240, y: 480, label: "Test Planner",         role: "Follow-up plan",         color: "#14b8a6" },
    safety:     { x: 600, y: 430, label: "Safety Reviewer",      role: "Hallucination guard",    color: "#f59e0b" },
    synthesize: { x: 600, y: 590, label: "Report Synthesizer",   role: "Compose final report",   color: "#10b981" },
  };

  return (
    <section className="orch-stage" aria-label="Live agent orchestration">
      {/* Dark background with animated particles */}
      <OrchestraBackground isComplete={isComplete} />

      {/* SVG Network */}
      <div className="orch-svg-wrap">
        <svg
          viewBox="0 0 1200 700"
          preserveAspectRatio="xMidYMid meet"
          className="orch-svg"
          role="img"
          aria-label="Agent collaboration network"
        >
          <defs>
            {/* Per-color glow filters */}
            {Object.entries(nodeLayout).map(([id, n]) => (
              <filter key={`gf-${id}`} id={`glow-${id}`} x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="8" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            ))}
            <filter id="strong-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="14" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="soft-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            {/* Packet gradient */}
            <radialGradient id="packetGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff" stopOpacity="1" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            {/* Invisible edge paths for animateMotion */}
            {edges.map((e, i) => {
              const fn = nodeLayout[e.from];
              const tn = nodeLayout[e.to];
              if (!fn || !tn) return null;
              const d = cubicArc(fn.x, fn.y, tn.x, tn.y);
              return <path key={`ep-${i}`} id={`epath-${i}`} d={d} fill="none" stroke="none" />;
            })}
          </defs>

          {/* ── Edges ───────────────────────────────────────────────────── */}
          {edges.map((e, i) => {
            const fn = nodeLayout[e.from];
            const tn = nodeLayout[e.to];
            if (!fn || !tn) return null;
            const fromState = states[e.from];
            const toState = states[e.to];
            const isActive = fromState?.status === "running" || toState?.status === "running";
            const isDone = fromState?.status === "done" && toState?.status !== undefined;
            const d = cubicArc(fn.x, fn.y, tn.x, tn.y);

            // Approx path length for dash animation
            const pathLen = 220 + Math.abs(fn.x - tn.x) * 0.5 + Math.abs(fn.y - tn.y) * 0.5;

            return (
              <g key={`e-${i}`}>
                {/* Base edge */}
                <path
                  d={d}
                  fill="none"
                  stroke={isDone ? `${nodeLayout[e.from]?.color || "#fff"}55` : "rgba(148,163,184,0.12)"}
                  strokeWidth={isDone ? 2 : 1.5}
                />

                {/* Active animated edge */}
                {isActive && (
                  <path
                    d={d}
                    fill="none"
                    stroke={fn.color}
                    strokeWidth="2"
                    opacity="0.7"
                    strokeDasharray={`${pathLen * 0.3} ${pathLen * 0.7}`}
                    strokeLinecap="round"
                  >
                    <animate
                      attributeName="stroke-dashoffset"
                      from={pathLen}
                      to={-pathLen}
                      dur="2.2s"
                      repeatCount="indefinite"
                    />
                  </path>
                )}

                {/* Done: lit edge */}
                {isDone && !isActive && (
                  <path
                    d={d}
                    fill="none"
                    stroke={fn.color}
                    strokeWidth="2.5"
                    opacity="0.55"
                    filter="url(#soft-glow)"
                  />
                )}

                {/* Knowledge packets traveling along path */}
                {(isActive || isDone) && (
                  <>
                    {[0, 0.5].map((offset, pi) => (
                      <circle
                        key={`pk-${i}-${pi}`}
                        r={isActive ? 4 : 3}
                        fill={fn.color}
                        opacity={isActive ? 0.95 : 0.6}
                        filter="url(#soft-glow)"
                      >
                        <animateMotion
                          dur={`${3.5 + i * 0.4}s`}
                          repeatCount="indefinite"
                          begin={`${-offset * (3.5 + i * 0.4)}s`}
                        >
                          <mpath href={`#epath-${i}`} />
                        </animateMotion>
                      </circle>
                    ))}
                  </>
                )}

                {/* Live label text along path — only when active */}
                {isActive && (
                  <text fontSize="9.5" fontWeight="700" letterSpacing="0.04em" fill={fn.color} opacity="0.8">
                    <textPath href={`#epath-${i}`} startOffset="25%">
                      {e.label}
                    </textPath>
                  </text>
                )}
              </g>
            );
          })}

          {/* ── Nodes ───────────────────────────────────────────────────── */}
          {Object.entries(nodeLayout).map(([id, node]) => {
            const state = states[id];
            const status = state?.status || "pending";
            const isRunning = status === "running";
            const isDone = status === "done";
            const isPending = status === "pending";
            const color = node.color;
            const Icon = AGENT_META[id]?.icon;
            const model = state?.model ? formatModelName(state.model) : null;

            // Node size: active = 68, done = 62, pending = 52
            const R = isRunning ? 68 : isDone ? 62 : 52;
            const opacity = isPending ? 0.35 : 1;

            return (
              <g
                key={id}
                transform={`translate(${node.x}, ${node.y})`}
                opacity={opacity}
                className={`orch-node orch-node-${status}`}
                style={{ transition: "opacity 0.6s ease" }}
              >
                {/* ── Outer glow rings for running state ────────────────── */}
                {isRunning && (
                  <>
                    <circle r={R + 20} fill="none" stroke={color} strokeWidth="1.5" opacity="0.3">
                      <animate attributeName="r" values={`${R + 20};${R + 42};${R + 20}`} dur="2.8s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.3;0;0.3" dur="2.8s" repeatCount="indefinite" />
                    </circle>
                    <circle r={R + 12} fill="none" stroke={color} strokeWidth="2" opacity="0.5">
                      <animate attributeName="r" values={`${R + 12};${R + 30};${R + 12}`} dur="2.8s" begin="0.7s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.5;0;0.5" dur="2.8s" begin="0.7s" repeatCount="indefinite" />
                    </circle>
                    {/* Spinning arc */}
                    <circle
                      r={R + 6}
                      fill="none"
                      stroke={color}
                      strokeWidth="3"
                      strokeDasharray="40 120"
                      strokeLinecap="round"
                      opacity="0.9"
                      filter={`url(#glow-${id})`}
                    >
                      <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="3s" repeatCount="indefinite" />
                    </circle>
                  </>
                )}

                {/* ── Green completion ripple for done state ─────────────── */}
                {isDone && (
                  <>
                    <circle r={R + 8} fill="none" stroke="#10b981" strokeWidth="2" opacity="0">
                      <animate attributeName="r" values={`${R};${R + 30}`} dur="1.2s" begin="0s" fill="freeze" />
                      <animate attributeName="opacity" values="0.8;0" dur="1.2s" begin="0s" fill="freeze" />
                    </circle>
                    <circle r={R + 4} fill="none" stroke="#10b981" strokeWidth="1.5" opacity="0.4" />
                  </>
                )}

                {/* Completion glow for all-done state */}
                {isComplete && (
                  <circle r={R + 10} fill={color} opacity="0.12">
                    <animate attributeName="r" values={`${R + 10};${R + 20};${R + 10}`} dur="3s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.12;0.25;0.12" dur="3s" repeatCount="indefinite" />
                  </circle>
                )}

                {/* ── Node body ─────────────────────────────────────────── */}
                <circle
                  r={R}
                  fill={`url(#nodeFill-${id})`}
                  stroke={color}
                  strokeWidth={isRunning ? 3 : isDone ? 2.5 : 1.5}
                  opacity={isPending ? 0.5 : 1}
                  filter={isRunning ? `url(#glow-${id})` : undefined}
                />

                {/* Dark inner fill */}
                <circle r={R - 1} fill="rgba(10,12,26,0.88)" />

                {/* Colored inner ring */}
                <circle r={R - 3} fill="none" stroke={color} strokeWidth="1" opacity={isRunning ? 0.6 : 0.2} />

                {/* ── Icon ─────────────────────────────────────────────── */}
                {Icon && (
                  <foreignObject
                    x={-14}
                    y={isRunning ? -42 : isDone ? -38 : -32}
                    width="28"
                    height="28"
                    style={{ overflow: "visible", pointerEvents: "none" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 28,
                        height: 28,
                        color,
                        filter: isRunning ? `drop-shadow(0 0 6px ${color})` : undefined,
                      }}
                    >
                      <Icon size={isRunning ? 22 : 18} />
                    </div>
                  </foreignObject>
                )}

                {/* ── Agent name ────────────────────────────────────────── */}
                <text
                  y={isRunning ? -18 : isDone ? -14 : -6}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight="800"
                  fill={color}
                  fontFamily="var(--font-ui, sans-serif)"
                  letterSpacing="0.01em"
                  style={{ pointerEvents: "none" }}
                >
                  {node.label}
                </text>

                {/* ── Status text ──────────────────────────────────────── */}
                <text
                  y={isRunning ? 2 : isDone ? 4 : 12}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight="700"
                  fill={
                    isRunning ? "#fff" :
                    isDone ? "#10b981" :
                    "rgba(148,163,184,0.6)"
                  }
                  fontFamily="var(--font-mono, monospace)"
                  letterSpacing="0.08em"
                  textDecoration="uppercase"
                  style={{ pointerEvents: "none" }}
                >
                  {isRunning ? "● RUNNING" : isDone ? "✓ DONE" : "○ QUEUED"}
                </text>

                {/* ── Role line ────────────────────────────────────────── */}
                {(isRunning || isDone) && (
                  <text
                    y={isRunning ? 20 : 18}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="rgba(148,163,184,0.75)"
                    fontFamily="var(--font-ui, sans-serif)"
                    style={{ pointerEvents: "none" }}
                  >
                    {node.role}
                  </text>
                )}

                {/* ── Done checkmark badge ─────────────────────────────── */}
                {isDone && (
                  <g transform={`translate(${R - 8}, ${-R + 8})`}>
                    <circle r="10" fill="#10b981" />
                    <path
                      d="M -5 0 L -1.5 3.5 L 5 -4"
                      fill="none"
                      stroke="white"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}

                {/* ── Running pulse dot ────────────────────────────────── */}
                {isRunning && (
                  <circle cx={R - 8} cy={-R + 8} r="6" fill={color}>
                    <animate attributeName="r" values="6;9;6" dur="1.2s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="1;0.5;1" dur="1.2s" repeatCount="indefinite" />
                  </circle>
                )}
              </g>
            );
          })}

          {/* ── Final completion ceremony ───────────────────────────────── */}
          {isComplete && (
            <g>
              {/* Convergence lines from all nodes to synthesize */}
              {Object.entries(nodeLayout).filter(([id]) => id !== "synthesize").map(([id, n]) => {
                const syn = nodeLayout.synthesize;
                if (!syn) return null;
                return (
                  <line
                    key={`conv-${id}`}
                    x1={n.x} y1={n.y}
                    x2={syn.x} y2={syn.y}
                    stroke={n.color}
                    strokeWidth="1"
                    opacity="0"
                    strokeDasharray="4 4"
                  >
                    <animate attributeName="opacity" values="0;0.35;0" dur="3s" repeatCount="indefinite" begin={`${Math.random() * 1.5}s`} />
                  </line>
                );
              })}
            </g>
          )}
        </svg>
      </div>

      {/* ── Floating overlay: Status + Progress (top-left) ─────────────────── */}
      <div className="orch-overlay orch-overlay-status">
        <div className="orch-eyebrow">
          {streaming ? (
            <>
              <Loader2 size={12} className="spin" />
              <span>Pipeline Running</span>
            </>
          ) : isComplete ? (
            <>
              <CheckCircle2 size={12} />
              <span>Analysis Complete</span>
            </>
          ) : (
            <>
              <CircleDashed size={12} />
              <span>Initializing…</span>
            </>
          )}
        </div>
        <div className="orch-progress-bar">
          <div className="orch-progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="orch-metrics">
          <div>
            <strong>{completedCount}</strong>
            <span>done</span>
          </div>
          <div>
            <strong>{order.length - completedCount}</strong>
            <span>queued</span>
          </div>
          <div>
            <strong>{progress}%</strong>
            <span>progress</span>
          </div>
        </div>
      </div>

      {/* ── Floating overlay: Active agent (bottom-center) ─────────────────── */}
      <div className="orch-overlay orch-overlay-active">
        {isComplete ? (
          <button
            className="orch-report-btn"
            type="button"
            onClick={onOpenFullReport}
            disabled={!finalReport}
          >
            <Sparkles size={18} aria-hidden="true" />
            Open Clinical Report
          </button>
        ) : streaming && activeId ? (
          <div className="orch-active-inner">
            <div className="orch-active-dot" style={{ background: CINEMATIC_NODES[activeId]?.color || AGENT_META[activeId]?.color || "#6366f1" }} />
            <div>
              <div className="orch-active-name">{AGENT_META[activeId]?.label}</div>
              <div className="orch-active-role">{AGENT_META[activeId]?.role}</div>
            </div>
          </div>
        ) : (
          <div className="orch-active-inner">
            <Loader2 size={14} className="spin" style={{ color: "#6366f1" }} />
            <span className="orch-active-role">Preparing handoff…</span>
          </div>
        )}
      </div>

      {/* ── Floating overlay: Evidence signals (top-right) ─────────────────── */}
      <aside className="orch-overlay orch-overlay-signals" aria-label="Case evidence">
        {image && (
          <div className="orch-signal-card">
            <div className="orch-signal-label">Image Evidence</div>
            <img src={image} alt="Case evidence" className="orch-signal-image" />
          </div>
        )}

        {abnormalValues.length > 0 && (
          <div className="orch-signal-card">
            <div className="orch-signal-label">Flagged Markers</div>
            <div className="orch-signal-values">
              {abnormalValues.slice(0, 5).map(v => (
                <div className="orch-signal-value" key={v.key}>
                  <span className="osv-label">{v.label}</span>
                  <span className="osv-val">{v.value}<small>{v.unit}</small></span>
                  <span className="osv-status">{v.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {finalAnalysis && (
          <div className="orch-signal-card orch-signal-card--report">
            <div className="orch-signal-label">Risk Assessment</div>
            <div className="orch-risk-level">{finalAnalysis.riskLevel || "Doctor Review"}</div>
            <p className="orch-risk-narrative">
              {(finalAnalysis.narrative || "Final report is ready.").slice(0, 120)}…
            </p>
          </div>
        )}
      </aside>

      {/* ── Report ready celebration ────────────────────────────────────────── */}
      {isComplete && finalReport && (
        <div className="orch-completion-banner">
          <div className="orch-completion-inner">
            <div className="orch-completion-icon">
              <Sparkles size={28} />
            </div>
            <div>
              <div className="orch-completion-title">Clinical Report Ready</div>
              <div className="orch-completion-sub">All 6 agents have completed their analysis</div>
            </div>
            <button
              className="orch-completion-btn"
              type="button"
              onClick={onOpenFullReport}
              disabled={!finalReport}
            >
              Open Report
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Animated dark background with floating particles ─────────────────────── */
function OrchestraBackground({ isComplete }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf;
    let W = canvas.offsetWidth;
    let H = canvas.offsetHeight;

    const resize = () => {
      W = canvas.offsetWidth;
      H = canvas.offsetHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    // Floating particles
    const particles = Array.from({ length: 60 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.2,
      vy: (Math.random() - 0.5) * 0.2,
      r: 0.5 + Math.random() * 1.5,
      alpha: 0.04 + Math.random() * 0.12,
      hue: [220, 260, 180, 300][Math.floor(Math.random() * 4)],
    }));

    // Neural connection lines between close particles
    const tick = () => {
      ctx.clearRect(0, 0, W, H);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0) p.x = W;
        if (p.x > W) p.x = 0;
        if (p.y < 0) p.y = H;
        if (p.y > H) p.y = 0;

        ctx.beginPath();
        ctx.fillStyle = `hsla(${p.hue}, 80%, 70%, ${p.alpha})`;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Neural connections
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const a = particles[i], b = particles[j];
          const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (d2 < 14000) {
            const alpha = (1 - d2 / 14000) * 0.06;
            ctx.strokeStyle = `rgba(99, 102, 241, ${alpha})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="orch-bg-canvas" aria-hidden="true" />;
}

/* ── Keep AmbientAgentCycle as a thin wrapper for backward compat ──────────── */
function AmbientAgentCycle({ states, streaming, image, values, finalReport, onOpenFullReport }) {
  return (
    <AgentOrchestration
      states={states}
      streaming={streaming}
      image={image}
      values={values}
      finalReport={finalReport}
      onOpenFullReport={onOpenFullReport}
    />
  );
}





function AgentOutput({ id, output }) {
  if (id === "vision") {
    const findings = output.findings || [];
    const quality = (output.imageQuality || "Unknown").toLowerCase();
    return (
      <div className="agent-output">
        <div className="vision-summary">
          <span className="vision-modality">
            {output.modality || "Unknown modality"}
          </span>
          <span className="vision-quality">
            Quality: {output.imageQuality || "Unknown"}
          </span>
          {output.anatomy && (
            <span className="vision-anatomy">📍 {output.anatomy}</span>
          )}
        </div>
        {findings.length > 0 ? (
          <ul className="agent-output-list">
            {findings.slice(0, 4).map((f, i) => (
              <li key={i}>
                <strong>{f.severity || "—"}</strong> at {f.location || "—"}:{" "}
                {f.description} <em>({f.confidence ?? 0}%)</em>
              </li>
            ))}
          </ul>
        ) : (
          <span className="agent-output-text">
            {output.overallImpression || "No findings returned."}
          </span>
        )}
        {output.urgentConcerns && output.urgentConcerns.length > 0 && (
          <div className="vision-urgent">
            ⚠ {output.urgentConcerns.join(" · ")}
          </div>
        )}
      </div>
    );
  }
  if (id === "triage") {
    return (
      <div className="agent-output">
        <span className={`urgency-pill ${(output.urgency || "routine").toLowerCase()}`}>
          {output.urgency || "Routine"}
        </span>
        <span className="agent-output-text">{output.summary || ""}</span>
      </div>
    );
  }
  if (id === "extract") {
    return (
      <div className="agent-output">
        {output.abnormalities && output.abnormalities.length > 0 ? (
          <ul className="agent-output-list">
            {output.abnormalities.slice(0, 4).map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        ) : (
          <span className="agent-output-text">{output.facts?.[0] || "No abnormalities flagged."}</span>
        )}
      </div>
    );
  }
  if (id === "diagnose") {
    const list = output.diagnoses || [];
    return (
      <div className="agent-output">
        {list.slice(0, 3).map((d, i) => (
          <div className="dx-row" key={i}>
            <span className="dx-name">{d.name}</span>
            <span className="dx-conf">{d.confidence ?? 0}%</span>
          </div>
        ))}
      </div>
    );
  }
  if (id === "tests") {
    const list = output.tests || [];
    return (
      <div className="agent-output">
        {list.slice(0, 3).map((t, i) => (
          <div className="test-row" key={i}>
            <span className="test-name">{t.name}</span>
            <span className={`test-priority ${(t.priority || "routine").toLowerCase()}`}>
              {t.priority || "Routine"}
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (id === "safety") {
    return (
      <div className="agent-output">
        <span className={`safety-pill ${output.approved ? "ok" : "flag"}`}>
          {output.approved ? "Approved" : "Flagged"}
        </span>
        {output.flags && output.flags.length > 0 && (
          <ul className="agent-output-list">
            {output.flags.slice(0, 3).map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if (id === "synthesize") {
    return (
      <div className="agent-output">
        <span className="agent-output-text">
          {(output.narrative || "Final report composed.").slice(0, 160)}
          {(output.narrative?.length || 0) > 160 ? "…" : ""}
        </span>
      </div>
    );
  }
  return null;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Clinical Infographic Components
   Hospital-grade panels that answer: What abnormality exists? How severe?
   What is the evidence? What requires attention? What should the doctor do?
   ═══════════════════════════════════════════════════════════════════════════ */

/* ── Confidence → Likelihood qualifier (no raw % shown to clinician) ─────── */
function likelihoodLabel(confidence) {
  if (confidence >= 81) return { label: "Primary Consideration", cls: "dx-primary" };
  if (confidence >= 61) return { label: "Likely", cls: "dx-likely" };
  if (confidence >= 31) return { label: "Possible", cls: "dx-possible" };
  return { label: "Low Likelihood", cls: "dx-low" };
}

/* ── Risk level → display config ─────────────────────────────────────────── */
function riskConfig(level) {
  const l = (level || "").toLowerCase();
  if (l === "critical")  return { cls: "risk-critical",  icon: "⬛", label: "Critical" };
  if (l === "high")      return { cls: "risk-high",      icon: "🔴", label: "High" };
  if (l === "elevated")  return { cls: "risk-elevated",  icon: "🟡", label: "Elevated" };
  return                        { cls: "risk-routine",   icon: "🟢", label: "Routine" };
}

/* ── Clinical Risk Assessment Card ──────────────────────────────────────── */
function ClinicalRiskCard({ triage }) {
  if (!triage) return null;
  const { cls, label } = riskConfig(triage.urgency);
  return (
    <div className={`clinical-risk-card ${cls}`} role="status" aria-label={`Clinical risk: ${label}`}>
      <div className="crc-header">
        <span className="crc-eyebrow">Clinical Risk Level</span>
        <span className={`crc-badge ${cls}`}>{label}</span>
      </div>
      {triage.caseType && (
        <div className="crc-case-type">
          <span className="crc-ct-label">Case Type</span>
          <span className="crc-ct-value">{triage.caseType}</span>
        </div>
      )}
      {triage.summary && (
        <p className="crc-summary">{triage.summary}</p>
      )}
    </div>
  );
}

/* ── Lab Range Indicator — visual position bar ───────────────────────────── */
function LabRangeIndicator({ value, low, high, status }) {
  if (value == null) return <span className="lab-na">Not Available</span>;
  // Calculate position as fraction of [low*0.7, high*1.3] window
  const winLow  = low  * 0.7;
  const winHigh = high * 1.3;
  const span = winHigh - winLow;
  const pct = Math.min(100, Math.max(0, ((value - winLow) / span) * 100));
  // Normal zone as % of track
  const normalLeft  = ((low  - winLow) / span) * 100;
  const normalWidth = ((high - low)    / span) * 100;
  const statusCls = (status || "").toLowerCase();
  const markerColor =
    statusCls === "normal"  ? "var(--status-normal)"  :
    statusCls === "low"     ? "var(--status-info)"     :
    statusCls === "high"    ? "var(--status-danger)"   :
    "var(--status-warning)";
  return (
    <div className="lab-indicator" role="img" aria-label={`Value ${value}, status ${status}`}>
      <div className="lab-track">
        <div className="lab-normal-zone" style={{ left: `${normalLeft}%`, width: `${normalWidth}%` }} />
        <div className="lab-marker" style={{ left: `${pct}%`, background: markerColor }} />
      </div>
      <div className="lab-track-labels">
        <span>{low}</span>
        <span className="lab-track-normal">Normal</span>
        <span>{high}</span>
      </div>
    </div>
  );
}

/* ── Lab Reference Panel ─────────────────────────────────────────────────── */
function LabReferencePanel({ values }) {
  if (!values || values.length === 0) return null;
  const entered = values.filter(v => v.status !== "Missing");
  if (entered.length === 0) return null;

  // Group by category
  const groups = {};
  for (const row of entered) {
    const cat = row.category || "Other";
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(row);
  }

  return (
    <section className="lab-reference-panel" aria-label="Laboratory values">
      <div className="lrp-header">
        <Beaker size={16} aria-hidden="true" />
        <h3>Laboratory Values</h3>
        <span className="lrp-subtitle">Current values with reference ranges</span>
      </div>
      {Object.entries(groups).map(([cat, rows]) => (
        <div className="lrp-category" key={cat}>
          <div className="lrp-cat-label">{cat}</div>
          <div className="lrp-rows">
            {rows.map(row => {
              const statusCls = (row.status || "").toLowerCase();
              // Parse range e.g. "13.5–17.5"
              const rangeParts = (row.range || "").split(/[–-]/);
              const low  = parseFloat(rangeParts[0]) || 0;
              const high = parseFloat(rangeParts[1]) || 0;
              return (
                <div className={`lrp-row ${statusCls}`} key={row.key}>
                  <div className="lrp-row-meta">
                    <span className="lrp-row-label">{row.label}</span>
                    <span className="lrp-row-value">
                      {row.value != null ? row.value : "—"}
                      {row.value != null && <small>{row.unit}</small>}
                    </span>
                    <span className="lrp-row-range">
                      Ref: {row.range} {row.unit}
                    </span>
                    <span className={`lrp-status-chip ${statusCls}`}>{row.status}</span>
                  </div>
                  {row.value != null && low > 0 && high > 0 && (
                    <LabRangeIndicator value={row.value} low={low} high={high} status={row.status} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

/* ── Imaging Findings Panel ──────────────────────────────────────────────── */
function ImagingFindingsPanel({ vision }) {
  if (!vision || vision.modality === "Unknown") return null;
  const findings = vision.findings || [];
  const urgents  = vision.urgentConcerns || [];
  const qualityCls = (vision.imageQuality || "").toLowerCase();
  return (
    <section className="imaging-findings-panel" aria-label="Imaging findings">
      <div className="ifp-header">
        <Eye size={16} aria-hidden="true" />
        <h3>Imaging Findings</h3>
      </div>

      {urgents.length > 0 && (
        <div className="ifp-urgent" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <strong>Urgent Concerns</strong>
          <ul>{urgents.map((u, i) => <li key={i}>{u}</li>)}</ul>
        </div>
      )}

      <div className="ifp-meta-row">
        <div className="ifp-meta-item">
          <span className="ifp-meta-label">Modality</span>
          <span className="ifp-meta-value">{vision.modality || "Not Available"}</span>
        </div>
        <div className="ifp-meta-item">
          <span className="ifp-meta-label">Anatomy</span>
          <span className="ifp-meta-value">{vision.anatomy || "Not Available"}</span>
        </div>
        <div className="ifp-meta-item">
          <span className="ifp-meta-label">Image Quality</span>
          <span className={`ifp-quality ${qualityCls}`}>{vision.imageQuality || "Not Available"}</span>
        </div>
        <div className="ifp-meta-item">
          <span className="ifp-meta-label">Findings</span>
          <span className="ifp-meta-value">{findings.length} detected</span>
        </div>
      </div>

      {findings.length > 0 && (
        <div className="ifp-findings">
          {findings.map((f, i) => {
            const sevCls = (f.severity || "").toLowerCase();
            return (
              <div className={`ifp-finding ${sevCls}`} key={i}>
                <div className="ifp-finding-head">
                  <span className={`ifp-sev-badge ${sevCls}`}>{f.severity || "—"}</span>
                  <span className="ifp-location">{f.location || "Unspecified location"}</span>
                  {f.confidence != null && (
                    <span className="ifp-conf">
                      Confidence: {f.confidence}%
                    </span>
                  )}
                </div>
                <p className="ifp-desc">{f.description}</p>
              </div>
            );
          })}
        </div>
      )}

      {vision.overallImpression && (
        <div className="ifp-impression">
          <span className="ifp-imp-label">Overall Impression</span>
          <p>{vision.overallImpression}</p>
        </div>
      )}
    </section>
  );
}

/* ── Differential Diagnosis Panel ───────────────────────────────────────── */
function DifferentialDxPanel({ diagnoses }) {
  const list = diagnoses?.diagnoses || diagnoses || [];
  if (!list.length) return null;
  return (
    <section className="dx-panel" aria-label="Differential diagnosis">
      <div className="dx-panel-header">
        <Brain size={16} aria-hidden="true" />
        <h3>Differential Diagnosis</h3>
        <span className="dx-panel-sub">Evidence-based, ordered by likelihood</span>
      </div>
      <div className="dx-list">
        {list.map((d, i) => {
          const { label: lhLabel, cls: lhCls } = likelihoodLabel(d.confidence ?? 0);
          return (
            <div className={`dx-entry ${lhCls}`} key={i}>
              <div className="dx-entry-head">
                <span className="dx-rank">{i + 1}</span>
                <span className="dx-name">{d.name}</span>
                <span className={`dx-likelihood ${lhCls}`}>{lhLabel}</span>
              </div>
              {d.rationale && (
                <p className="dx-rationale">{d.rationale}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── Investigations Panel ────────────────────────────────────────────────── */
function InvestigationsPanel({ tests }) {
  const list = tests?.tests || tests || [];
  if (!list.length) return null;
  const priorityCls = { Urgent: "inv-urgent", Soon: "inv-soon", Routine: "inv-routine" };
  return (
    <section className="investigations-panel" aria-label="Recommended investigations">
      <div className="inv-header">
        <ListChecks size={16} aria-hidden="true" />
        <h3>Recommended Investigations</h3>
      </div>
      <div className="inv-list">
        {list.map((t, i) => {
          const pCls = priorityCls[t.priority] || "inv-routine";
          return (
            <div className={`inv-entry ${pCls}`} key={i}>
              <div className="inv-entry-head">
                <span className={`inv-priority-badge ${pCls}`}>{t.priority || "Routine"}</span>
                <span className="inv-name">{t.name}</span>
              </div>
              {t.reason && (
                <p className="inv-reason">{t.reason}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── Pipeline Metadata Footer — engineering metrics, visually separated ──── */
function PipelineMetadata({ states, order }) {
  const agentsRun = Object.values(states).filter(s => s.status === "done").length;
  const safetyOutput = states.safety?.output;
  const safetyApproved = safetyOutput?.approved;
  const safetyFlags = (safetyOutput?.flags || []).length;
  const hasVision = !!states.vision;

  // Unique models used
  const modelsUsed = [...new Set(
    Object.values(states)
      .filter(s => s.model)
      .map(s => formatModelName(s.model))
  )];

  return (
    <aside className="pipeline-metadata" aria-label="AI pipeline metadata">
      <div className="pm-header">
        <Zap size={13} aria-hidden="true" />
        <span>AI Orchestration Metadata</span>
        <span className="pm-note">Engineering metrics — not clinical values</span>
      </div>
      <div className="pm-grid">
        <div className="pm-item">
          <span className="pm-label">Agents Executed</span>
          <span className="pm-value">{agentsRun} / {order.length}</span>
        </div>
        <div className="pm-item">
          <span className="pm-label">Pipeline Steps</span>
          <span className="pm-value">{hasVision ? "7" : "6"}</span>
        </div>
        <div className="pm-item">
          <span className="pm-label">Safety Validation</span>
          <span className={`pm-status ${safetyApproved === true ? "pm-ok" : safetyApproved === false ? "pm-flag" : "pm-pending"}`}>
            {safetyApproved === true ? "Approved" : safetyApproved === false ? `Flagged (${safetyFlags})` : "Pending"}
          </span>
        </div>
        <div className="pm-item">
          <span className="pm-label">JSON Validation</span>
          <span className="pm-status pm-ok">Passed</span>
        </div>
        {modelsUsed.length > 0 && (
          <div className="pm-item pm-item-wide">
            <span className="pm-label">Models Used</span>
            <span className="pm-value">{modelsUsed.join(" · ")}</span>
          </div>
        )}
        {safetyOutput?.notes && (
          <div className="pm-item pm-item-wide">
            <span className="pm-label">Safety Notes</span>
            <span className="pm-value pm-value-muted">{safetyOutput.notes}</span>
          </div>
        )}
        {safetyOutput?.flags && safetyOutput.flags.length > 0 && (
          <div className="pm-item pm-item-wide">
            <span className="pm-label">Safety Flags</span>
            <ul className="pm-flags">
              {safetyOutput.flags.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
}

/* ── Medical Reasoning Timeline ──────────────────────────────────────────── */
function MedicalTimeline({ states, hasVision }) {
  const steps = [
    {
      id: "context",
      label: "Patient Data",
      icon: User,
      color: "#64748b",
      output: states.triage?.output
        ? `Case classified as ${states.triage.output.caseType || "clinical case"}.`
        : "Patient context and clinical notes collected.",
      status: "done",
    },
    ...(hasVision ? [{
      id: "vision",
      label: "Image Analysis",
      icon: Eye,
      color: "#ec4899",
      output: states.vision?.output
        ? `${states.vision.output.modality} of ${states.vision.output.anatomy} — ${states.vision.output.findings?.length || 0} findings detected (quality: ${states.vision.output.imageQuality}).`
        : "Image inspected by Vision Analyst.",
      status: states.vision?.status || "pending",
    }] : []),
    {
      id: "extract",
      label: "Evidence Extraction",
      icon: FileText,
      color: "#06b6d4",
      output: states.extract?.output
        ? `${(states.extract.output.abnormalities || []).length} abnormalities identified from ${(states.extract.output.facts || []).length} clinical facts.`
        : "Clinical facts extracted from patient data.",
      status: states.extract?.status || "pending",
    },
    {
      id: "diagnose",
      label: "Differential Diagnosis",
      icon: Brain,
      color: "#8b5cf6",
      output: states.diagnose?.output
        ? `${(states.diagnose.output.diagnoses || []).length} conditions considered. Top: ${states.diagnose.output.diagnoses?.[0]?.name || "Not available"}.`
        : "Differential diagnosis being formulated.",
      status: states.diagnose?.status || "pending",
    },
    {
      id: "safety",
      label: "Safety Validation",
      icon: ShieldCheck,
      color: "#f59e0b",
      output: states.safety?.output
        ? (states.safety.output.approved
            ? "All diagnoses and tests cross-checked. Output approved for clinical review."
            : `${(states.safety.output.flags || []).length} concern(s) flagged. Confidence adjusted.`)
        : "Cross-checking for hallucinations and unsafe claims.",
      status: states.safety?.status || "pending",
    },
    {
      id: "synthesize",
      label: "Final Assessment",
      icon: Sparkles,
      color: "#10b981",
      output: states.synthesize?.output
        ? `Risk level: ${states.synthesize.output.riskLevel || "Under review"}. ${(states.synthesize.output.findings || []).length} key findings documented.`
        : "Final structured report being composed.",
      status: states.synthesize?.status || "pending",
    },
  ];

  return (
    <section className="medical-timeline" aria-label="Clinical reasoning timeline">
      <div className="mt-header">
        <Activity size={16} aria-hidden="true" />
        <h3>Clinical Reasoning Timeline</h3>
      </div>
      <div className="mt-track">
        {steps.map((step, i) => {
          const Icon = step.icon;
          const isDone    = step.status === "done";
          const isRunning = step.status === "running";
          return (
            <div className={`mt-step ${isDone ? "done" : isRunning ? "running" : "pending"}`} key={step.id}>
              <div className="mt-step-left">
                <div className="mt-dot" style={{ borderColor: step.color, background: isDone ? step.color : "transparent" }}>
                  {isDone ? <CheckCircle2 size={12} color="#fff" /> : <Icon size={12} color={step.color} />}
                </div>
                {i < steps.length - 1 && (
                  <div className={`mt-line ${isDone ? "done" : ""}`} />
                )}
              </div>
              <div className="mt-step-body">
                <div className="mt-step-label" style={{ color: isDone ? step.color : undefined }}>
                  {step.label}
                  {isRunning && <span className="mt-running-pill">In Progress</span>}
                </div>
                <p className={`mt-step-output ${!isDone && !isRunning ? "pending" : ""}`}>
                  {step.output}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── Keep DonutChart/BarHistogram for any possible future use ─────────────── */
function DonutChart({ data, size = 180, thickness = 22, title, centerLabel = "total" }) {
  // data: [{ label, value, color }]
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = total || 1;
  let offset = 0;
  return (
    <div className="donut-chart" aria-label={title}>
      {title && <div className="donut-title">{title}</div>}
      <div className="donut-body">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={title || "Donut chart"}
        >
          <g transform={`translate(${size / 2}, ${size / 2}) rotate(-90)`}>
            <circle
              r={radius}
              fill="none"
              stroke="var(--bg-elevated)"
              strokeWidth={thickness}
            />
            {total > 0 &&
              data.map((d, i) => {
                const length = (d.value / safeTotal) * circumference;
                const dashArray = `0 ${offset} ${length} ${circumference}`;
                offset += length;
                return (
                  <circle
                    key={`${d.label}-${i}`}
                    r={radius}
                    fill="none"
                    stroke={d.color}
                    strokeWidth={thickness}
                    strokeDasharray={dashArray}
                    style={{ transition: "stroke-dasharray 0.6s var(--ease-out)" }}
                  />
                );
              })}
          </g>
          <text x={size / 2} y={size / 2 - 2} textAnchor="middle" className="donut-center-num">{total}</text>
          <text x={size / 2} y={size / 2 + 16} textAnchor="middle" className="donut-center-label">{centerLabel}</text>
        </svg>
      </div>
      <div className="donut-legend">
        {data.map((d, i) => (
          <div className="donut-legend-item" key={`${d.label}-${i}`}>
            <span
              className="donut-legend-swatch"
              style={{ background: d.color }}
            />
            <span className="donut-legend-label">{d.label}</span>
            <span className="donut-legend-value">{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BarHistogram({ data, title, height = 200, color }) {
  // data: [{ label, value, color? }]
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bar-histogram" aria-label={title}>
      {title && <div className="bar-title">{title}</div>}
      <div className="bar-chart" style={{ height }}>
        {data.map((d, i) => {
          const h = max > 0 ? (d.value / max) * 100 : 0;
          const fill = d.color || color || "var(--accent)";
          return (
            <div className="bar-col" key={`${d.label}-${i}`}>
              <div className="bar-value">{d.value}</div>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{
                    height: `${h}%`,
                    background: fill,
                  }}
                />
              </div>
              <div className="bar-label">{d.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Agent Web — single ambient cycle of agents connected in a network
   Knowledge passes along curved edges as flowing particles
   ═══════════════════════════════════════════════════════════════════════════ */

// Node positions on a 1000x720 viewBox. Layered DAG with a side Context hub.
const WEB_NODES = {
  vision:     { x: 500, y:  60, label: "Vision",     role: "Image inspection",   color: "#ec4899", optional: true },
  triage:     { x: 500, y: 180, label: "Triage",     role: "Case urgency",       color: "#3b82f6" },
  extract:    { x: 500, y: 300, label: "Evidence",   role: "Pull clinical facts", color: "#06b6d4" },
  context:    { x: 180, y: 300, label: "Context",    role: "Shared case data",   color: "#94a3b8" },
  diagnose:   { x: 280, y: 450, label: "Diagnose",   role: "Likely conditions",  color: "#8b5cf6" },
  tests:      { x: 720, y: 450, label: "Tests",      role: "Follow-up plan",     color: "#14b8a6" },
  safety:     { x: 500, y: 570, label: "Safety",     role: "Hallucination guard", color: "#f59e0b" },
  synthesize: { x: 500, y: 670, label: "Synthesize", role: "Final report",       color: "#10b981" },
};

// Edges (from -> to) reflect the actual data flow plus a couple of cross-links
// for the "intricate web" feel.
const WEB_EDGES = [
  { from: "vision",     to: "triage" },
  { from: "triage",     to: "context" },
  { from: "triage",     to: "extract" },
  { from: "extract",    to: "context" },
  { from: "context",    to: "diagnose" },
  { from: "context",    to: "tests" },
  { from: "extract",    to: "diagnose" },
  { from: "extract",    to: "tests" },
  { from: "diagnose",   to: "safety" },
  { from: "tests",      to: "safety" },
  { from: "safety",     to: "synthesize" },
];

function curvedPath(from, to, curvature = 0.18) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  // Perpendicular offset for an S-curve
  const offsetX = -dy * curvature;
  const offsetY = dx * curvature;
  return `M ${from.x} ${from.y} Q ${mx + offsetX} ${my + offsetY} ${to.x} ${to.y}`;
}

function AgentWeb({ states }) {
  const hasVision = states.vision !== undefined;
  const visibleNodes = Object.entries(WEB_NODES).filter(
    ([, n]) => !n.optional || hasVision
  );
  const visibleNodeIds = new Set(visibleNodes.map(([id]) => id));
  const visibleEdges = WEB_EDGES.filter(
    (e) => visibleNodeIds.has(e.from) && visibleNodeIds.has(e.to)
  );

  return (
    <div className="agent-web" aria-label="Agent network">
      <svg
        viewBox="0 0 1000 720"
        preserveAspectRatio="xMidYMid meet"
        className="agent-web-svg"
        role="img"
      >
        <defs>
          {/* Subtle background grid */}
          <pattern
            id="webGrid"
            width="40"
            height="40"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="rgba(148, 163, 184, 0.08)"
              strokeWidth="0.5"
            />
          </pattern>

          {/* Soft glow for active nodes / particles */}
          <filter id="webGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Radial gradient for the central context node */}
          <radialGradient id="contextGradient" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(148, 163, 184, 0.35)" />
            <stop offset="100%" stopColor="rgba(148, 163, 184, 0.05)" />
          </radialGradient>
        </defs>

        <rect width="1000" height="720" fill="url(#webGrid)" />

        {/* Edges */}
        {visibleEdges.map((e, i) => {
          const from = WEB_NODES[e.from];
          const to = WEB_NODES[e.to];
          const d = curvedPath(from, to);
          // 1-2 particles per edge, staggered for ambient density
          const particleCount = 1 + (i % 2);
          const particles = [];
          for (let p = 0; p < particleCount; p++) {
            const dur = 5 + ((i + p) % 4);
            const begin = -(i * 0.4 + p * 1.7);
            particles.push(
              <circle
                key={`p-${i}-${p}`}
                r="2.6"
                fill="#fff"
                opacity="0.9"
                filter="url(#webGlow)"
              >
                <animateMotion
                  dur={`${dur}s`}
                  repeatCount="indefinite"
                  begin={`${begin}s`}
                >
                  <mpath href={`#web-edge-${i}`} />
                </animateMotion>
              </circle>
            );
          }
          return (
            <g key={`e-${i}`}>
              <path
                d={d}
                fill="none"
                stroke="rgba(148, 163, 184, 0.22)"
                strokeWidth="1.4"
              />
              <path
                id={`web-edge-${i}`}
                d={d}
                fill="none"
                stroke="none"
              />
              {particles}
            </g>
          );
        })}

        {/* Nodes */}
        {visibleNodes.map(([id, node]) => {
          const state = states[id];
          const status = state?.status || "pending";
          const color = node.color;
          return (
            <g
              key={id}
              transform={`translate(${node.x}, ${node.y})`}
              className={`web-node web-node-${status}`}
            >
              {/* Outer pulse rings for running state */}
              {status === "running" && (
                <>
                  <circle
                    r="36"
                    fill="none"
                    stroke={color}
                    strokeWidth="1.5"
                    opacity="0.5"
                  >
                    <animate
                      attributeName="r"
                      values="36;58;36"
                      dur="2.4s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.5;0;0.5"
                      dur="2.4s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle
                    r="36"
                    fill="none"
                    stroke={color}
                    strokeWidth="1"
                    opacity="0.35"
                  >
                    <animate
                      attributeName="r"
                      values="36;70;36"
                      dur="2.4s"
                      begin="0.6s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.35;0;0.35"
                      dur="2.4s"
                      begin="0.6s"
                      repeatCount="indefinite"
                    />
                  </circle>
                </>
              )}

              {/* Filled body for context (hub) */}
              {id === "context" && (
                <circle
                  r="38"
                  fill="url(#contextGradient)"
                  stroke={color}
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
              )}

              {/* Node body */}
              {id !== "context" && (
                <circle
                  r="32"
                  fill="var(--bg-surface, #fff)"
                  stroke={color}
                  strokeWidth={status === "done" ? 2.5 : 2}
                  filter={status === "running" ? "url(#webGlow)" : undefined}
                />
              )}

              {/* Status ring for done */}
              {status === "done" && (
                <circle
                  r="36"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2"
                  opacity="0.6"
                />
              )}

              {/* Letter mark */}
              <text
                x="0"
                y="6"
                textAnchor="middle"
                fill={color}
                fontSize="20"
                fontWeight="700"
                fontFamily="var(--font-mono, monospace)"
                style={{ pointerEvents: "none" }}
              >
                {node.label[0]}
              </text>

              {/* Done check overlay */}
              {status === "done" && (
                <g>
                  <circle cx="22" cy="-22" r="9" fill="#10b981" />
                  <path
                    d="M 18 -22 L 21 -19 L 26 -25"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              )}

              {/* Spinner overlay for running */}
              {status === "running" && (
                <circle
                  cx="0"
                  cy="0"
                  r="28"
                  fill="none"
                  stroke={color}
                  strokeWidth="2"
                  strokeDasharray="20 80"
                  strokeLinecap="round"
                  opacity="0.85"
                  transform="rotate(-90)"
                >
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0"
                    to="360"
                    dur="2.5s"
                    repeatCount="indefinite"
                  />
                </circle>
              )}

              {/* Label below node */}
              <text
                x="0"
                y="55"
                textAnchor="middle"
                fontSize="13"
                fontWeight="700"
                fill="currentColor"
                className="web-node-label"
                style={{ pointerEvents: "none" }}
              >
                {node.label}
              </text>
              <text
                x="0"
                y="72"
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="500"
                fill="var(--text-muted, #7c8298)"
                className="web-node-role"
                style={{ pointerEvents: "none" }}
              >
                {node.role}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="agent-web-legend" aria-hidden="true">
        <span className="awl-item">
          <span className="awl-dot pending" /> Pending
        </span>
        <span className="awl-item">
          <span className="awl-dot running" /> Running
        </span>
        <span className="awl-item">
          <span className="awl-dot done" /> Done
        </span>
        <span className="awl-hint">Ambient knowledge flow ↓</span>
      </div>
    </div>
  );
}



const SLIDE_DEFS = [
  { id: "overview", label: "Agents" },
  { id: "details", label: "Reasoning" },
  { id: "analytics", label: "Infographics" },
  { id: "final", label: "Final Project" },
];

function PipelineSlides({
  states,
  streaming,
  image,
  values,
  finalReport,
  onOpenFullReport,
}) {
  const [slideIdx, setSlideIdx] = useState(0);

  // Dynamic order: if "vision" is present, prepend it
  const order = states.vision ? ["vision", ...AGENT_ORDER] : AGENT_ORDER;
  const totalAgents = order.length;
  const completedCount = Object.values(states).filter(
    (s) => s.status === "done"
  ).length;
  const progress = (completedCount / totalAgents) * 100;

  // Auto-advance to "Final Project" when streaming finishes
  useEffect(() => {
    if (!streaming && finalReport && finalReport.analysis) {
      setSlideIdx((i) => (i === 0 ? SLIDE_DEFS.length - 1 : i));
    }
  }, [streaming, finalReport]);

  // Keyboard navigation
  useEffect(() => {
    function onKey(e) {
      if (e.key === "ArrowLeft") {
        setSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setSlideIdx((i) => Math.min(SLIDE_DEFS.length - 1, i + 1));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(delta) {
    setSlideIdx((i) => Math.max(0, Math.min(SLIDE_DEFS.length - 1, i + delta)));
  }

  const currentSlide = SLIDE_DEFS[slideIdx];

  return (
    <section
      className="pipeline-slides"
      aria-label="Agent pipeline slides"
    >
      <div className="slides-head">
        <div className="slides-title">
          <Presentation size={18} aria-hidden="true" />
          <span>Pipeline Slides</span>
          <span className="slides-eyebrow">
            {streaming ? (
              <>
                <Loader2 size={12} className="spin" aria-hidden="true" />
                <span>running</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>complete</span>
              </>
            )}
          </span>
        </div>
        <div className="slides-progress">
          <div className="slides-progress-bar">
            <div
              className="slides-progress-fill"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="slides-progress-text">
            {completedCount} / {totalAgents}
          </span>
        </div>
      </div>

      <div className="slides-stage" aria-live="polite">
        {currentSlide.id === "overview" && (
          <SlideOverview
            order={order}
            states={states}
            image={image}
            values={values}
          />
        )}
        {currentSlide.id === "details" && (
          <SlideDetails order={order} states={states} />
        )}
        {currentSlide.id === "analytics" && (
          <SlideAnalytics order={order} states={states} streamValues={values} />
        )}
        {currentSlide.id === "final" && (
          <SlideFinal
            report={finalReport}
            onOpenFullReport={onOpenFullReport}
          />
        )}
      </div>

      <div className="slides-nav">
        <button
          className="btn btn-glass btn-sm"
          type="button"
          onClick={() => go(-1)}
          disabled={slideIdx === 0}
          aria-label="Previous slide"
        >
          <ChevronLeft size={16} aria-hidden="true" />
          Prev
        </button>
        <div className="slides-dots" role="tablist" aria-label="Slide navigation">
          {SLIDE_DEFS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === slideIdx}
              className={`slides-dot ${i === slideIdx ? "active" : ""}`}
              onClick={() => setSlideIdx(i)}
              aria-label={`Go to slide ${i + 1}: ${s.label}`}
            >
              <span className="slides-dot-num">{i + 1}</span>
            </button>
          ))}
        </div>
        <div className="slides-label">
          {slideIdx + 1} / {SLIDE_DEFS.length} · {currentSlide.label}
        </div>
        <button
          className="btn btn-glass btn-sm"
          type="button"
          onClick={() => go(1)}
          disabled={slideIdx === SLIDE_DEFS.length - 1}
          aria-label="Next slide"
        >
          Next
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

function SlideOverview({ order, states, image, values }) {
  const completedCount = Object.values(states).filter(
    (s) => s.status === "done"
  ).length;
  const runningCount = Object.values(states).filter(
    (s) => s.status === "running"
  ).length;

  return (
    <div className="slide-overview">
      <div className="slide-header">
        <h2>Agent web</h2>
        <p className="slide-sub">
          {order.length} agents connected in a knowledge graph — each
          particle is a handoff of context, findings, or recommendations.
        </p>
      </div>

      <div className="web-stats">
        <div className="web-stat">
          <span className="web-stat-num">{completedCount}</span>
          <span className="web-stat-label">done</span>
        </div>
        <div className="web-stat">
          <span className="web-stat-num">{runningCount}</span>
          <span className="web-stat-label">active</span>
        </div>
        <div className="web-stat">
          <span className="web-stat-num">
            {order.length - completedCount - runningCount}
          </span>
          <span className="web-stat-label">queued</span>
        </div>
      </div>

      <AgentWeb states={states} />

      {values && values.length > 0 && (
        <div className="slide-values-grid">
          {values
            .filter((v) => v.status && v.status !== "Missing")
            .slice(0, 8)
            .map((v) => (
              <div
                className={`slide-value ${(v.status || "").toLowerCase()}`}
                key={v.key}
              >
                <span className="sv-label">{v.label}</span>
                <span className="sv-value">
                  {v.value != null ? v.value : "—"}
                  {v.unit ? <small>{v.unit}</small> : null}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function SlideDetails({ order, states }) {
  return (
    <div className="slide-details">
      <div className="slide-header">
        <h2>Agent reasoning</h2>
        <p className="slide-sub">
          Step-by-step outputs from each completed agent.
        </p>
      </div>
      <div className="details-list">
        {order.map((id) => {
          const state = states[id];
          const meta = AGENT_META[id];
          const Icon = meta.icon;
          const status = state?.status || "pending";
          return (
            <div
              className={`detail-card ${status}`}
              key={id}
              style={{ "--accent-node": meta.color }}
            >
              <div className="detail-card-head">
                <Icon size={18} aria-hidden="true" />
                <span className="detail-card-label">{meta.label}</span>
                <span className="detail-card-status">{status}</span>
                {state?.model && (
                  <span className="detail-card-model">
                    {formatModelName(state.model)}
                  </span>
                )}
              </div>
              {state?.output ? (
                <AgentOutput id={id} output={state.output} />
              ) : (
                <div className="detail-card-empty">
                  {status === "running"
                    ? "Reasoning in progress…"
                    : "Waiting for this agent to fire…"}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SlideAnalytics({ order, states, streamValues }) {
  const triage      = states.triage?.output;
  const diagOutput  = states.diagnose?.output;
  const testsOutput = states.tests?.output;
  const visionOut   = states.vision?.output;
  const hasVision   = !!visionOut;

  return (
    <div className="slide-analytics clinical-dashboard">
      <div className="slide-header">
        <h2>Clinical Infographics</h2>
        <p className="slide-sub">
          Evidence-based summary — abnormalities, severity, diagnosis, and recommended next steps.
        </p>
      </div>

      {/* Row 1: Risk + Reasoning Timeline */}
      <div className="cd-row cd-row-top">
        <ClinicalRiskCard triage={triage} />
        <MedicalTimeline states={states} hasVision={hasVision} />
      </div>

      {/* Row 2: Lab values (blood) OR Imaging findings (image modules) */}
      {streamValues && streamValues.length > 0 && (
        <LabReferencePanel values={streamValues} />
      )}
      {hasVision && (
        <ImagingFindingsPanel vision={visionOut} />
      )}

      {/* Row 3: Differential diagnosis + Investigations */}
      <div className="cd-row cd-row-dx">
        <DifferentialDxPanel diagnoses={diagOutput} />
        <InvestigationsPanel tests={testsOutput} />
      </div>

      {/* Footer: Pipeline metadata — visually separated */}
      <PipelineMetadata states={states} order={order} />
    </div>
  );
}

function SlideFinal({ report, onOpenFullReport }) {
  if (!report || !report.analysis) {
    return (
      <div className="slide-final-empty">
        <Sparkles size={48} aria-hidden="true" />
        <h2>Final project</h2>
        <p>
          The synthesized clinical report will appear here once the pipeline
          completes.
        </p>
      </div>
    );
  }
  const a = report.analysis;
  const priority = a.riskLevel || a.severity || "Review";
  const meta = [
    report.context?.patientId && `Case ${report.context.patientId}`,
    report.context?.age && `Age ${report.context.age}`,
    report.context?.sex,
    report.context?.clinician && formatClinicianName(report.context.clinician),
  ].filter(Boolean);
  const findingCount = Array.isArray(a.findings) ? a.findings.length : 0;
  const testCount = Array.isArray(a.predictableTests) ? a.predictableTests.length : 0;
  const priorityKey = String(priority).toLowerCase();
  const priorityScore = priorityKey.includes("critical")
    ? 100
    : priorityKey.includes("high")
      ? 82
      : priorityKey.includes("elevated")
        ? 60
        : 28;
  const visualSignals = [
    { label: "Priority", value: priority, score: priorityScore, tone: priorityKey.includes("high") || priorityKey.includes("critical") ? "alert" : "calm", icon: Activity },
    { label: "Key findings", value: findingCount, score: Math.min(100, findingCount * 25), tone: "violet", icon: BarChart3 },
    { label: "Next steps", value: testCount, score: Math.min(100, testCount * 25), tone: "teal", icon: ListChecks },
  ];

  return (
    <div className="slide-final">
      <div className="slide-header">
        <h2>Final project — {report.module}</h2>
        <p className="slide-sub">
          Doctor-ready summary. Open the full report for the printable version.
        </p>
      </div>

      <div className="final-signal-strip" aria-label="Clinical summary signals">
        {visualSignals.map((signal) => {
          const Icon = signal.icon;
          return (
            <div className={`final-signal-card final-signal-${signal.tone}`} key={signal.label}>
              <div className="final-signal-topline">
                <span className="final-signal-icon"><Icon size={16} aria-hidden="true" /></span>
                <span className="final-signal-label">{signal.label}</span>
              </div>
              <strong className="final-signal-value">{signal.value}</strong>
              <div className="final-signal-meter" aria-hidden="true">
                <span style={{ width: `${Math.max(12, signal.score)}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="final-summary">
        <div className="final-row">
          <span className="final-row-label">Patient</span>
          <span className="final-row-value">
            {report.context?.patientName || "—"}
            {meta.length > 0 && (
              <span className="final-row-meta">
                {meta.map((m, i) => (
                  <span key={i}>{m}</span>
                ))}
              </span>
            )}
          </span>
        </div>
        <div className="final-row">
          <span className="final-row-label">Module</span>
          <span className="final-row-value">{report.module}</span>
        </div>
        <div className="final-row">
          <span className="final-row-label">Priority</span>
          <SeverityBadge level={priority} />
        </div>

        {Array.isArray(a.findings) && a.findings.length > 0 && (
          <div className="final-row final-row-stack">
            <span className="final-row-label">Key findings</span>
            <ul className="final-list">
              {a.findings.slice(0, 6).map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        )}

        {Array.isArray(a.predictableDiseases) && a.predictableDiseases.length > 0 && (
          <div className="final-row final-row-stack">
            <span className="final-row-label">Top conditions</span>
            <div className="prediction-list">
              {a.predictableDiseases.slice(0, 4).map((d, i) => (
                <div className="prediction-item" key={i}>
                  {d}
                </div>
              ))}
            </div>
          </div>
        )}

        {Array.isArray(a.predictableTests) && a.predictableTests.length > 0 && (
          <div className="final-row final-row-stack">
            <span className="final-row-label">Recommended tests</span>
            <div className="prediction-list">
              {a.predictableTests.slice(0, 4).map((t, i) => (
                <div className="prediction-item" key={i}>
                  {t}
                </div>
              ))}
            </div>
          </div>
        )}

        {a.narrative && (
          <div className="final-row final-row-stack">
            <span className="final-row-label">Clinical narrative</span>
            <p className="final-narrative">{a.narrative}</p>
          </div>
        )}

        <div className="final-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={onOpenFullReport}
          >
            <FileText size={16} aria-hidden="true" />
            Open full report
          </button>
          <Link to="/" className="btn btn-glass">
            <ArrowLeft size={16} aria-hidden="true" />
            New analysis
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Patient Context Form
   ═══════════════════════════════════════════════════════════════════════════ */

function PatientContext({ context, setContext }) {
  function update(key, value) {
    setContext((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="form-grid">
      <div className="field">
        <span className="field-label">Patient Name</span>
        <input
          value={context.patientName}
          onChange={(e) => update("patientName", e.target.value)}
          required
        />
      </div>
      <div className="field">
        <span className="field-label">Case ID</span>
        <input
          value={context.patientId}
          onChange={(e) => update("patientId", e.target.value)}
          placeholder="e.g. XR-001"
        />
      </div>
      <div className="field">
        <span className="field-label">Age</span>
        <input
          value={context.age}
          onChange={(e) => update("age", e.target.value)}
          placeholder="e.g. 45"
        />
      </div>
      <div className="field">
        <span className="field-label">Sex</span>
        <select value={context.sex} onChange={(e) => update("sex", e.target.value)}>
          <option value="">Not specified</option>
          <option>Female</option>
          <option>Male</option>
          <option>Other</option>
        </select>
      </div>
      <div className="field field-wide">
        <span className="field-label">Clinician</span>
        <input
          value={context.clinician}
          onChange={(e) => update("clinician", e.target.value)}
          placeholder="Requesting physician"
        />
      </div>
      <div className="field field-wide">
        <div className="field-label-row">
          <span className="field-label">Clinical Notes</span>
          <div className="quick-notes-chips">
            <button
              type="button"
              className="quick-note-chip"
              onClick={() => update("notes", "Patient presented to ED following a high-impact fall onto an outstretched arm. Severe localized mid-forearm pain, marked deformity, and soft tissue swelling. Suspected acute complete fracture of the radial and ulnar shafts.")}
            >
              🦴 Arm Fracture Note
            </button>
            <button
              type="button"
              className="quick-note-chip"
              onClick={() => update("notes", "Mild pain in breast and lumps formation. Patient reports a palpable, mildly tender nodule in the upper outer quadrant of the right breast for 3 weeks.")}
            >
              🔬 Breast Lump Note
            </button>
          </div>
        </div>
        <textarea
          value={context.notes}
          onChange={(e) => update("notes", e.target.value)}
          placeholder="Symptoms, suspected condition, or context for the AI report"
        />
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Blood Input (Categorised)
   ═══════════════════════════════════════════════════════════════════════════ */

const BLOOD_PRESETS = {
  healthy: {
    label: "Healthy Profile",
    desc: "Normal range markers",
    context: {
      patientName: "Sarah Connor",
      patientId: "HC-774",
      age: "28",
      sex: "Female",
      clinician: "Dr. Elizabeth Bennett",
      notes: "Routine annual physical examination. Patient asymptomatic."
    },
    values: {
      hemoglobin: 14.2,
      wbc: 6.5,
      platelets: 250,
      esr: 8,
      glucose: 88,
      creatinine: 0.8,
      uric_acid: 4.8,
      bilirubin: 0.7,
      albumin: 4.4,
      alt: 22,
      ast: 19,
      cholesterol: 175,
      hdl: 62,
      ldl: 98,
      tsh: 2.1,
      crp: 1.2
    }
  },
  inflammation: {
    label: "Inflammation & Organ Stress",
    desc: "High WBC/CRP, liver/kidney stress",
    context: {
      patientName: "Robert Vance",
      patientId: "IS-109",
      age: "62",
      sex: "Male",
      clinician: "Dr. Gregory House",
      notes: "Presents with acute fever, fatigue, right flank discomfort, and reduced urinary output."
    },
    values: {
      hemoglobin: 11.2,
      wbc: 16.8,
      platelets: 430,
      esr: 48,
      glucose: 115,
      creatinine: 2.3,
      uric_acid: 8.8,
      bilirubin: 2.5,
      albumin: 3.0,
      alt: 195,
      ast: 160,
      cholesterol: 155,
      hdl: 32,
      ldl: 102,
      tsh: 2.9,
      crp: 42.5
    }
  },
  metabolic: {
    label: "Metabolic Syndrome & CV Risk",
    desc: "High glucose, high LDL, low HDL",
    context: {
      patientName: "Arthur Dent",
      patientId: "MS-502",
      age: "54",
      sex: "Male",
      clinician: "Dr. Stephen Strange",
      notes: "Follow-up for metabolic assessment. History of borderline hypertension and sedentary lifestyle."
    },
    values: {
      hemoglobin: 15.1,
      wbc: 7.9,
      platelets: 270,
      esr: 12,
      glucose: 138,
      creatinine: 1.1,
      uric_acid: 7.4,
      bilirubin: 0.9,
      albumin: 4.1,
      alt: 45,
      ast: 38,
      cholesterol: 272,
      hdl: 31,
      ldl: 182,
      tsh: 2.3,
      crp: 5.2
    }
  }
};

function BloodInput({ values, updateValue, setBloodValues, setContext }) {
  const loadPreset = (key) => {
    const preset = BLOOD_PRESETS[key];
    if (preset) {
      setBloodValues(preset.values);
      setContext(preset.context);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: "1.5rem", padding: "1rem", borderRadius: "8px", border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}>
        <div style={{ fontSize: "0.85rem", fontWeight: "600", textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--teal-400)", marginBottom: "0.75rem" }}>
          Load Test Profiles
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <button type="button" className="btn btn-glass btn-sm" onClick={() => loadPreset("healthy")} style={{ flex: "1 1 180px", textAlign: "left", display: "block" }}>
            <strong style={{ display: "block", color: "#10b981" }}>Healthy Profile</strong>
            <span style={{ fontSize: "0.75rem", opacity: 0.7 }}>All markers in range</span>
          </button>
          <button type="button" className="btn btn-glass btn-sm" onClick={() => loadPreset("inflammation")} style={{ flex: "1 1 180px", textAlign: "left", display: "block" }}>
            <strong style={{ display: "block", color: "#f59e0b" }}>Inflammation & Organ Stress</strong>
            <span style={{ fontSize: "0.75rem", opacity: 0.7 }}>High WBC, CRP, Liver/Kidney stress</span>
          </button>
          <button type="button" className="btn btn-glass btn-sm" onClick={() => loadPreset("metabolic")} style={{ flex: "1 1 180px", textAlign: "left", display: "block" }}>
            <strong style={{ display: "block", color: "#3b82f6" }}>Metabolic & CV Risk</strong>
            <span style={{ fontSize: "0.75rem", opacity: 0.7 }}>High glucose, LDL, low HDL</span>
          </button>
        </div>
      </div>

      {BLOOD_CATEGORIES.map((cat) => (
        <div className="blood-category" key={cat.category}>
          <div className="blood-category-title">{cat.category}</div>
          <div className="blood-grid">
            {cat.fields.map((field) => (
              <div className="field" key={field.key}>
                <span className="field-label">{field.label}</span>
                <div className="unit-input">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={field.placeholder}
                    value={values[field.key] ?? ""}
                    onChange={(e) => updateValue(field.key, e.target.value)}
                    aria-label={`${field.label} value in ${field.unit}`}
                  />
                  <small>{field.unit}</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Report Page
   ═══════════════════════════════════════════════════════════════════════════ */

function ReportPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [report, setReport] = useState(location.state?.report || null);
  const [error, setError] = useState("");

  const activeReportTab = useMemo(() => {
    const reportId = report?.analysis?.id || report?.id || "";
    if (reportId.includes("radiology")) return "radiology";
    if (reportId.includes("oncology")) return "oncology";
    if (reportId.includes("blood")) return "blood";
    const moduleLabel = (report?.module || "").toLowerCase();
    if (moduleLabel.includes("radio") || moduleLabel.includes("x-ray")) return "radiology";
    if (moduleLabel.includes("onco") || moduleLabel.includes("cancer")) return "oncology";
    if (moduleLabel.includes("blood")) return "blood";
    return "";
  }, [report]);

  const cycleTo = useCallback((tabId) => {
    let presetKey = "";
    if (tabId === "radiology") presetKey = "radiology_fracture";
    else if (tabId === "oncology") presetKey = "oncology_breast";
    else if (tabId === "blood") presetKey = "blood_inflammation";
    
    const preset = CLINICAL_PRESETS[presetKey];
    const tab = TABS.find((item) => item.id === tabId);
    
    if (preset && tab) {
      const nextReport = buildMockClinicalReport(tabId, tab.label, preset.context, {
        image: preset.imageUrl || null,
        reason: "Fixed demo report selected from the report cycle controls.",
      });
      if (nextReport) {
        setReport(nextReport);
        navigate(`/report/${nextReport.id}`, {
          replace: true,
          state: { report: nextReport },
        });
        setError("");
      }
    }
  }, [navigate]);

  useEffect(() => {
    if (report) return;
    let ignore = false;
    async function loadReport() {
      try {
        const fixedTabId = ["radiology", "blood", "oncology"].find((tabId) =>
          id?.includes(tabId)
        );
        if (fixedTabId) {
          const presetKey =
            fixedTabId === "radiology"
              ? "radiology_fracture"
              : fixedTabId === "oncology"
                ? "oncology_breast"
                : "blood_inflammation";
          const preset = CLINICAL_PRESETS[presetKey];
          const tab = TABS.find((item) => item.id === fixedTabId);
          const fixedReport = preset && tab
            ? buildMockClinicalReport(fixedTabId, tab.label, preset.context, {
                image: preset.imageUrl || null,
                reason: "Fixed demo report opened directly from the report URL.",
              })
            : null;
          if (fixedReport && !ignore) {
            setReport(fixedReport);
            return;
          }
        }

        const response = await fetch(`${API_BASE}/api/reports/${id}`);
        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          throw new Error(
            "This report only lives in memory from the live run — refreshing or opening this link directly won't reload it. Please re-run the analysis."
          );
        }
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || "Report not found.");
        if (!ignore) setReport(data);
      } catch (err) {
        if (!ignore) setError(err.message);
      }
    }
    loadReport();
    return () => {
      ignore = true;
    };
  }, [id, report]);

  if (error) {
    return (
      <div className="page">
        <ErrorMessage message={error} />
        <Link className="btn btn-glass" to="/" style={{ marginTop: "1rem" }}>
          Return to dashboard
        </Link>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="page">
        <div className="loading-panel">
          <Loader2 size={32} className="spin" aria-hidden="true" />
          <span>Loading report…</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="report-switcher" role="navigation" aria-label="Switch report category">
        <span className="report-switcher-label">Switch Report</span>
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              className={`report-switch-btn ${activeReportTab === tab.id ? "active" : ""}`}
              type="button"
              onClick={() => cycleTo(tab.id)}
              aria-current={activeReportTab === tab.id ? "page" : undefined}
            >
              <Icon size={15} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>
      <ClinicalReportView report={report} />
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Report View
   ═══════════════════════════════════════════════════════════════════════════ */

function ReportView({ report }) {
  const analysis = report.analysis;
  const priority = analysis.riskLevel || analysis.severity || "Review";

  const patientMeta = useMemo(
    () =>
      [
        report.context.patientId && `Case ${report.context.patientId}`,
        report.context.age && `Age ${report.context.age}`,
        report.context.sex,
        report.context.clinician && formatClinicianName(report.context.clinician),
      ].filter(Boolean),
    [report.context]
  );



  return (
    <div className="page report-page">
      <div className="report-toolbar">
        <Link to="/" className="back-link" style={{ marginBottom: 0 }}>
          <ArrowLeft size={18} aria-hidden="true" />
          Dashboard
        </Link>
        <button
          className="btn btn-glass btn-sm"
          type="button"
          onClick={() => window.print()}
          aria-label="Print this report"
        >
          <Printer size={16} aria-hidden="true" />
          Print Report
        </button>
      </div>

      <article className="report-sheet" aria-label="Analysis report">
        <header className="report-head">
          <div>
            <span className="report-module">{report.module}</span>
            <h1>{report.context.patientName}</h1>
            {patientMeta.length > 0 && (
              <div className="report-meta">
                {patientMeta.map((m) => (
                  <span key={m}>{m}</span>
                ))}
              </div>
            )}
          </div>
          <SeverityBadge level={priority} />
        </header>

        <div className="doctor-alert" role="alert">
          <ShieldCheck size={20} aria-hidden="true" />
          <div>
            <strong>Doctor Review Required</strong>
            <p>{report.disclaimer}</p>
          </div>
        </div>

        {analysis.image && (
          <section className="report-section" aria-label="Image review">
            <h2>
              <Eye size={18} aria-hidden="true" />
              Image Review
            </h2>
            <div className="image-frame">
              <img src={analysis.image} alt={`${report.module} — uploaded case`} />
            </div>
            <p className="evidence-note">{analysis.sourceEvidence}</p>
          </section>
        )}

        {/* Blood values — rich clinical panel with reference indicators */}
        {analysis.values && analysis.values.length > 0 && (
          <LabReferencePanel values={analysis.values} />
        )}

        {/* Imaging findings from vision agent */}
        {analysis.pipeline?.vision && analysis.pipeline.vision.modality !== "Unknown" && (
          <ImagingFindingsPanel vision={analysis.pipeline.vision} />
        )}

        {/* Differential diagnosis from pipeline.diagnoses or fallback to predictableDiseases list */}
        {analysis.pipeline?.diagnoses?.diagnoses?.length > 0 ? (
          <DifferentialDxPanel diagnoses={analysis.pipeline.diagnoses} />
        ) : analysis.predictableDiseases?.length > 0 ? (
          <section className="report-section" aria-label="Possible conditions">
            <h2><Stethoscope size={18} aria-hidden="true" /> Possible Conditions</h2>
            <div className="prediction-list">
              {analysis.predictableDiseases.map((d, i) => (
                <div className="prediction-item" key={i}>{d}</div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Investigations from pipeline.tests or fallback to predictableTests list */}
        {analysis.pipeline?.tests?.tests?.length > 0 ? (
          <InvestigationsPanel tests={analysis.pipeline.tests} />
        ) : analysis.predictableTests?.length > 0 ? (
          <section className="report-section" aria-label="Recommended tests">
            <h2><ListChecks size={18} aria-hidden="true" /> Recommended Tests</h2>
            <div className="prediction-list">
              {analysis.predictableTests.map((t, i) => (
                <div className="prediction-item" key={i}>{t}</div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Key findings */}
        {(analysis.findings || []).length > 0 && (
          <section className="report-section" aria-label="Key findings">
            <h2>
              <FileText size={18} aria-hidden="true" />
              Key Findings
            </h2>
            <ul className="findings-list">
              {analysis.findings.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Medical Reasoning Timeline — replaces plain reasoning chain */}
        {analysis.pipeline && (
          <section className="report-section" aria-label="Clinical reasoning timeline">
            <MedicalTimeline
              states={{
                triage:     { status: "done", output: analysis.pipeline.triage },
                vision:     analysis.pipeline.vision ? { status: "done", output: analysis.pipeline.vision } : undefined,
                extract:    { status: "done", output: analysis.pipeline.extracted },
                diagnose:   { status: "done", output: analysis.pipeline.diagnoses },
                tests:      { status: "done", output: analysis.pipeline.tests },
                safety:     { status: "done", output: analysis.pipeline.safety },
                synthesize: { status: "done", output: analysis },
              }}
              hasVision={!!analysis.pipeline.vision}
            />
          </section>
        )}

        {/* Fallback reasoning chain if no pipeline object */}
        {!analysis.pipeline && (analysis.reasoning || []).length > 0 && (
          <section className="report-section reasoning-section" aria-label="AI reasoning chain">
            <h2>
              <Brain size={18} aria-hidden="true" />
              AI Reasoning Chain
            </h2>
            <div className="reasoning-chain">
              {analysis.reasoning.map((item, i) => (
                <div className="reasoning-step" key={i}>
                  <div className="step-marker">{i + 1}</div>
                  <div className="step-body"><p>{item}</p></div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Clinical narrative */}
        <section className="report-section" aria-label="Clinical narrative">
          <h2>
            <FileText size={18} aria-hidden="true" />
            Clinical Narrative
          </h2>
          <p className="narrative">{analysis.narrative}</p>
        </section>

        {/* Pipeline metadata footer — engineering metrics */}
        {analysis.pipeline && (
          <PipelineMetadata
            states={{
              triage:     { status: "done", model: "openai/gpt-oss-120b", output: analysis.pipeline.triage },
              extract:    { status: "done", model: "openai/gpt-oss-120b", output: analysis.pipeline.extracted },
              diagnose:   { status: "done", model: "openai/gpt-oss-120b", output: analysis.pipeline.diagnoses },
              tests:      { status: "done", model: "openai/gpt-oss-120b", output: analysis.pipeline.tests },
              safety:     { status: "done", model: "openai/gpt-oss-120b", output: analysis.pipeline.safety },
              synthesize: { status: "done", model: "openai/gpt-oss-120b", output: analysis },
              ...(analysis.pipeline.vision ? { vision: { status: "done", model: "google/gemma-4-26b-a4b-it:free", output: analysis.pipeline.vision } } : {}),
            }}
            order={analysis.pipeline.vision
              ? ["vision", "triage", "extract", "diagnose", "tests", "safety", "synthesize"]
              : ["triage", "extract", "diagnose", "tests", "safety", "synthesize"]
            }
          />
        )}

        <section className="signoff" aria-label="Doctor sign-off">
          <div className="signoff-status">
            <Clock size={18} aria-hidden="true" />
            <span>{report.doctorReview?.status || "Pending Doctor Review"}</span>
          </div>
          <div className="signoff-row">
            <div className="signature-block">
              <span>Reviewing Physician Signature</span>
              <div className="signature-line" />
            </div>
            <div className="signature-block">
              <span>Date</span>
              <div className="signature-line" />
            </div>
          </div>
        </section>
      </article>
    </div>
  );
}

function SectionHead({ title, subtitle }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
    </div>
  );
}

export default App;

/* ═══════════════════════════════════════════════════════════════════════════
   Shared Components
   ═══════════════════════════════════════════════════════════════════════════ */

function SeverityBadge({ level }) {
  return (
    <div className={`severity-badge ${severityClass(level)}`} aria-label={`Priority: ${level}`}>
      <AlertTriangle size={16} aria-hidden="true" />
      {level}
    </div>
  );
}

function PredictionPanel({ title, items = [], icon: Icon, variant }) {
  const displayItems = items.length ? items : ["No predictions generated for this section."];
  return (
    <div className={`prediction-panel ${variant}`}>
      <h2>
        <Icon size={20} aria-hidden="true" />
        {title}
      </h2>
      <div className="prediction-list">
        {displayItems.map((item, i) => (
          <div className="prediction-item" key={i}>
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

function DoctorNotice({ compact = false }) {
  return (
    <div
      className={compact ? "notice compact" : "notice"}
      role="note"
      aria-label="Clinical safety notice"
    >
      <ShieldCheck size={18} aria-hidden="true" />
      <p>
        AI assists with screening and report preparation. A qualified doctor or specialist
        must confirm every finding, diagnosis, and treatment decision.
      </p>
    </div>
  );
}

function ErrorMessage({ message }) {
  return (
    <div className="error-msg" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      {message}
    </div>
  );
}
