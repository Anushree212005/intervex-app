import React from 'react';
import {
  BarChart3,
  TrendingUp,
  Trophy,
  Clock,
  Target,
  Sparkles,
  Award,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { PerformanceSummary } from '../types';

interface AnalyticsViewProps {
  summary: PerformanceSummary | null;
  onStartNew: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ summary, onStartNew }) => {
  if (!summary || summary.totalInterviews === 0) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-in fade-in duration-200">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-indigo-400" />
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Performance Analytics & Trends
          </h1>
        </div>

        <div className="p-12 rounded-3xl bg-slate-900/40 border border-dashed border-slate-800 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-indigo-500/10 text-indigo-400 mx-auto flex items-center justify-center">
            <TrendingUp className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-slate-200 text-base">No Completed Sessions Yet</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Complete your first AI mock interview session to unlock detailed performance analytics, score trends, and readiness ratings.
          </p>
          <button
            onClick={onStartNew}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all inline-flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Start First Interview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-20 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-indigo-400" />
            Performance Analytics & Growth
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Historical synthesis across your completed virtual mock interviews.
          </p>
        </div>

        <button
          onClick={onStartNew}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all self-start sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Start Mock Interview
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Average Score
          </span>
          <div className="text-3xl font-extrabold text-indigo-400">
            {summary.avgOverallScore}%
          </div>
          <p className="text-[11px] text-slate-400 pt-1">
            Across {summary.totalInterviews} completed sessions
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Highest Score
          </span>
          <div className="text-3xl font-extrabold text-emerald-400">
            {summary.highestScore}%
          </div>
          <p className="text-[11px] text-slate-400 pt-1">Personal best evaluation</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Total Answers Evaluated
          </span>
          <div className="text-3xl font-extrabold text-cyan-400">
            {summary.totalQuestionsAnswered}
          </div>
          <p className="text-[11px] text-slate-400 pt-1">Individual question critiques</p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Total Practice Time
          </span>
          <div className="text-3xl font-extrabold text-amber-400">
            {summary.totalMinutesPracticed}m
          </div>
          <p className="text-[11px] text-slate-400 pt-1">Dedicated interview simulation</p>
        </div>
      </div>

      {/* Score Progression Trend */}
      {summary.scoreTrend && summary.scoreTrend.length > 0 && (
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-indigo-400" />
                Score Progression Timeline
              </h2>
              <p className="text-xs text-slate-400">
                Track how your overall evaluation scores have progressed chronologically.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {summary.scoreTrend.map((session, i) => (
              <div
                key={session.id}
                className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-slate-800 text-slate-400 text-xs font-bold flex items-center justify-center shrink-0">
                    #{i + 1}
                  </span>
                  <div className="min-w-0">
                    <span className="font-bold text-slate-200 text-xs block truncate">{session.role}</span>
                    <div className="text-[11px] text-slate-500">
                      {session.date} • {session.type}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-44">
                  <div className="flex-1 bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${
                        session.score >= 80
                          ? 'bg-emerald-500'
                          : session.score >= 60
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                      style={{ width: `${session.score}%` }}
                    />
                  </div>
                  <span
                    className={`text-xs font-black tabular-nums ${
                      session.score >= 80
                        ? 'text-emerald-400'
                        : session.score >= 60
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {session.score}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Role Distribution */}
      {summary.roleDistribution && summary.roleDistribution.length > 0 && (
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Roles Practiced Distribution
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {summary.roleDistribution.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between"
              >
                <span className="text-xs font-medium text-slate-300">{item.role}</span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold">
                  {item.count} {item.count === 1 ? 'interview' : 'interviews'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
