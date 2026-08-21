import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Sparkles,
  Upload,
  Shirt,
  Loader2,
  CheckCircle2,
  Circle,
  Lock,
  CreditCard,
  Wallet,
  Timer,
  ChevronRight,
  RotateCcw,
  Palette,
  TrendingUp,
  Ruler,
  ShieldCheck,
  Star,
  ArrowRight,
  X,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Static demo data
// ---------------------------------------------------------------------------

const RECENT_ANALYSES = [
  {
    id: 1,
    label: "Streetwear Classic",
    score: "9.2",
    img: "https://picsum.photos/seed/fit-street/400/520",
  },
  {
    id: 2,
    label: "Old Money Minimal",
    score: "8.9",
    img: "https://picsum.photos/seed/fit-minimal/400/520",
  },
  {
    id: 3,
    label: "Night Out Edge",
    score: "9.4",
    img: "https://picsum.photos/seed/fit-night/400/520",
  },
];

const SCAN_STEPS = [
  "Analyzing color harmony...",
  "Detecting fit & silhouette...",
  "Cross-referencing 40k+ street style archives...",
  "Consulting style database...",
  "Scoring trend relevance...",
];

const DEMO_PHOTO = "https://picsum.photos/seed/user-outfit-42/500/650";

// ---------------------------------------------------------------------------
// Free-tier usage gate: 5 free analyses, then the paywall blocks further use
// until "unlocked". Persisted in localStorage so it survives page reloads.
// ---------------------------------------------------------------------------

const FREE_LIMIT = 5;
const USAGE_KEY = "stylecheck_ai_usage_count";
const UNLOCK_KEY = "stylecheck_ai_unlocked";

function getStoredUsage() {
  if (typeof window === "undefined") return 0;
  const n = parseInt(window.localStorage.getItem(USAGE_KEY), 10);
  return Number.isFinite(n) ? n : 0;
}

function getStoredUnlocked() {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(UNLOCK_KEY) === "true";
}

// ---------------------------------------------------------------------------
// Small presentational pieces
// ---------------------------------------------------------------------------

function Logo() {
  return (
    <div className="flex items-center gap-2">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-500/30">
        <Sparkles className="h-4.5 w-4.5 text-slate-950" strokeWidth={2.5} />
      </div>
      <span className="text-[15px] font-semibold tracking-tight text-slate-50">
        StyleCheck <span className="text-emerald-400">AI</span>
      </span>
    </div>
  );
}

function ScoreRing({ value, size = 132 }) {
  const radius = (size - 14) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = value / 10;
  const [dash, setDash] = useState(circumference);

  useEffect(() => {
    const t = setTimeout(() => {
      setDash(circumference - circumference * pct);
    }, 150);
    return () => clearTimeout(t);
  }, [circumference, pct]);

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#1e293b"
          strokeWidth="10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#scoreGradient)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dash}
          style={{ transition: "stroke-dashoffset 1.4s cubic-bezier(.16,1,.3,1)" }}
        />
        <defs>
          <linearGradient id="scoreGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold tracking-tight text-white">{value}</span>
        <span className="text-[11px] font-medium text-slate-500">out of 10</span>
      </div>
    </div>
  );
}

function MetricBar({ icon: Icon, label, value, colorClass, glowClass, delay = 0 }) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setWidth(value), 200 + delay);
    return () => clearTimeout(t);
  }, [value, delay]);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-slate-400" strokeWidth={2} />
          <span className="text-sm font-medium text-slate-300">{label}</span>
        </div>
        <span className="text-sm font-semibold text-slate-100">{value}%</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${colorClass} ${glowClass} transition-[width] duration-[1400ms] ease-out`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

// Converts a data: URL (from an uploaded file) or a remote URL (the demo
// photo) into the { imageBase64, mediaType } shape the backend expects.
async function toImagePayload(src) {
  let dataUrl = src;
  if (!src.startsWith("data:")) {
    const res = await fetch(src);
    const blob = await res.blob();
    dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  const [header, base64] = dataUrl.split(",");
  const mediaType = header.match(/data:(.*);base64/)?.[1] || "image/jpeg";
  return { imageBase64: base64, mediaType };
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function StyleCheckAI() {
  const [step, setStep] = useState("hero"); // hero | processing | paywall | results | error
  const [photo, setPhoto] = useState(null);
  const [logIndex, setLogIndex] = useState(0);
  const [scanPct, setScanPct] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(299); // 4:59
  const [checklist, setChecklist] = useState([]);
  const [paying, setPaying] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [analysis, setAnalysis] = useState(null); // real result from the backend
  const [analysisError, setAnalysisError] = useState(null);
  const [usedCount, setUsedCount] = useState(getStoredUsage);
  const [unlocked, setUnlocked] = useState(getStoredUnlocked);
  const fileInputRef = useRef(null);

  // ---- upload handling -----------------------------------------------
  const beginAnalysis = useCallback(
    (imgSrc) => {
      setPhoto(imgSrc);
      // Gate: once the free limit is hit (and not unlocked), route to the
      // paywall instead of starting a scan.
      if (!unlocked && usedCount >= FREE_LIMIT) {
        setStep("paywall");
        return;
      }
      setLogIndex(0);
      setScanPct(0);
      setStep("processing");
    },
    [unlocked, usedCount]
  );

  const handleFile = useCallback(
    (file) => {
      if (!file || !file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = (e) => beginAnalysis(e.target.result);
      reader.readAsDataURL(file);
    },
    [beginAnalysis]
  );

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragActive(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
      else beginAnalysis(DEMO_PHOTO);
    },
    [handleFile, beginAnalysis]
  );

  // ---- processing sequence: real backend call + cosmetic scan animation ----
  useEffect(() => {
    if (step !== "processing") return;
    let cancelled = false;

    setScanPct(0);
    setLogIndex(0);
    setAnalysisError(null);

    // Scan bar climbs toward 96% while we wait, then snaps to 100% on success
    // so it never looks "done" before the real result has actually arrived.
    const scanInterval = setInterval(() => {
      setScanPct((p) => (p >= 96 ? 96 : p + 2));
    }, 60);

    const logTimers = SCAN_STEPS.map((_, i) =>
      setTimeout(() => setLogIndex(i + 1), 550 * (i + 1))
    );

    // Keep the log animation visible for at least this long so fast API
    // responses don't make the scanning UI feel like it was skipped.
    const minDisplayTime = new Promise((resolve) =>
      setTimeout(resolve, 550 * SCAN_STEPS.length + 400)
    );

    const runAnalysis = async () => {
      try {
        const { imageBase64, mediaType } = await toImagePayload(photo);

        const analyzeRequest = fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64, mediaType }),
        }).then(async (r) => {
          if (!r.ok) {
            const body = await r.json().catch(() => ({}));
            throw new Error(body.error || "Analysis failed. Please try again.");
          }
          return r.json();
        });

        const [result] = await Promise.all([analyzeRequest, minDisplayTime]);
        if (cancelled) return;

        setAnalysis(result);
        setChecklist(
          (result.checklist || []).map((text, i) => ({
            id: `task-${i}`,
            text,
            done: false,
          }))
        );
        if (!unlocked) {
          setUsedCount((prev) => {
            const next = prev + 1;
            window.localStorage.setItem(USAGE_KEY, String(next));
            return next;
          });
        }
        setScanPct(100);
        setLogIndex(SCAN_STEPS.length);
        setTimeout(() => {
          if (!cancelled) setStep("results");
        }, 350);
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setAnalysisError(
          err.message || "Something went wrong analyzing your outfit."
        );
        setStep("error");
      }
    };

    runAnalysis();

    return () => {
      cancelled = true;
      clearInterval(scanInterval);
      logTimers.forEach(clearTimeout);
    };
  }, [step, photo]);

  // ---- countdown timer ---------------------------------------------------
  useEffect(() => {
    if (step !== "paywall") return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [step]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  const unlockAndContinue = () => {
    setPaying(true);
    setTimeout(() => {
      setPaying(false);
      setUnlocked(true);
      window.localStorage.setItem(UNLOCK_KEY, "true");
      setLogIndex(0);
      setScanPct(0);
      setStep("processing"); // resumes the real analysis for the pending photo
    }, 1200);
  };

  const skipToUnlock = () => {
    setUnlocked(true);
    window.localStorage.setItem(UNLOCK_KEY, "true");
    setLogIndex(0);
    setScanPct(0);
    setStep("processing");
  };

  const resetAll = () => {
    setStep("hero");
    setPhoto(null);
    setChecklist([]);
    setAnalysis(null);
    setAnalysisError(null);
  };

  const toggleTask = (id) => {
    setChecklist((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  };

  const doneCount = checklist.filter((t) => t.done).length;

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 antialiased">
      <style>{`
        @keyframes scanline {
          0% { top: 0%; opacity: 0; }
          8% { opacity: 1; }
          92% { opacity: 1; }
          100% { top: 100%; opacity: 0; }
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes softPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(16,185,129,0.45), 0 8px 30px -6px rgba(16,185,129,0.5); }
          50% { box-shadow: 0 0 0 10px rgba(16,185,129,0), 0 8px 40px -4px rgba(16,185,129,0.7); }
        }
        .animate-fadeUp { animation: fadeUp 0.5s cubic-bezier(.16,1,.3,1) both; }
        .animate-scanline { animation: scanline 1.8s ease-in-out infinite; }
        .animate-softPulse { animation: softPulse 2.2s ease-in-out infinite; }
      `}</style>

      {/* ---------------------------------------------------------- HERO */}
      {step === "hero" && (
        <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-8">
          <header className="flex items-center justify-between">
            <Logo />
            <div className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-400 sm:flex">
              <Star className="h-3.5 w-3.5 fill-emerald-400 text-emerald-400" />
              4.9 from 12,400+ ratings
            </div>
          </header>

          <main className="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <div className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400 animate-fadeUp">
              <Sparkles className="h-3.5 w-3.5" />
              Trained on 2M+ tagged outfits
            </div>

            <h1
              className="max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-5xl md:text-6xl animate-fadeUp"
              style={{ animationDelay: "80ms" }}
            >
              Get an{" "}
              <span className="bg-gradient-to-r from-emerald-300 to-emerald-500 bg-clip-text text-transparent">
                unbiased rating
              </span>{" "}
              of your outfit in 10 seconds
            </h1>

            <p
              className="mt-5 max-w-lg text-base text-slate-400 sm:text-lg animate-fadeUp"
              style={{ animationDelay: "150ms" }}
            >
              No friends sugar-coating it. Upload a photo and our style AI
              breaks down your fit, color palette, and trend relevance —
              instantly.
            </p>

            {/* Upload dropzone */}
            <div
              className="mt-10 w-full max-w-xl animate-fadeUp"
              style={{ animationDelay: "220ms" }}
            >
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={onDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-12 transition-all duration-200 ${
                  dragActive
                    ? "border-emerald-400 bg-emerald-500/10"
                    : "border-slate-700 bg-slate-900/40 hover:border-emerald-500/50 hover:bg-slate-900/70"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 transition-transform duration-200 group-hover:scale-105">
                  <Upload className="h-6 w-6" strokeWidth={2} />
                </div>
                <p className="text-sm font-semibold text-slate-200">
                  Upload Outfit Photo
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Drag & drop, or click to browse — JPG, PNG up to 10MB
                </p>
              </div>

              <button
                onClick={() => beginAnalysis(DEMO_PHOTO)}
                className="mx-auto mt-4 flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-emerald-400"
              >
                Don't have a photo? Try a demo shot
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              {unlocked ? (
                <p className="mt-3 flex items-center justify-center gap-1 text-[11px] font-medium text-emerald-400">
                  <ShieldCheck className="h-3 w-3" />
                  Unlimited analyses unlocked
                </p>
              ) : (
                <p className="mt-3 text-center text-[11px] text-slate-600">
                  {Math.max(FREE_LIMIT - usedCount, 0)} free{" "}
                  {Math.max(FREE_LIMIT - usedCount, 0) === 1
                    ? "analysis"
                    : "analyses"}{" "}
                  left
                </p>
              )}
            </div>
          </main>

          {/* Recent analyses */}
          <section
            className="pb-6 animate-fadeUp"
            style={{ animationDelay: "300ms" }}
          >
            <p className="mb-4 text-center text-xs font-medium uppercase tracking-wider text-slate-600">
              Recent analyses from the community
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {RECENT_ANALYSES.map((item) => (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
                >
                  <img
                    src={item.img}
                    alt={item.label}
                    className="h-56 w-full object-cover opacity-90 transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/10 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between p-4">
                    <span className="text-sm font-medium text-slate-100">
                      {item.label}
                    </span>
                    <span className="rounded-full bg-emerald-500/90 px-2.5 py-1 text-xs font-bold text-slate-950">
                      {item.score}/10
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ------------------------------------------------------ PROCESSING */}
      {step === "processing" && (
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 py-10">
          <div className="mb-8 animate-fadeUp">
            <Logo />
          </div>

          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl animate-fadeUp">
            <div className="relative aspect-[4/5] w-full overflow-hidden">
              <img
                src={photo}
                alt="Your outfit"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-slate-950/20" />
              {/* scanning laser line */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="animate-scanline absolute left-0 right-0 h-0.5 bg-emerald-400 shadow-[0_0_20px_4px_rgba(52,211,153,0.8)]" />
              </div>
              {/* corner brackets */}
              <div className="absolute inset-4 rounded-xl border border-emerald-400/30" />
              <div className="absolute bottom-3 left-3 right-3 h-1.5 overflow-hidden rounded-full bg-slate-950/60 backdrop-blur">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-[width] duration-150 ease-linear"
                  style={{ width: `${scanPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-8 w-full max-w-sm space-y-2.5">
            {SCAN_STEPS.map((text, i) => {
              const state =
                i < logIndex ? "done" : i === logIndex ? "active" : "pending";
              return (
                <div
                  key={text}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-opacity duration-300 ${
                    state === "pending" ? "opacity-30" : "opacity-100"
                  }`}
                >
                  {state === "done" && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  {state === "active" && (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-emerald-400" />
                  )}
                  {state === "pending" && (
                    <Circle className="h-4 w-4 shrink-0 text-slate-700" />
                  )}
                  <span
                    className={
                      state === "done"
                        ? "text-slate-500 line-through decoration-slate-700"
                        : state === "active"
                        ? "font-medium text-slate-100"
                        : "text-slate-600"
                    }
                  >
                    {text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- PAYWALL */}
      {step === "paywall" && (
        <div className="relative min-h-screen w-full overflow-hidden">
          {/* blurred backdrop preview to tease the result */}
          <div className="absolute inset-0">
            <img
              src={photo}
              alt=""
              className="h-full w-full scale-110 object-cover opacity-20 blur-2xl"
            />
            <div className="absolute inset-0 bg-slate-950/80" />
          </div>

          <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col items-center px-6 py-10">
            <div className="mb-6 animate-fadeUp">
              <Logo />
            </div>

            <div className="w-full animate-fadeUp rounded-3xl border border-indigo-500/20 bg-slate-900/90 p-6 shadow-2xl shadow-indigo-950/50 backdrop-blur">
              <div className="mb-5 flex flex-col items-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
                  <Lock className="h-5 w-5 text-white" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-white">
                  You've used your {FREE_LIMIT} free analyses!
                </h2>
                <p className="mt-1.5 text-sm text-slate-400">
                  Unlock unlimited outfit analyses to keep checking your
                  fits — no more waiting.
                </p>
              </div>

              {/* usage stat instead of a fake score tease */}
              <div className="relative mb-5 flex items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/60 py-5">
                <Lock className="h-4 w-4 text-slate-500" />
                <span className="text-sm font-semibold text-slate-300">
                  {usedCount}/{FREE_LIMIT} free analyses used
                </span>
              </div>

              <ul className="mb-5 space-y-2.5">
                {[
                  "Unlimited outfit analyses, any time",
                  "Full color & fit breakdown every scan",
                  "Personalized grooming tips",
                  "A fresh Glow-Up action checklist each time",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span className="text-slate-300">{line}</span>
                  </li>
                ))}
              </ul>

              {/* urgency timer */}
              <div className="mb-5 flex items-center justify-center gap-2 rounded-lg bg-violet-500/10 py-2 text-sm font-medium text-violet-300">
                <Timer className="h-4 w-4" />
                Discount price locked for{" "}
                <span className="font-mono font-bold tabular-nums">
                  {mm}:{ss}
                </span>
              </div>

              {/* payment UI */}
              <div className="mb-4 space-y-2.5">
                <button className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-950 py-3 text-sm font-semibold text-slate-100 transition-colors hover:border-slate-600">
                  <Wallet className="h-4 w-4" />
                  Pay with Google Pay
                </button>

                <div className="flex items-center gap-3 py-1">
                  <div className="h-px flex-1 bg-slate-800" />
                  <span className="text-[11px] uppercase tracking-wider text-slate-600">
                    or card
                  </span>
                  <div className="h-px flex-1 bg-slate-800" />
                </div>

                <div className="relative">
                  <CreditCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Card number"
                    defaultValue="4242 4242 4242 4242"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-3 pl-10 pr-3 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="MM / YY"
                    defaultValue="12/29"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-3 px-3 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-500"
                  />
                  <input
                    type="text"
                    placeholder="CVC"
                    defaultValue="123"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-3 px-3 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <button
                onClick={unlockAndContinue}
                disabled={paying}
                className="animate-softPulse flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-4 text-base font-bold text-white transition-transform active:scale-[0.98] disabled:opacity-80"
              >
                {paying ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Processing payment...
                  </>
                ) : (
                  <>Unlock Unlimited Analyses for $2.99</>
                )}
              </button>

              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5" />
                Secure checkout · Cancel anytime
              </p>

              <button
                onClick={skipToUnlock}
                className="mx-auto mt-4 block text-[11px] font-medium text-slate-600 underline decoration-dotted underline-offset-4 transition-colors hover:text-slate-400"
              >
                Skip payment — continue anyway (demo mode)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------- ERROR */}
      {step === "error" && (
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/10 text-red-400">
            <X className="h-6 w-6" strokeWidth={2.5} />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            We couldn't analyze that photo
          </h2>
          <p className="mt-2 max-w-xs text-sm text-slate-400">
            {analysisError || "Something went wrong. Please try again."}
          </p>
          <div className="mt-7 flex items-center gap-3">
            <button
              onClick={() => setStep("processing")}
              className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              Try again
            </button>
            <button
              onClick={resetAll}
              className="rounded-xl border border-slate-800 px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:border-slate-700"
            >
              Start over
            </button>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------- RESULTS */}
      {step === "results" && (
        <div className="mx-auto min-h-screen w-full max-w-2xl px-6 py-10">
          <header className="mb-6 flex items-center justify-between">
            <Logo />
            <button
              onClick={resetAll}
              className="flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Analyze another outfit
            </button>
          </header>

          <div className="animate-fadeUp overflow-hidden rounded-3xl border border-emerald-500/15 bg-gradient-to-b from-slate-900 to-slate-900/60">
            {/* score header */}
            <div className="flex flex-col items-center gap-5 border-b border-slate-800 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-5">
                <img
                  src={photo}
                  alt="Analyzed outfit"
                  className="h-20 w-16 rounded-xl object-cover ring-2 ring-slate-800"
                />
                <div>
                  <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
                    <ShieldCheck className="h-3 w-3" />
                    Unlocked
                  </div>
                  <h2 className="text-xl font-bold tracking-tight text-white">
                    Aesthetic Score
                  </h2>
                  <p className="text-sm text-slate-500">
                    "{analysis?.styleLabel || "Style"}"
                  </p>
                </div>
              </div>
              <ScoreRing value={analysis?.overallScore ?? 0} />
            </div>

            {/* metric bars */}
            <div className="space-y-5 px-6 py-7">
              <MetricBar
                icon={Palette}
                label="Color Palette Harmony"
                value={analysis?.colorHarmony ?? 0}
                colorClass="bg-emerald-400"
                glowClass="shadow-[0_0_12px_rgba(52,211,153,0.6)]"
                delay={0}
              />
              <MetricBar
                icon={Ruler}
                label="Fit & Tailoring"
                value={analysis?.fitTailoring ?? 0}
                colorClass="bg-indigo-400"
                glowClass="shadow-[0_0_12px_rgba(129,140,248,0.6)]"
                delay={120}
              />
              <MetricBar
                icon={TrendingUp}
                label="Trend Relevance"
                value={analysis?.trendRelevance ?? 0}
                colorClass="bg-violet-400"
                glowClass="shadow-[0_0_12px_rgba(167,139,250,0.6)]"
                delay={240}
              />
            </div>

            {/* action plan checklist */}
            <div className="border-t border-slate-800 px-6 py-7">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-300">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  Glow-Up Action Plan
                </h3>
                <span className="text-xs font-medium text-slate-500">
                  {doneCount}/{checklist.length} done
                </span>
              </div>

              <div className="space-y-2">
                {checklist.map((task) => (
                  <button
                    key={task.id}
                    onClick={() => toggleTask(task.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all duration-200 ${
                      task.done
                        ? "border-emerald-500/20 bg-emerald-500/5"
                        : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                    }`}
                  >
                    {task.done ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-slate-600" />
                    )}
                    <span
                      className={`text-sm ${
                        task.done
                          ? "text-slate-500 line-through decoration-slate-700"
                          : "text-slate-200"
                      }`}
                    >
                      {task.text}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* footer CTA */}
            <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/40 px-6 py-5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Shirt className="h-4 w-4" />
                Grooming tips included in full report
              </div>
              <button className="flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300">
                View full report
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}