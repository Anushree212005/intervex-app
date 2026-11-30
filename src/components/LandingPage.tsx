import React from 'react';
import {
  Sparkles,
  Mic,
  Video,
  BarChart3,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  Sun,
  Moon,
  Briefcase,
  Cpu,
} from 'lucide-react';
import { ThemeMode } from '../types';

interface LandingPageProps {
  onSignIn: () => void;
  onRegister: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onSignIn,
  onRegister,
  theme,
  onToggleTheme,
}) => {
  const features = [
    {
      icon: Briefcase,
      title: 'Role-Agnostic AI Interviews',
      description:
        'Tailored technical, behavioral, HR, and situational interviews for engineers, analysts, teachers, sales reps, managers, and custom roles.',
    },
    {
      icon: Mic,
      title: 'Live Speaking & Pace Analysis',
      description:
        'Real-time speech-to-text transcription paired with words-per-minute tracking, filler word detection, pause awareness, and clarity tips.',
    },
    {
      icon: Video,
      title: 'Private Camera Presence Mode',
      description:
        'Optional webcam preview with local browser framing & approximate eye-contact cues—video frames stay in your browser unless you opt in.',
    },
    {
      icon: BarChart3,
      title: 'Structured Evaluations & 4-Week Plan',
      description:
        'Immediate 0–100 scoring, contextual follow-up probes, exemplary model answers, and persistent progress analytics tied to your account.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-[1px]">
              <div className="w-full h-full bg-slate-950 rounded-[11px] flex items-center justify-center">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">
                  Iv
                </span>
              </div>
            </div>
            <div>
              <span className="font-bold text-lg text-white tracking-tight">Intervex</span>
              <span className="ml-2 hidden sm:inline-block text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                Interview Studio
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700/80 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-slate-800/60 transition-colors whitespace-nowrap"
            >
              Sign In
            </button>

            <button
              type="button"
              onClick={onRegister}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold shadow-md shadow-indigo-600/25 transition-all whitespace-nowrap"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      {/* Main Hero & Features */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16">
        <section className="rounded-3xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/40 via-slate-900/80 to-slate-950 p-6 sm:p-12 shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                AI Virtual Interview Preparation Platform
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
                Practice Real Interviews with{' '}
                <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-indigo-300 bg-clip-text text-transparent">
                  Live AI & Speech Coaching
                </span>
              </h1>

              <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl">
                Intervex simulates realistic interviews for students, freshers, and experienced professionals across every discipline. Speak or type your answers, analyze your speaking pace and clarity in real time, and track measurable progress across devices.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onRegister}
                  className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold shadow-lg shadow-indigo-600/30 transition-all"
                >
                  <span>Start Free Practice</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onSignIn}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-sm font-semibold border border-slate-700/70 transition-all"
                >
                  Sign In to Existing Account
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="p-6 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  <ShieldCheck className="w-4 h-4" />
                  Built for Privacy & Accuracy
                </div>
                <ul className="space-y-3 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Private account isolation with HTTP-only session authentication.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Genuine speaking pace (WPM), filler word & pause metrics—no fabricated numbers.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Mic and camera permissions requested only when you activate them.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Supports Gemini Cloud AI or private Local LLM endpoints (LM Studio / Ollama).</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Everything You Need to Prepare Confidently
            </h2>
            <p className="text-xs sm:text-sm text-slate-400">
              Combine structured AI evaluation with real-time delivery coaching in one distraction-free workspace.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {features.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="p-6 rounded-2xl bg-slate-900/60 border border-slate-800/80 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-base text-white">{feat.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{feat.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/70 py-6 px-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            Intervex — Virtual Interview Preparation System
          </span>
          <span>Account-isolated persistent history • Server-side AI orchestration</span>
        </div>
      </footer>
    </div>
  );
};
