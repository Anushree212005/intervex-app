import React from 'react';
import {
  Sparkles,
  Play,
  Trophy,
  Clock,
  CheckCircle2,
  TrendingUp,
  Briefcase,
  ArrowRight,
  Code2,
  Users,
  LineChart,
  Target,
  FileText,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { Session, PerformanceSummary } from '../types';

interface DashboardProps {
  userName?: string;
  onStartNew: (rolePreset?: {
    jobTitle: string;
    skills: string[];
    experienceLevel: any;
    interviewType: any;
  }) => void;
  onViewSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onViewHistory: () => void;
  onViewAnalytics: () => void;
  onOpenPrepAI: () => void;
  recentSessions: Session[];
  summary: PerformanceSummary | null;
  loading: boolean;
}

export const Dashboard: React.FC<DashboardProps> = ({
  userName,
  onStartNew,
  onViewSession,
  onDeleteSession,
  onViewHistory,
  onViewAnalytics,
  onOpenPrepAI,
  recentSessions,
  summary,
  loading,
}) => {
  const firstName = userName?.trim().split(/\s+/)[0];
  const rolePresets = [
    {
      title: 'Software Engineer',
      level: 'Mid-Level',
      type: 'Technical',
      skills: ['TypeScript', 'System Design', 'React', 'Node.js', 'SQL'],
      icon: Code2,
      color: 'from-blue-500/20 to-indigo-500/20 text-blue-400 border-blue-500/30',
      description: 'System design, algorithm problem solving, code quality & architecture.',
    },
    {
      title: 'Data Analyst',
      level: 'Fresher',
      type: 'Domain-Specific',
      skills: ['SQL', 'Python', 'Tableau', 'Statistical Analysis', 'Data Cleaning'],
      icon: LineChart,
      color: 'from-emerald-500/20 to-teal-500/20 text-emerald-400 border-emerald-500/30',
      description: 'Data transformation, metrics analysis, storytelling, and database querying.',
    },
    {
      title: 'HR Manager',
      level: 'Senior',
      type: 'Behavioral',
      skills: ['Conflict Resolution', 'Talent Acquisition', 'Labor Laws', 'Performance Management'],
      icon: Users,
      color: 'from-purple-500/20 to-pink-500/20 text-purple-400 border-purple-500/30',
      description: 'People leadership, workplace culture, employee relations, and policy.',
    },
    {
      title: 'Marketing Executive',
      level: 'Entry Level',
      type: 'Situational',
      skills: ['Campaign Strategy', 'SEO/SEM', 'Social Media', 'Analytics', 'Content Creation'],
      icon: Target,
      color: 'from-amber-500/20 to-orange-500/20 text-amber-400 border-amber-500/30',
      description: 'Audience growth, brand positioning, KPI measurement, and ROI analysis.',
    },
  ];

  return (
    <div className="space-y-10 pb-16">
      {/* Hero Section */}
      <div className="relative overflow-hidden rounded-3xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/40 via-slate-900/80 to-slate-950 p-6 sm:p-10 shadow-2xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-96 h-96 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-1/3 -mb-10 w-80 h-80 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none"></div>

        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            {firstName ? `Welcome back, ${firstName}` : 'Adaptive AI Interview Simulator'}
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Master Any Interview with{' '}
            <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-indigo-300 bg-clip-text text-transparent">
              Precision AI Feedback
            </span>
          </h1>

          <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl">
            Simulate realistic, dynamic interviews for software, HR, sales, teaching, data, or any custom role.
            Speak or type your responses, receive rigorous criteria-based evaluations, and track your readiness.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onStartNew()}
              className="flex items-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-semibold text-sm shadow-xl shadow-indigo-600/30 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <Play className="w-4 h-4 fill-white" />
              Start New Interview
            </button>

            <button
              onClick={onOpenPrepAI}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 font-medium text-sm border border-indigo-500/30 transition-all"
            >
              <MessageSquare className="w-4 h-4 text-indigo-400" />
              Company &amp; Prep AI
            </button>

            <button
              onClick={onViewHistory}
              className="flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 font-medium text-sm border border-slate-700/60 transition-all"
            >
              <Briefcase className="w-4 h-4 text-slate-400" />
              View Past Interviews
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-sm relative overflow-hidden group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Interviews Completed
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {summary ? summary.totalInterviews : 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
            <span>Sessions persisted in SQLite</span>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-sm relative overflow-hidden group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Average Score
            </span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
              <Trophy className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {summary && summary.avgOverallScore ? `${summary.avgOverallScore}%` : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summary && summary.avgOverallScore >= 80
              ? 'Strong Hire Range'
              : summary && summary.avgOverallScore >= 65
              ? 'Solid Competency'
              : 'Practice Recommended'}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-sm relative overflow-hidden group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Questions Answered
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {summary ? summary.totalQuestionsAnswered : 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Rigorous AI evaluations stored
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800/80 shadow-sm relative overflow-hidden group hover:border-slate-700 transition-all">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Practice Duration
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {summary ? `${summary.totalMinutesPracticed}m` : '0m'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Total timed mock sessions
          </div>
        </div>
      </div>

      {/* Role Launch Presets */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Quick Launch by Role</h2>
            <p className="text-xs text-slate-400">
              One-click setup with curated skills and interview formats, or define any custom role.
            </p>
          </div>
          <button
            onClick={() => onStartNew()}
            className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
          >
            Custom Role <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {rolePresets.map((preset) => {
            const Icon = preset.icon;
            return (
              <div
                key={preset.title}
                onClick={() =>
                  onStartNew({
                    jobTitle: preset.title,
                    experienceLevel: preset.level,
                    interviewType: preset.type,
                    skills: preset.skills,
                  })
                }
                className="group cursor-pointer p-5 rounded-2xl bg-slate-900/50 hover:bg-slate-900 border border-slate-800/80 hover:border-indigo-500/40 transition-all duration-200 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center ${preset.color}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {preset.level}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-100 text-base group-hover:text-indigo-300 transition-colors">
                    {preset.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                    {preset.description}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-800/60 flex items-center justify-between text-xs font-medium text-slate-400 group-hover:text-indigo-400">
                  <span>{preset.skills.length} target skills</span>
                  <ArrowRight className="w-3.5 h-3.5 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Interviews History */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Recent Interviews</h2>
            <p className="text-xs text-slate-400">
              Track past attempts, inspect full transcripts, and review performance reports.
            </p>
          </div>
          {recentSessions.length > 0 && (
            <button
              onClick={onViewHistory}
              className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
            >
              View All History <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentSessions.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-900/40 border border-dashed border-slate-800 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-indigo-500/10 text-indigo-400 mx-auto flex items-center justify-center">
              <Briefcase className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-slate-200 text-sm">No Interviews Completed Yet</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Ready to test your readiness? Start your first AI mock interview and receive immediate structured evaluation.
            </p>
            <button
              onClick={() => onStartNew()}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Configure First Session
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/40">
            <div className="divide-y divide-slate-800/60">
              {recentSessions.slice(0, 5).map((session) => (
                <div
                  key={session.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/20 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-bold text-slate-100 text-sm sm:text-base">
                        {session.jobTitle}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                        {session.experienceLevel}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                        {session.interviewType}
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${
                          session.difficulty === 'Easy'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : session.difficulty === 'Medium'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {session.difficulty}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span>{new Date(session.createdAt).toLocaleDateString()}</span>
                      <span>•</span>
                      <span>{session.numQuestions} Questions</span>
                      <span>•</span>
                      <span>{session.skills.slice(0, 3).join(', ')}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    {session.status === 'completed' && session.averageScore !== null && session.averageScore !== undefined ? (
                      <div className="flex items-center gap-2">
                        <div
                          className={`text-right ${
                            session.averageScore >= 80
                              ? 'text-emerald-400'
                              : session.averageScore >= 60
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}
                        >
                          <div className="text-base font-extrabold leading-none">
                            {session.averageScore}%
                          </div>
                          <span className="text-[10px] uppercase font-semibold tracking-wider text-slate-400">
                            Score
                          </span>
                        </div>
                        <button
                          onClick={() => onViewSession(session.id)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-medium border border-indigo-500/30 transition-all"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View Report
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => onViewSession(session.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-medium border border-amber-500/30 transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-amber-300" />
                        Resume
                      </button>
                    )}

                    <button
                      onClick={() => onDeleteSession(session.id)}
                      title="Delete Session"
                      className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
