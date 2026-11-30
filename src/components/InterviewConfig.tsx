import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  ArrowRight,
  Plus,
  X,
  Sliders,
  AlertCircle,
  HelpCircle,
  Clock,
  HelpCircle as QuestionIcon,
  ChevronDown,
  Layers,
  GraduationCap,
  Cpu,
  Video,
  Camera,
  Monitor,
  Mic,
  FileText,
  Upload,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  SessionConfig,
  ExperienceLevel,
  InterviewType,
  Difficulty,
  AIHealthStatus,
} from '../types';

import { api } from '../services/api';
import { storage } from '../utils/storage';

interface InterviewConfigProps {
  userId: string;
  defaultCameraMode?: boolean;
  initialConfig?: Partial<SessionConfig>;
  onStartInterview: (config: SessionConfig) => Promise<void>;
  aiHealth: AIHealthStatus | null;
  onOpenAISettings: () => void;
  loading: boolean;
  onCancel: () => void;
}

const COMMON_ROLES = [
  'Software Engineer',
  'Data Analyst',
  'HR Manager',
  'Marketing Executive',
  'Sales Representative',
  'Business Analyst',
  'Teacher',
  'Accountant',
  'Customer Support Executive',
  'Product Manager',
  'DevOps Engineer',
  'Financial Analyst',
];

const ROLE_SKILL_MAP: Record<string, string[]> = {
  'Software Engineer': ['Data Structures', 'System Design', 'TypeScript', 'Node.js', 'Clean Code', 'Debugging'],
  'Data Analyst': ['SQL', 'Python', 'Power BI / Tableau', 'Data Cleaning', 'Statistics', 'Business Metrics'],
  'HR Manager': ['Employee Relations', 'Conflict Resolution', 'Talent Sourcing', 'Labor Regulations', 'Onboarding'],
  'Marketing Executive': ['SEO & SEM', 'Campaign Strategy', 'Content Marketing', 'ROI Tracking', 'Social Media'],
  'Sales Representative': ['Lead Qualification', 'Objection Handling', 'Consultative Selling', 'CRM Tools', 'Closing Deals'],
  'Business Analyst': ['Requirements Gathering', 'Process Mapping (BPMN)', 'Agile / Scrum', 'Gap Analysis', 'Stakeholder Management'],
  'Teacher': ['Lesson Planning', 'Classroom Management', 'Student Assessment', 'Inclusive Education', 'Curriculum Design'],
  'Accountant': ['Financial Statements', 'Tax Compliance', 'Auditing', 'GAAP / IFRS', 'QuickBooks / Excel'],
  'Customer Support Executive': ['Empathy & Patience', 'De-escalation', 'Ticketing Systems', 'Product Knowledge', 'Active Listening'],
  'Product Manager': ['Roadmap Prioritization', 'User Research', 'Product Discovery', 'Metrics / OKRs', 'Cross-functional Alignment'],
  'DevOps Engineer': ['Docker & Kubernetes', 'CI/CD Pipelines', 'Cloud Architecture (AWS/GCP)', 'Infrastructure as Code', 'Monitoring'],
  'Financial Analyst': ['Financial Modeling', 'Valuation Methods', 'Cash Flow Forecasting', 'Market Research', 'Variance Analysis'],
};

export const InterviewConfig: React.FC<InterviewConfigProps> = ({
  userId,
  defaultCameraMode = true,
  initialConfig,
  onStartInterview,
  aiHealth,
  onOpenAISettings,
  loading,
  onCancel,
}) => {
  const savedDraft = !initialConfig?.jobTitle ? storage.getConfigDraft(userId) : null;

  const [jobTitle, setJobTitle] = useState(
    initialConfig?.jobTitle || savedDraft?.jobTitle || 'Software Engineer'
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    initialConfig?.experienceLevel || savedDraft?.experienceLevel || 'Fresher'
  );
  const [interviewType, setInterviewType] = useState<InterviewType>(
    initialConfig?.interviewType || savedDraft?.interviewType || 'Mixed'
  );
  const [difficulty, setDifficulty] = useState<Difficulty>(
    initialConfig?.difficulty || savedDraft?.difficulty || 'Medium'
  );
  const [numQuestions, setNumQuestions] = useState<number>(
    initialConfig?.numQuestions || savedDraft?.numQuestions || 5
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(
    initialConfig?.durationMinutes || savedDraft?.durationMinutes || 25
  );
  const [skills, setSkills] = useState<string[]>(
    initialConfig?.skills ||
      savedDraft?.skills ||
      ROLE_SKILL_MAP['Software Engineer'] ||
      ['Problem Solving']
  );
  const [newSkillInput, setNewSkillInput] = useState('');
  const [jobDescription, setJobDescription] = useState(
    initialConfig?.jobDescription || savedDraft?.jobDescription || ''
  );
  const [showJdInput, setShowJdInput] = useState(
    Boolean(initialConfig?.jobDescription || savedDraft?.jobDescription)
  );
  const [cameraMode, setCameraMode] = useState<boolean>(
    initialConfig?.cameraMode ?? savedDraft?.cameraMode ?? defaultCameraMode
  );
  const [useResume, setUseResume] = useState<boolean>(
    initialConfig?.useResume ?? savedDraft?.useResume ?? false
  );
  const [resumeText, setResumeText] = useState<string>(
    initialConfig?.resumeText || savedDraft?.resumeText || ''
  );
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);
  const [parsingResume, setParsingResume] = useState<boolean>(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Persist user-scoped interview setup draft cleanly in localStorage
  useEffect(() => {
    storage.setConfigDraft(userId, {
      jobTitle,
      experienceLevel,
      interviewType,
      difficulty,
      numQuestions,
      durationMinutes,
      skills,
      jobDescription: jobDescription || undefined,
      cameraMode,
      useResume,
      resumeText: resumeText ? resumeText.slice(0, 12000) : undefined,
    });
  }, [
    userId,
    jobTitle,
    experienceLevel,
    interviewType,
    difficulty,
    numQuestions,
    durationMinutes,
    skills,
    jobDescription,
    cameraMode,
    useResume,
    resumeText,
  ]);

  // When jobTitle changes to a mapped role, offer auto-suggested skills if user hasn't heavily customized
  useEffect(() => {
    if (ROLE_SKILL_MAP[jobTitle] && (!skills.length || skills.length <= 2)) {
      setSkills(ROLE_SKILL_MAP[jobTitle]);
    }
  }, [jobTitle]);

  const handleRoleSelect = (role: string) => {
    setJobTitle(role);
    if (ROLE_SKILL_MAP[role]) {
      setSkills(ROLE_SKILL_MAP[role]);
    }
  };

  const handleAddSkill = () => {
    const trimmed = newSkillInput.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills([...skills, trimmed]);
      setNewSkillInput('');
    }
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    setSkills(skills.filter((s) => s !== skillToRemove));
  };

  const handleResumeFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setResumeError(null);
    if (file.size > 5 * 1024 * 1024) {
      setResumeError('Resume file exceeds the 5 MB size limit. Please upload a smaller file or paste text.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isTextFile =
      file.type.startsWith('text/') || lowerName.endsWith('.txt') || lowerName.endsWith('.md');
    const isPdfFile = file.type === 'application/pdf' || lowerName.endsWith('.pdf');

    if (!isTextFile && !isPdfFile) {
      setResumeError('Unsupported file format. Upload a .pdf, .txt, or .md file, or paste your resume text below.');
      return;
    }

    try {
      setParsingResume(true);
      if (isTextFile) {
        const text = (await file.text()).trim().slice(0, 12000);
        if (!text) {
          setResumeError('The uploaded text file is empty.');
          return;
        }
        setResumeText(text);
        setResumeFileName(file.name);
        setUseResume(true);
      } else {
        const dataUrl: string = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('Could not read PDF file.'));
          reader.onerror = () => reject(new Error('Failed reading PDF file.'));
          reader.readAsDataURL(file);
        });
        const { text } = await api.parseResumePdf(dataUrl);
        setResumeText(text.slice(0, 12000));
        setResumeFileName(file.name);
        setUseResume(true);
      }
    } catch (err: any) {
      setResumeError(err.message || 'Could not extract resume text. You can paste your resume directly below.');
    } finally {
      setParsingResume(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!jobTitle.trim()) {
      setValidationError('Please enter or select a job title.');
      return;
    }

    if (useResume && !resumeText.trim()) {
      setValidationError(
        'Please upload or paste your resume text, or turn off Resume-Based Questions to use standard type-aligned questions.'
      );
      return;
    }

    if (numQuestions < 1 || numQuestions > 20) {
      setValidationError('Number of questions must be between 1 and 20.');
      return;
    }

    if (durationMinutes < 5 || durationMinutes > 60) {
      setValidationError('Duration must be between 5 and 60 minutes.');
      return;
    }

    const config: SessionConfig = {
      jobTitle: jobTitle.trim(),
      experienceLevel,
      interviewType,
      difficulty,
      skills: skills.length > 0 ? skills : ['General Competence'],
      numQuestions,
      durationMinutes,
      jobDescription: jobDescription.trim() || undefined,
      cameraMode,
      useResume,
      resumeText: useResume ? resumeText.trim().slice(0, 12000) : undefined,
    };

    try {
      await onStartInterview(config);
      storage.clearConfigDraft(userId);
    } catch (err: any) {
      setValidationError(err.message || 'Failed to start interview.');
    }
  };

  const experienceLevels: ExperienceLevel[] = [
    'Student',
    'Fresher',
    'Entry Level',
    'Mid-Level',
    'Senior',
  ];

  const interviewTypes: { type: InterviewType; label: string; desc: string }[] = [
    { type: 'Mixed', label: 'Mixed (Recommended)', desc: 'Balanced blend of domain, behavioral, and situational prompts.' },
    { type: 'Technical', label: 'Technical / Problem Solving', desc: 'Deep dive into coding, architecture, and core systems.' },
    { type: 'HR', label: 'HR & Culture Fit', desc: 'Focus on teamwork, motivations, adaptability, and compensation expectations.' },
    { type: 'Behavioral', label: 'Behavioral (STAR Method)', desc: 'Past experiences, conflict handling, and leadership decisions.' },
    { type: 'Situational', label: 'Situational Dilemmas', desc: 'Hypothetical workplace scenarios and real-time decision making.' },
    { type: 'Domain-Specific', label: 'Domain-Specific', desc: 'Specialized role frameworks, industry standards, and regulations.' },
  ];

  const difficulties: { diff: Difficulty; desc: string }[] = [
    { diff: 'Easy', desc: 'Fundamental definitions, basic problem solving, and standard questions.' },
    { diff: 'Medium', desc: 'Balanced scenario-based probes, trade-off evaluations, and realistic dilemmas.' },
    { diff: 'Hard', desc: 'High-pressure edge cases, deep architectural nuances, and complex failure handling.' },
  ];

  const isOffline = aiHealth?.status !== 'connected';

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-in fade-in duration-200">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <Sliders className="w-6 h-6 text-indigo-400" />
            Configure Your Mock Interview
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Customize target role, difficulty, interview style, and skills for adaptive AI question generation.
          </p>
        </div>

        <button
          onClick={onCancel}
          className="self-start sm:self-auto text-xs text-slate-400 hover:text-slate-200 px-3 py-1.5 rounded-lg border border-slate-800 hover:bg-slate-800/60 transition-all"
        >
          Cancel
        </button>
      </div>

      {/* AI Offline Warning Alert */}
      {isOffline && (
        <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/30 flex items-start justify-between gap-3 text-xs text-amber-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-amber-200">AI Engine is Currently Offline</div>
              <p className="text-slate-300 text-[11px] mt-0.5">
                Questions are generated dynamically by your AI model. Make sure LM Studio/Ollama is running or switch to Gemini provider.
              </p>
            </div>
          </div>
          <button
            onClick={onOpenAISettings}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-200 text-xs font-semibold flex items-center gap-1.5 transition-all"
          >
            <Cpu className="w-3.5 h-3.5" />
            Configure AI
          </button>
        </div>
      )}

      {/* Validation Error */}
      {validationError && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Section 1: Job Role & Experience */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-6">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">1</span>
            Target Position & Experience
          </h2>

          {/* Job Title Input */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-300">
              Job Title / Position (Choose or type any role)
            </label>
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g., Software Engineer, HR Manager, Sales Rep, Teacher, Accountant..."
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-all font-medium"
              required
            />

            {/* Quick role chips */}
            <div>
              <span className="text-[11px] text-slate-400 block mb-2 font-medium">
                Quick Suggestions:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => handleRoleSelect(role)}
                    className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                      jobTitle.toLowerCase() === role.toLowerCase()
                        ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-semibold'
                        : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Experience Level */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-cyan-400" />
              Target Experience Level
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {experienceLevels.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setExperienceLevel(lvl)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold transition-all text-center ${
                    experienceLevel === lvl
                      ? 'bg-indigo-600/25 border-indigo-500 text-indigo-300 shadow-sm'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Skills Assessment Focus */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">2</span>
              Core Skills & Competencies
            </h2>
            <span className="text-xs text-slate-400">{skills.length} skills selected</span>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            The AI interviewer will formulate tailored questions targeting these specific skills.
          </p>

          {/* Skill Tag Cloud */}
          <div className="flex flex-wrap gap-2 p-3 bg-slate-950/60 rounded-xl border border-slate-800 min-h-[52px] items-center">
            {skills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-medium group"
              >
                {skill}
                <button
                  type="button"
                  onClick={() => handleRemoveSkill(skill)}
                  className="hover:text-rose-400 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}

            {skills.length === 0 && (
              <span className="text-xs text-slate-500 italic">
                No skills added yet. Type below or choose from suggestions.
              </span>
            )}
          </div>

          {/* Custom Skill Input */}
          <div className="flex gap-2">
            <input
              type="text"
              value={newSkillInput}
              onChange={(e) => setNewSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddSkill();
                }
              }}
              placeholder="Add specific skill (e.g., GraphQL, QuickBooks, Conflict Management)..."
              className="flex-1 bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 font-medium"
            />
            <button
              type="button"
              onClick={handleAddSkill}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>

        {/* Section 3: Interview Format & Difficulty */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-6">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">3</span>
            Interview Style & Intensity
          </h2>

          {/* Interview Type */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-300">
              Interview Type / Methodology
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {interviewTypes.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => setInterviewType(item.type)}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    interviewType === item.type
                      ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 shadow-sm'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold text-xs text-slate-100">{item.label}</div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    {item.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Difficulty */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-300">
              Difficulty Level
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {difficulties.map((d) => (
                <button
                  key={d.diff}
                  type="button"
                  onClick={() => setDifficulty(d.diff)}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    difficulty === d.diff
                      ? d.diff === 'Easy'
                        ? 'bg-emerald-950/30 border-emerald-500 text-emerald-300'
                        : d.diff === 'Medium'
                        ? 'bg-amber-950/30 border-amber-500 text-amber-300'
                        : 'bg-rose-950/30 border-rose-500 text-rose-300'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold text-xs text-slate-100">{d.diff}</div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{d.desc}</p>
                </button>
              ))}
            </div>
            {(experienceLevel === 'Fresher' || experienceLevel === 'Student') &&
              (difficulty === 'Medium' || difficulty === 'Hard') && (
                <p className="text-[11px] text-slate-400 pt-1 leading-relaxed">
                  {useResume
                    ? `Resume Mode Active: AI will ask ${difficulty}-level ${interviewType} questions grounded directly in your uploaded CV projects & skills.`
                    : `Standard ${experienceLevel} (${difficulty}) Calibration: Questions will strictly match your selected "${interviewType}" round without assuming senior enterprise tenure.`}
                </p>
              )}
          </div>

          {/* Sliders: Questions and Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
            {/* Number of questions */}
            <div className="space-y-2 p-4 rounded-2xl bg-slate-950/50 border border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <QuestionIcon className="w-4 h-4 text-cyan-400" />
                  Number of Questions
                </span>
                <span className="font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                  {numQuestions} Questions
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="20"
                value={numQuestions}
                onChange={(e) => setNumQuestions(parseInt(e.target.value))}
                className="w-full accent-indigo-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>1 Quick</span>
                <span>5 Standard</span>
                <span>10 In-Depth</span>
                <span>20 Full Mock</span>
              </div>
            </div>

            {/* Duration */}
            <div className="space-y-2 p-4 rounded-2xl bg-slate-950/50 border border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400" />
                  Target Duration
                </span>
                <span className="font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  {durationMinutes} Minutes
                </span>
              </div>
              <input
                type="range"
                min="5"
                max="60"
                step="5"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(parseInt(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>5m Sprint</span>
                <span>25m Standard</span>
                <span>45m Deep</span>
                <span>60m Executive</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 4: Optional Resume / CV Personalization */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">4</span>
                Resume / CV Personalization (Optional)
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {useResume
                  ? 'AI will tailor questions around projects, internships, and skills from your resume while honoring the selected interview type.'
                  : 'Leave off for standard role, difficulty, and interview-type aligned questions (ideal for Fresher Medium/Hard practice).'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setUseResume(!useResume);
                setResumeError(null);
              }}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                useResume
                  ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                  : 'bg-slate-950/70 border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{useResume ? 'Resume Mode: ON' : 'Use My Resume'}</span>
            </button>
          </div>

          {useResume && (
            <div className="pt-2 space-y-3 animate-in fade-in duration-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer transition-all">
                  {parsingResume ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                  )}
                  <span>{parsingResume ? 'Extracting PDF Text...' : 'Upload Resume (.pdf, .txt, .md)'}</span>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                    onChange={handleResumeFileUpload}
                    disabled={parsingResume}
                    className="sr-only"
                  />
                </label>

                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  {resumeFileName && (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {resumeFileName}
                    </span>
                  )}
                  <span>{resumeText.length}/12,000 chars</span>
                  {resumeText.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setResumeText('');
                        setResumeFileName(null);
                      }}
                      className="text-rose-400 hover:text-rose-300 underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {resumeError && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{resumeError}</span>
                </div>
              )}

              <textarea
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value.slice(0, 12000))}
                placeholder="Paste your resume summary, education, projects, internships, skills, and work experience here..."
                rows={5}
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 leading-relaxed font-mono"
              />
            </div>
          )}
        </div>

        {/* Section 5: Optional Job Description */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-3">
          <div
            onClick={() => setShowJdInput(!showJdInput)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">5</span>
              Paste Target Job Description (Optional)
            </h2>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                showJdInput ? 'rotate-180' : ''
              }`}
            />
          </div>

          {showJdInput && (
            <div className="pt-2 space-y-2 animate-in fade-in duration-200">
              <p className="text-xs text-slate-400">
                Paste the real job post or key responsibilities from LinkedIn/Indeed. The AI will extract exact domain context.
              </p>
              <textarea
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job requirements, responsibilities, or company profile..."
                rows={4}
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 leading-relaxed font-mono"
              />
            </div>
          )}
        </div>

        {/* Section 6: Interview Environment & Media Mode */}
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-4">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs">6</span>
            Interview Environment & Mode
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => setCameraMode(true)}
              className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                cameraMode
                  ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-cyan-400 border border-indigo-500/30 flex items-center justify-center">
                      <Video className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-100">Live Camera Studio</span>
                  </div>
                  {cameraMode && (
                    <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-bold border border-cyan-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                      Active Mode
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Real virtual video simulation with candidate webcam preview, live volume meter, AI interviewer reading questions aloud, and speech transcription.
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center gap-1.5 text-[11px] text-cyan-400 font-semibold">
                <Camera className="w-3.5 h-3.5" />
                <span>Camera & Mic requested only upon starting</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCameraMode(false)}
              className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between ${
                !cameraMode
                  ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 flex items-center justify-center">
                      <Monitor className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-sm text-slate-100">Standard Workstation</span>
                  </div>
                  {!cameraMode && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 text-[10px] font-bold border border-indigo-500/30">
                      Active Mode
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Clean focused text workstation. AI interviewer reads questions aloud via text-to-speech, and you can speak or type your responses.
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
                <Mic className="w-3.5 h-3.5" />
                <span>No camera required</span>
              </div>
            </button>
          </div>
        </div>

        {/* Launch Button */}
        <div className="pt-4 flex items-center justify-end gap-4">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-3 rounded-xl border border-slate-800 text-slate-400 hover:text-slate-200 text-xs font-semibold hover:bg-slate-800/50 transition-all"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2.5 px-8 py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-sm font-bold shadow-xl shadow-indigo-600/30 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Generating First Question via AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-cyan-300" />
                <span>Begin Virtual Interview</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
