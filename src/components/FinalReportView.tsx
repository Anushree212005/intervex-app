import React, { useState } from 'react';
import {
  Trophy,
  Award,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Download,
  Printer,
  RotateCcw,
  Calendar,
  ChevronDown,
  BookOpen,
  ArrowRight,
  TrendingUp,
  Target,
  ListOrdered,
  FileCheck,
  Video,
  Eye,
  Smile,
  ShieldCheck,
  Gauge,
  Mic,
} from 'lucide-react';
import { Session, FinalReport } from '../types';

interface FinalReportViewProps {
  session: Session;
  onRestart: () => void;
  onBackToDashboard: () => void;
}

export const FinalReportView: React.FC<FinalReportViewProps> = ({
  session,
  onRestart,
  onBackToDashboard,
}) => {
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(
    session.questions?.[0]?.id || null
  );

  const report = session.finalReport;
  const speakingSummary = report?.speakingSummary || session.speakingSummary || null;
  const questions = session.questions || [];

  if (!report) {
    return (
      <div className="p-8 text-center bg-slate-900 border border-slate-800 rounded-3xl space-y-4 max-w-xl mx-auto">
        <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
        <h3 className="font-bold text-slate-100 text-lg">Report Not Available Yet</h3>
        <p className="text-xs text-slate-400">
          Complete the mock interview questions to synthesize the final performance assessment.
        </p>
        <button
          onClick={onBackToDashboard}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const handleDownloadJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(session, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `Intervex_Report_${session.jobTitle.replace(/\s+/g, '_')}_${session.id.slice(0, 8)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handlePrint = () => {
    window.print();
  };

  const getVerdictColor = (verdict: FinalReport['verdict']) => {
    switch (verdict) {
      case 'Exceptional':
        return 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400';
      case 'Strong Pass':
        return 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400';
      case 'Pass with Reservations':
        return 'bg-amber-500/10 border-amber-500/30 text-amber-400';
      case 'Needs Practice':
        return 'bg-orange-500/10 border-orange-500/30 text-orange-400';
      default:
        return 'bg-rose-500/10 border-rose-500/30 text-rose-400';
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-24 animate-in fade-in duration-300">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5" />
            Interview Assessment Synthesis
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-0.5">
            Candidate Performance Report
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleDownloadJSON}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium border border-slate-700 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium border border-slate-700 transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>

          <button
            onClick={onRestart}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Practice Again
          </button>
        </div>
      </div>

      {/* Hero Overview Card */}
      <div className="p-6 sm:p-10 rounded-3xl bg-gradient-to-br from-indigo-950/40 via-slate-900/80 to-slate-950 border border-slate-800/80 shadow-2xl relative overflow-hidden space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-bold text-white text-xl">{session.jobTitle}</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                {session.experienceLevel}
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400">
                {session.interviewType}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-1">
              {report.executiveSummary}
            </p>
          </div>

          {/* Big Score Ring / Box */}
          <div className="flex items-center gap-6 p-4 rounded-2xl bg-slate-950/80 border border-slate-800 shrink-0 self-start md:self-auto">
            <div className="text-center">
              <div className="text-4xl sm:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-cyan-300 to-indigo-300">
                {report.averageScore}%
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider mt-1">
                Average Score
              </div>
            </div>

            <div className="border-l border-slate-800 pl-4 space-y-1">
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${getVerdictColor(
                  report.verdict
                )}`}
              >
                {report.verdict}
              </span>
              <div className="text-[11px] text-slate-400">
                {questions.filter((q) => q.userAnswer).length} Questions Answered
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Skill-wise Performance Grid */}
      {report.skillWisePerformance && report.skillWisePerformance.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Skill-by-Skill Breakdown
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {report.skillWisePerformance.map((skillItem, i) => (
              <div
                key={i}
                className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-slate-200 text-xs">{skillItem.skill}</span>
                    <span
                      className={`text-xs font-bold ${
                        skillItem.score >= 80
                          ? 'text-emerald-400'
                          : skillItem.score >= 60
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {skillItem.score}%
                    </span>
                  </div>

                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        skillItem.score >= 80
                          ? 'bg-emerald-500'
                          : skillItem.score >= 60
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.min(100, skillItem.score)}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {skillItem.feedback}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Overarching Strengths & Areas to Improve */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Strengths */}
        <div className="p-6 rounded-3xl bg-emerald-950/15 border border-emerald-500/20 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm uppercase tracking-wider">
            <CheckCircle2 className="w-4 h-4" />
            Overarching Strengths Demonstrated
          </div>
          <ul className="space-y-2.5 text-xs text-slate-300">
            {report.strengths.map((s, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-bold">
                  ✓
                </span>
                <span className="leading-relaxed">{s}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Priority Areas to Improve */}
        <div className="p-6 rounded-3xl bg-amber-950/15 border border-amber-500/20 space-y-4">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            Priority Improvement Areas
          </div>
          <ul className="space-y-2.5 text-xs text-slate-300">
            {report.areasToImprove.map((area, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 text-[10px] font-bold">
                  !
                </span>
                <span className="leading-relaxed">{area}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Suggested Practice Topics */}
      {report.suggestedPracticeTopics && report.suggestedPracticeTopics.length > 0 && (
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs uppercase tracking-wider">
            <Sparkles className="w-4 h-4" />
            High-Yield Recommended Practice Topics
          </div>
          <div className="flex flex-wrap gap-2">
            {report.suggestedPracticeTopics.map((topic, i) => (
              <span
                key={i}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-medium"
              >
                {topic}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Camera Presence & Engagement Summary (If Camera was used) */}
      {report.presenceSummary && report.presenceSummary.totalFramesAnalyzed > 0 && (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/60 border border-slate-800 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex items-center gap-2 text-cyan-400 font-bold text-xs uppercase tracking-wider">
                <Video className="w-4 h-4" />
                Camera Presence & Engagement Summary
              </div>
              <h2 className="text-base font-bold text-white tracking-tight mt-1">
                Visual Delivery & Eye-Contact Assessment
              </h2>
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Independent of Content Score</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-cyan-400">
                {report.presenceSummary.faceDetectedRatio}%
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Face In-Frame
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-sky-400">
                {report.presenceSummary.centeringScore ?? report.presenceSummary.faceDetectedRatio}%
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Position Centering
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-indigo-400">
                {report.presenceSummary.cameraEyeContactRatio}%
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-center gap-1">
                <Eye className="w-3 h-3 text-indigo-400" /> Eye Contact
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-lg font-bold text-slate-200 capitalize truncate">
                {report.presenceSummary.dominantExpression || 'Composed'}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-center gap-1">
                <Smile className="w-3 h-3 text-emerald-400" /> Visible Demeanor
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-emerald-400">
                {report.presenceSummary.engagementScore}/100
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Engagement Index
              </div>
            </div>
          </div>

          {((report.presenceSummary.outOfFrameCount || 0) > 0 ||
            (report.presenceSummary.multipleFacesCount || 0) > 0 ||
            (report.presenceSummary.objectAlertCount || 0) > 0) && (
            <div className="flex flex-wrap gap-2 text-xs">
              {(report.presenceSummary.outOfFrameCount || 0) > 0 && (
                <span className="px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 font-medium">
                  Out-of-Frame Checkpoints: {report.presenceSummary.outOfFrameCount}
                </span>
              )}
              {(report.presenceSummary.multipleFacesCount || 0) > 0 && (
                <span className="px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 font-medium">
                  Multi-Person Alerts: {report.presenceSummary.multipleFacesCount}
                </span>
              )}
              {(report.presenceSummary.objectAlertCount || 0) > 0 && (
                <span className="px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 font-medium">
                  Object Alerts: {report.presenceSummary.objectAlertCount}
                  {report.presenceSummary.detectedProhibitedObjects &&
                  report.presenceSummary.detectedProhibitedObjects.length > 0
                    ? ` (${report.presenceSummary.detectedProhibitedObjects.join(', ')})`
                    : ''}
                </span>
              )}
            </div>
          )}

          {report.presenceSummary.feedbackNotes && report.presenceSummary.feedbackNotes.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800/60">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Visual Observations & Delivery Notes:
              </span>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-300">
                {report.presenceSummary.feedbackNotes.map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2 bg-slate-950/50 p-2.5 rounded-xl border border-slate-800/60">
                    <span className="text-cyan-400 font-bold shrink-0 mt-0.5">•</span>
                    <span className="leading-relaxed">{note}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[10px] text-slate-500 italic pt-1">
                Disclaimer: Visual presence and eye-contact indicators are approximate estimates computed locally in your browser from camera framing and do not affect your substantive AI answer score.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Speaking Performance Summary (If speaking metrics were recorded) */}
      {speakingSummary && (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/60 border border-slate-800 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div>
              <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs uppercase tracking-wider">
                <Gauge className="w-4 h-4" />
                Speaking Delivery & Fluency Summary
              </div>
              <h2 className="text-base font-bold text-white tracking-tight mt-1">
                Pace, Filler Word & Clarity Analysis
              </h2>
            </div>
            <span className="text-[11px] px-3 py-1 rounded-full bg-slate-950 border border-slate-800 text-slate-400">
              {speakingSummary.voiceQuestionsCount} Voice-Recorded Response(s)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-cyan-400">
                {speakingSummary.averageWpm !== null ? `${speakingSummary.averageWpm}` : '—'}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Avg Words / Min
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-amber-400">
                {speakingSummary.totalFillerWords}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Filler Words
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-indigo-400">
                {speakingSummary.totalLongPauses}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Long Pauses (&gt;1.5s)
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-center space-y-1">
              <div className="text-2xl font-black text-emerald-400">
                {speakingSummary.averageClarityScore !== null
                  ? `${speakingSummary.averageClarityScore}/100`
                  : '—'}
              </div>
              <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                Delivery Clarity
              </div>
            </div>
          </div>

          {speakingSummary.topFillerWords && speakingSummary.topFillerWords.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400 font-semibold">Most Frequent Fillers:</span>
              {speakingSummary.topFillerWords.map((item) => (
                <span
                  key={item.word}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-300 font-mono text-[11px]"
                >
                  &ldquo;{item.word}&rdquo; × {item.count}
                </span>
              ))}
            </div>
          )}

          {speakingSummary.summaryNotes && speakingSummary.summaryNotes.length > 0 && (
            <ul className="space-y-2 text-xs text-slate-300 pt-2 border-t border-slate-800/60">
              {speakingSummary.summaryNotes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Mic className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 4-Week Custom Roadmap */}
      {report.weeklyImprovementPlan && report.weeklyImprovementPlan.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Personalized 4-Week Action Plan
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {report.weeklyImprovementPlan.map((week) => (
              <div
                key={week.week}
                className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3 flex flex-col justify-between"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    Week {week.week}
                  </span>
                  <h3 className="font-bold text-slate-100 text-xs mt-2">{week.focus}</h3>
                </div>

                <ul className="space-y-2 text-[11px] text-slate-400 border-t border-slate-800/80 pt-3">
                  {week.actionItems.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5 leading-relaxed">
                      <span className="text-indigo-400 font-bold">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Question-by-Question Deep Dive Audit */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ListOrdered className="w-5 h-5 text-indigo-400" />
            <h2 className="text-base font-bold text-white tracking-tight">
              Question-by-Question Audit & Transcripts
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            {questions.length} Questions Evaluated
          </span>
        </div>

        <div className="space-y-3">
          {questions.map((q, idx) => {
            const isExpanded = expandedQuestionId === q.id;
            const evalData = q.evaluationData;

            return (
              <div
                key={q.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/50 overflow-hidden transition-all"
              >
                <div
                  onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                  className="p-4 sm:p-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-8 h-8 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center font-bold text-xs shrink-0">
                      Q{idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                          {q.questionType}
                        </span>
                        {q.isFollowUp && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                            Contextual Follow-Up
                          </span>
                        )}
                      </div>
                      <h3 className="font-semibold text-slate-100 text-xs sm:text-sm mt-0.5 line-clamp-1">
                        {q.questionText}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {q.evaluationScore !== null && q.evaluationScore !== undefined ? (
                      <span
                        className={`text-xs font-extrabold px-3 py-1 rounded-full border ${
                          q.evaluationScore >= 80
                            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-400'
                            : q.evaluationScore >= 60
                            ? 'bg-amber-950/40 border-amber-500/40 text-amber-400'
                            : 'bg-rose-950/40 border-rose-500/40 text-rose-400'
                        }`}
                      >
                        {q.evaluationScore}%
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500 italic">Not evaluated</span>
                    )}

                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-5 pt-0 border-t border-slate-800/80 space-y-5 text-xs text-slate-300 animate-in fade-in duration-200">
                    {/* Full question */}
                    <div className="pt-4 space-y-1">
                      <span className="font-bold text-[11px] uppercase tracking-wider text-slate-400">
                        Prompt Asked:
                      </span>
                      <p className="text-white font-medium text-sm">{q.questionText}</p>
                    </div>

                    {/* Candidate's submitted response */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                      <span className="font-bold text-[11px] uppercase tracking-wider text-indigo-400">
                        Candidate Answer (Transcribed / Typed):
                      </span>
                      <p className="text-slate-200 whitespace-pre-line leading-relaxed font-sans">
                        {q.userAnswer || '(No answer provided)'}
                      </p>
                      {q.speakingMetrics && (
                        <div className="pt-2 mt-2 border-t border-slate-800/70 flex flex-wrap gap-3 text-[11px] text-slate-400 tabular-nums">
                          <span>Words: <strong className="text-slate-200">{q.speakingMetrics.wordCount}</strong></span>
                          {q.speakingMetrics.wordsPerMinute !== null && (
                            <span>Pace: <strong className="text-cyan-400">{q.speakingMetrics.wordsPerMinute} WPM</strong></span>
                          )}
                          <span>Fillers: <strong className="text-slate-200">{q.speakingMetrics.fillerWordCount}</strong></span>
                          <span>Long Pauses: <strong className="text-slate-200">{q.speakingMetrics.pauseCount}</strong></span>
                          <span>Clarity: <strong className="text-emerald-400">{q.speakingMetrics.clarityScore}/100</strong></span>
                        </div>
                      )}
                    </div>

                    {/* AI Critique Breakdown */}
                    {evalData && (
                      <div className="space-y-4">
                        <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800 space-y-1">
                          <span className="font-bold text-[11px] uppercase tracking-wider text-cyan-400">
                            Verdict Summary:
                          </span>
                          <p>{evalData.shortExplanation}</p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/20 space-y-1">
                            <span className="font-bold text-[11px] uppercase tracking-wider text-emerald-400">
                              Strengths:
                            </span>
                            <ul className="list-disc list-inside space-y-1 text-slate-300">
                              {evalData.strengths.map((str, i) => (
                                <li key={i}>{str}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-1">
                            <span className="font-bold text-[11px] uppercase tracking-wider text-amber-400">
                              Missed Nuances & Gaps:
                            </span>
                            <ul className="list-disc list-inside space-y-1 text-slate-300">
                              {evalData.weaknesses.map((w, i) => (
                                <li key={i}>{w}</li>
                              ))}
                            </ul>
                          </div>
                        </div>

                        {/* Model Answer */}
                        <div className="p-4 rounded-xl bg-indigo-950/20 border border-indigo-500/20 space-y-1.5">
                          <span className="font-bold text-[11px] uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5" />
                            Exemplary Model Answer:
                          </span>
                          <p className="text-slate-300 whitespace-pre-line leading-relaxed italic">
                            {evalData.modelAnswer}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom CTA */}
      <div className="pt-6 flex items-center justify-between">
        <button
          onClick={onBackToDashboard}
          className="px-5 py-2.5 rounded-xl border border-slate-800 text-slate-400 hover:text-slate-200 text-xs font-semibold hover:bg-slate-800/40 transition-all"
        >
          Return to Dashboard
        </button>

        <button
          onClick={onRestart}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Start Another Mock Interview
        </button>
      </div>
    </div>
  );
};
