import { useState, useEffect, useRef, useCallback } from "react";

// ── Palette & design tokens ─────────────────────────────────────────────────
const C = {
  ink: "#0a0c10",
  navy: "#0d1520",
  gold: "#c9a84c",
  goldFaint: "rgba(201,168,76,0.12)",
  goldGlow: "rgba(201,168,76,0.35)",
  parchment: "#f0e8d5",
  parchmentFaint: "rgba(240,232,213,0.07)",
  mist: "rgba(240,232,213,0.45)",
  mistFaint: "rgba(240,232,213,0.2)",
};

// ── Breathing patterns ───────────────────────────────────────────────────────
const PATTERNS = {
  ancrage: { inhale: 5, hold1: 0, exhale: 5, hold2: 0, label: "Cohérence cardiaque", cycles: 6 },
  ouverture: { inhale: 4, hold1: 7, exhale: 8, hold2: 0, label: "4-7-8 (apaisement)", cycles: 4 },
  liberation: { inhale: 4, hold1: 0, exhale: 4, hold2: 4, label: "Boîte (box breathing)", cycles: 5 },
};

// ── Frequency presets ────────────────────────────────────────────────────────
const FREQUENCIES = {
  ancrage: { base: 396, label: "396 Hz — Libération de la peur", binaural: 4, desc: "Onde delta — ancrage profond" },
  ouverture: { base: 528, label: "528 Hz — Transformation", binaural: 7.83, desc: "Onde thêta — résonance Schumann" },
  liberation: { base: 639, label: "639 Hz — Connexion", binaural: 10, desc: "Onde alpha — lâcher-prise" },
};

// ── Emotional states ─────────────────────────────────────────────────────────
const STATES = [
  {
    id: "ancrage",
    emoji: "🌿",
    label: "M'ancrer",
    sub: "Retrouver le sol sous les pieds",
    color: "#4a7c59",
    glow: "rgba(74,124,89,0.3)",
  },
  {
    id: "ouverture",
    emoji: "✦",
    label: "M'ouvrir",
    sub: "Apaiser et laisser entrer",
    color: "#6b8cae",
    glow: "rgba(107,140,174,0.3)",
  },
  {
    id: "liberation",
    emoji: "◯",
    label: "Lâcher prise",
    sub: "Libérer ce qui alourdit",
    color: "#9e7ab5",
    glow: "rgba(158,122,181,0.3)",
  },
];

// ── Web Audio engine ─────────────────────────────────────────────────────────
function createAudioEngine() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const masterGain = ctx.createGain();
  const reverb = ctx.createConvolver();
  masterGain.connect(ctx.destination);
  masterGain.gain.setValueAtTime(0, ctx.currentTime);

  // Simple reverb impulse
  const len = ctx.sampleRate * 3;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  reverb.buffer = ir;
  reverb.connect(masterGain);

  const nodes = [];

  function startTones(freqData) {
    stopAll();
    const { base, binaural } = freqData;

    // Carrier L
    const oscL = ctx.createOscillator();
    const gainL = ctx.createGain();
    oscL.frequency.value = base;
    oscL.type = "sine";
    gainL.gain.value = 0.18;
    const splitL = ctx.createChannelMerger(2);
    oscL.connect(gainL);
    gainL.connect(splitL, 0, 0);
    splitL.connect(reverb);
    oscL.start();
    nodes.push(oscL, gainL, splitL);

    // Carrier R (binaural offset)
    const oscR = ctx.createOscillator();
    const gainR = ctx.createGain();
    oscR.frequency.value = base + binaural;
    oscR.type = "sine";
    gainR.gain.value = 0.18;
    const splitR = ctx.createChannelMerger(2);
    oscR.connect(gainR);
    gainR.connect(splitR, 0, 1);
    splitR.connect(reverb);
    oscR.start();
    nodes.push(oscR, gainR, splitR);

    // Sub drone
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.frequency.value = base / 2;
    sub.type = "triangle";
    subGain.gain.value = 0.06;
    sub.connect(subGain);
    subGain.connect(reverb);
    sub.start();
    nodes.push(sub, subGain);

    masterGain.gain.linearRampToValueAtTime(1, ctx.currentTime + 3);
  }

  function stopAll() {
    masterGain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);
    setTimeout(() => nodes.forEach(n => { try { n.stop?.(); n.disconnect?.(); } catch {} }), 1600);
    nodes.length = 0;
  }

  function resume() { if (ctx.state === "suspended") ctx.resume(); }

  return { startTones, stopAll, resume };
}

// ── Breathing phases ─────────────────────────────────────────────────────────
function getPhase(elapsed, pat) {
  const total = pat.inhale + pat.hold1 + pat.exhale + pat.hold2;
  const t = elapsed % total;
  if (t < pat.inhale) return { phase: "Inspirez", progress: t / pat.inhale, scale: 0.55 + 0.45 * (t / pat.inhale) };
  if (t < pat.inhale + pat.hold1) return { phase: "Retenez", progress: 1, scale: 1 };
  if (t < pat.inhale + pat.hold1 + pat.exhale) {
    const p = (t - pat.inhale - pat.hold1) / pat.exhale;
    return { phase: "Expirez", progress: p, scale: 1 - 0.45 * p };
  }
  return { phase: "Pause", progress: 1, scale: 0.55 };
}

// ── Inline styles ─────────────────────────────────────────────────────────────
const styles = {
  root: {
    minHeight: "100vh",
    background: `radial-gradient(ellipse at 50% 30%, #111827 0%, ${C.ink} 70%)`,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    fontFamily: "'Cormorant Garamond', Georgia, serif",
    color: C.parchment,
    padding: "24px 16px",
    position: "relative",
    overflow: "hidden",
  },
  noise: {
    position: "fixed",
    inset: 0,
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E")`,
    pointerEvents: "none",
    opacity: 0.6,
  },
  title: {
    fontFamily: "'Cinzel', serif",
    fontSize: "clamp(13px, 2.5vw, 16px)",
    letterSpacing: "0.35em",
    color: C.gold,
    textTransform: "uppercase",
    marginBottom: "6px",
    opacity: 0.85,
  },
  subtitle: {
    fontSize: "clamp(22px, 5vw, 34px)",
    fontWeight: 300,
    color: C.parchment,
    marginBottom: "48px",
    letterSpacing: "0.05em",
    textAlign: "center",
  },
};

// ── SCREEN: Entry ─────────────────────────────────────────────────────────────
function EntryScreen({ onSelect }) {
  return (
    <div style={{ textAlign: "center", maxWidth: 480, width: "100%" }}>
      <div style={styles.title}>Vivre-Soi · Souffle Vivant</div>
      <div style={styles.subtitle}>Où en êtes-vous<br />en ce moment ?</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {STATES.map((s) => (
          <StateCard key={s.id} state={s} onSelect={onSelect} />
        ))}
      </div>
      <div style={{ marginTop: 32, fontSize: 12, color: C.mistFaint, letterSpacing: "0.15em" }}>
        Utilisez un casque pour les sons binauraux
      </div>
    </div>
  );
}

function StateCard({ state, onSelect }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={() => onSelect(state.id)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: hover ? `rgba(${hexToRgb(state.color)},0.15)` : C.parchmentFaint,
        border: `1px solid ${hover ? state.color : "rgba(240,232,213,0.12)"}`,
        borderRadius: 12,
        padding: "20px 24px",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 18,
        transition: "all 0.3s ease",
        boxShadow: hover ? `0 0 24px ${state.glow}` : "none",
      }}
    >
      <span style={{ fontSize: 28, filter: hover ? `drop-shadow(0 0 8px ${state.color})` : "none", transition: "filter 0.3s" }}>
        {state.emoji}
      </span>
      <div style={{ textAlign: "left" }}>
        <div style={{ fontSize: 20, fontWeight: 600, color: hover ? state.color : C.parchment, transition: "color 0.3s", letterSpacing: "0.03em" }}>
          {state.label}
        </div>
        <div style={{ fontSize: 14, color: C.mist, marginTop: 2, fontStyle: "italic" }}>{state.sub}</div>
      </div>
    </button>
  );
}

// ── SCREEN: Mode select ───────────────────────────────────────────────────────
function ModeScreen({ stateId, onMode }) {
  const s = STATES.find(x => x.id === stateId);
  return (
    <div style={{ textAlign: "center", maxWidth: 400, width: "100%" }}>
      <div style={styles.title}>{s.emoji} {s.label}</div>
      <div style={{ ...styles.subtitle, fontSize: "clamp(18px,4vw,26px)", marginBottom: 36 }}>
        Comment souhaitez-vous<br />commencer ?
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {[
          { id: "both", label: "Respiration + Son", sub: "L'expérience complète" },
          { id: "breath", label: "Respiration seule", sub: "Visuel et rythme" },
          { id: "sound", label: "Son seul", sub: "Fréquences et ambiance" },
        ].map(m => (
          <button key={m.id} onClick={() => onMode(m.id)} style={{
            background: C.parchmentFaint,
            border: `1px solid rgba(240,232,213,0.12)`,
            borderRadius: 10,
            padding: "16px 20px",
            cursor: "pointer",
            color: C.parchment,
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 18,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 4,
            transition: "all 0.25s",
          }}
          onMouseEnter={e => { e.currentTarget.style.background = `rgba(${hexToRgb(s.color)},0.12)`; e.currentTarget.style.borderColor = s.color; }}
          onMouseLeave={e => { e.currentTarget.style.background = C.parchmentFaint; e.currentTarget.style.borderColor = "rgba(240,232,213,0.12)"; }}
          >
            <span style={{ fontWeight: 600 }}>{m.label}</span>
            <span style={{ fontSize: 13, color: C.mist, fontStyle: "italic" }}>{m.sub}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ── SCREEN: Session ──────────────────────────────────────────────────────────
function SessionScreen({ stateId, mode, onEnd }) {
  const s = STATES.find(x => x.id === stateId);
  const pat = PATTERNS[stateId];
  const freq = FREQUENCIES[stateId];
  const totalCycles = pat.cycles;

  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [done, setDone] = useState(false);
  const [audioActive, setAudioActive] = useState(false);

  const engineRef = useRef(null);
  const timerRef = useRef(null);
  const startTimeRef = useRef(null);
  const elapsedRef = useRef(0);

  const totalDuration = (pat.inhale + pat.hold1 + pat.exhale + pat.hold2) * totalCycles;

  const initAudio = useCallback(() => {
    if (!engineRef.current && (mode === "both" || mode === "sound")) {
      engineRef.current = createAudioEngine();
    }
  }, [mode]);

  const startSession = useCallback(() => {
    initAudio();
    if (engineRef.current) {
      engineRef.current.resume();
      engineRef.current.startTones(freq);
      setAudioActive(true);
    }
    setStarted(true);
    setRunning(true);
    startTimeRef.current = Date.now() - elapsedRef.current * 1000;
  }, [freq, initAudio]);

  useEffect(() => {
    if (!running) return;
    timerRef.current = setInterval(() => {
      const now = (Date.now() - startTimeRef.current) / 1000;
      elapsedRef.current = now;
      setElapsed(now);
      const cycleLen = pat.inhale + pat.hold1 + pat.exhale + pat.hold2;
      setCycle(Math.min(Math.floor(now / cycleLen), totalCycles - 1));
      if (now >= totalDuration) {
        clearInterval(timerRef.current);
        setRunning(false);
        setDone(true);
        engineRef.current?.stopAll();
      }
    }, 50);
    return () => clearInterval(timerRef.current);
  }, [running, pat, totalCycles, totalDuration]);

  const togglePause = () => {
    if (running) {
      clearInterval(timerRef.current);
      setRunning(false);
    } else {
      startTimeRef.current = Date.now() - elapsedRef.current * 1000;
      setRunning(true);
    }
  };

  useEffect(() => () => {
    clearInterval(timerRef.current);
    engineRef.current?.stopAll();
  }, []);

  const { phase, scale } = started ? getPhase(elapsed, pat) : { phase: "Prêt", scale: 0.55 };
  const progress = Math.min(elapsed / totalDuration, 1);

  const circleSize = 180;
  const innerSize = circleSize * scale;

  if (done) return <DoneScreen stateId={stateId} onEnd={onEnd} />;

  return (
    <div style={{ textAlign: "center", maxWidth: 420, width: "100%" }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <div style={styles.title}>{s.emoji} {s.label}</div>
        <div style={{ fontSize: 13, color: C.mist, letterSpacing: "0.12em", fontStyle: "italic" }}>{pat.label}</div>
      </div>

      {/* Breathing orb */}
      {(mode === "both" || mode === "breath") && (
        <div style={{ position: "relative", width: circleSize, height: circleSize, margin: "0 auto 32px", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {/* Outer ring */}
          <div style={{
            position: "absolute", inset: 0, borderRadius: "50%",
            border: `1px solid ${s.color}40`,
            animation: running ? "spin 12s linear infinite" : "none",
          }} />
          {/* Glow halo */}
          <div style={{
            position: "absolute",
            width: innerSize + 24,
            height: innerSize + 24,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${s.glow} 0%, transparent 70%)`,
            transition: "width 0.5s ease, height 0.5s ease",
            filter: "blur(8px)",
          }} />
          {/* Inner breathing circle */}
          <div style={{
            width: innerSize,
            height: innerSize,
            borderRadius: "50%",
            background: `radial-gradient(circle at 35% 35%, ${s.color}55, ${s.color}22)`,
            border: `1.5px solid ${s.color}88`,
            transition: "width 0.5s ease, height 0.5s ease",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: `0 0 30px ${s.glow}, inset 0 0 20px ${s.color}22`,
          }}>
            <span style={{ fontSize: "clamp(20px,5vw,26px)", fontWeight: 300, color: s.color, letterSpacing: "0.04em", userSelect: "none" }}>
              {phase}
            </span>
          </div>
        </div>
      )}

      {/* Sound-only phase label */}
      {mode === "sound" && started && (
        <div style={{ marginBottom: 32, fontSize: 32, color: s.color, fontWeight: 300, letterSpacing: "0.06em" }}>{phase}</div>
      )}

      {/* Frequency info */}
      {(mode === "both" || mode === "sound") && (
        <div style={{
          background: C.parchmentFaint,
          border: `1px solid ${s.color}30`,
          borderRadius: 10, padding: "12px 16px", marginBottom: 24,
          fontSize: 13, color: C.mist, lineHeight: 1.7,
        }}>
          <div style={{ color: C.gold, fontSize: 15, fontWeight: 600, marginBottom: 3 }}>{freq.label}</div>
          <div style={{ fontStyle: "italic" }}>{freq.desc}</div>
          {audioActive && <div style={{ marginTop: 4, fontSize: 11, color: `${s.color}99`, letterSpacing: "0.1em" }}>♫ Son actif · casque recommandé</div>}
        </div>
      )}

      {/* Progress bar */}
      {started && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ height: 2, background: `${s.color}22`, borderRadius: 2, overflow: "hidden", marginBottom: 8 }}>
            <div style={{ height: "100%", width: `${progress * 100}%`, background: s.color, transition: "width 0.2s", borderRadius: 2, boxShadow: `0 0 8px ${s.color}` }} />
          </div>
          <div style={{ fontSize: 12, color: C.mistFaint, letterSpacing: "0.12em" }}>
            Cycle {cycle + 1} / {totalCycles}
          </div>
        </div>
      )}

      {/* Controls */}
      <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
        {!started ? (
          <Btn label="Commencer" color={s.color} onClick={startSession} primary />
        ) : (
          <Btn label={running ? "Pause" : "Reprendre"} color={s.color} onClick={togglePause} />
        )}
        <Btn label="Quitter" color={C.mist} onClick={() => { engineRef.current?.stopAll(); onEnd(); }} />
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600&family=Cormorant+Garamond:ital,wght@0,300;0,400;0,600;1,300;1,400&display=swap');
      `}</style>
    </div>
  );
}

// ── SCREEN: Done ─────────────────────────────────────────────────────────────
function DoneScreen({ stateId, onEnd }) {
  const s = STATES.find(x => x.id === stateId);
  const messages = {
    ancrage: "Vous êtes là. Entier. Présent.",
    ouverture: "L'espace s'est ouvert. Restez-y un moment.",
    liberation: "Ce qui devait partir est parti. Respirez librement.",
  };
  return (
    <div style={{ textAlign: "center", maxWidth: 400 }}>
      <div style={{ fontSize: 48, marginBottom: 24, filter: `drop-shadow(0 0 16px ${s.color})` }}>{s.emoji}</div>
      <div style={{ ...styles.title, marginBottom: 12 }}>Session terminée</div>
      <div style={{ fontSize: "clamp(20px,5vw,28px)", fontWeight: 300, color: C.parchment, lineHeight: 1.5, marginBottom: 36, fontStyle: "italic" }}>
        {messages[stateId]}
      </div>
      <Btn label="Recommencer" color={s.color} onClick={onEnd} primary />
    </div>
  );
}

// ── Shared button ─────────────────────────────────────────────────────────────
function Btn({ label, color, onClick, primary }) {
  const [hover, setHover] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: primary ? (hover ? color : `${color}22`) : "transparent",
        border: `1px solid ${hover ? color : color + "66"}`,
        color: hover ? (primary ? C.ink : color) : primary ? color : C.mist,
        borderRadius: 8, padding: "12px 28px",
        fontFamily: "'Cormorant Garamond', serif",
        fontSize: 16, letterSpacing: "0.08em",
        cursor: "pointer", transition: "all 0.25s",
        fontWeight: primary ? 600 : 400,
      }}
    >{label}</button>
  );
}

// ── Utility ───────────────────────────────────────────────────────────────────
function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}

// ── App root ──────────────────────────────────────────────────────────────────
export default function App() {
  const [screen, setScreen] = useState("entry"); // entry | mode | session
  const [stateId, setStateId] = useState(null);
  const [mode, setMode] = useState(null);

  const handleStateSelect = (id) => { setStateId(id); setScreen("mode"); };
  const handleModeSelect = (m) => { setMode(m); setScreen("session"); };
  const handleEnd = () => { setScreen("entry"); setStateId(null); setMode(null); };

  return (
    <div style={styles.root}>
      <div style={styles.noise} />
      {/* Stars bg */}
      <svg style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", opacity: 0.4 }} xmlns="http://www.w3.org/2000/svg">
        {Array.from({ length: 60 }, (_, i) => (
          <circle key={i} cx={`${(i * 37.3) % 100}%`} cy={`${(i * 53.7) % 100}%`} r={Math.random() < 0.3 ? 1.2 : 0.6} fill={C.gold} opacity={0.3 + (i % 5) * 0.12} />
        ))}
      </svg>

      {screen === "entry" && <EntryScreen onSelect={handleStateSelect} />}
      {screen === "mode" && <ModeScreen stateId={stateId} onMode={handleModeSelect} />}
      {screen === "session" && <SessionScreen stateId={stateId} mode={mode} onEnd={handleEnd} />}
    </div>
  );
}
