import React, { useState } from 'react';
import {
  Search,
  Filter,
  FileText,
  Play,
  Trash2,
  Briefcase,
  Calendar,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { Session } from '../types';

interface PastInterviewsProps {
  sessions: Session[];
  onViewSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onStartNew: () => void;
}

export const PastInterviews: React.FC<PastInterviewsProps> = ({
  sessions,
  onViewSession,
  onDeleteSession,
  onStartNew,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress'>('all');

  const filteredSessions = sessions.filter((s) => {
    const matchesSearch =
      s.jobTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.skills.some((sk) => sk.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus =
      statusFilter === 'all' ? true : s.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-indigo-400" />
            Interview History & Archives
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Persisted SQLite history of all mock interview sessions and evaluations.
          </p>
        </div>

        <button
          onClick={onStartNew}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all self-start sm:self-auto"
        >
          <Sparkles className="w-3.5 h-3.5" />
          New Interview
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Search */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by job title or skill..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Status Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 self-stretch sm:self-auto">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              statusFilter === 'all'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({sessions.length})
          </button>
          <button
            onClick={() => setStatusFilter('completed')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              statusFilter === 'completed'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Completed ({sessions.filter((s) => s.status === 'completed').length})
          </button>
          <button
            onClick={() => setStatusFilter('in_progress')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              statusFilter === 'in_progress'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            In Progress ({sessions.filter((s) => s.status === 'in_progress').length})
          </button>
        </div>
      </div>

      {/* List */}
      {filteredSessions.length === 0 ? (
        <div className="p-12 rounded-3xl bg-slate-900/40 border border-dashed border-slate-800 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-slate-200 text-sm">No Sessions Found</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {searchTerm
              ? `No sessions match "${searchTerm}". Try adjusting your search query.`
              : 'You have not conducted any mock interviews yet.'}
          </p>
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="text-xs text-indigo-400 hover:underline"
            >
              Clear Search Filter
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((session) => (
            <div
              key={session.id}
              className="p-5 rounded-2xl bg-slate-900/60 hover:bg-slate-900 border border-slate-800/80 hover:border-slate-700 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-white text-base">
                    {session.jobTitle}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                    {session.experienceLevel}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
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

                <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {new Date(session.createdAt).toLocaleDateString()}
                  </span>
                  <span>•</span>
                  <span>{session.numQuestions} Target Questions</span>
                  <span>•</span>
                  <span>{session.durationMinutes} Minutes</span>
                  <span>•</span>
                  <span>Skills: {session.skills.slice(0, 4).join(', ')}</span>
                </div>
              </div>

              {/* Right side controls */}
              <div className="flex items-center gap-3 self-end sm:self-center">
                {session.status === 'completed' && session.averageScore !== null && session.averageScore !== undefined ? (
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div
                        className={`text-lg font-black ${
                          session.averageScore >= 80
                            ? 'text-emerald-400'
                            : session.averageScore >= 60
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {session.averageScore}%
                      </div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                        Score
                      </span>
                    </div>

                    <button
                      onClick={() => onViewSession(session.id)}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-semibold border border-indigo-500/30 transition-all"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      View Assessment
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onViewSession(session.id)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-semibold border border-amber-500/30 transition-all"
                  >
                    <Play className="w-3.5 h-3.5 fill-amber-300" />
                    Resume Session
                  </button>
                )}

                <button
                  onClick={() => onDeleteSession(session.id)}
                  className="p-2 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded-xl transition-colors"
                  title="Delete Session"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
