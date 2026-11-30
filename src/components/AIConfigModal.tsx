import React, { useState, useEffect } from 'react';
import {
  X,
  Server,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Save,
  HelpCircle,
  Zap,
} from 'lucide-react';
import { AIHealthStatus, AIConfigData } from '../types';
import { api } from '../services/api';

interface AIConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentHealth: AIHealthStatus | null;
  onHealthUpdated: (health: AIHealthStatus) => void;
}

export const AIConfigModal: React.FC<AIConfigModalProps> = ({
  isOpen,
  onClose,
  currentHealth,
  onHealthUpdated,
}) => {
  const [provider, setProvider] = useState<'local' | 'gemini'>('local');
  const [baseUrl, setBaseUrl] = useState('http://localhost:1234/v1');
  const [model, setModel] = useState('local-model');
  const [apiKey, setApiKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testResult, setTestResult] = useState<AIHealthStatus | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'settings' | 'guide'>('settings');

  useEffect(() => {
    if (isOpen) {
      setSaveError(null);
      loadConfig();
    }
  }, [isOpen]);

  const loadConfig = async () => {
    try {
      setIsLoading(true);
      const config: AIConfigData = await api.getAIConfig();
      setProvider(config.provider);
      setBaseUrl(config.baseUrl || 'http://localhost:1234/v1');
      const geminiDefault = 'gemini-4-hydrogen';
      if (config.provider === 'gemini') {
        const isProblematic =
          !config.model ||
          config.model === 'gemini-flash-latest' ||
          config.model === 'gemini-3.8-flash' ||
          config.model === 'gemini-2.5-flash';
        setModel(isProblematic ? geminiDefault : config.model);
      } else {
        setModel(config.model || 'local-model');
      }
      setTestResult(currentHealth);
    } catch (err) {
      console.error('Failed to load AI config:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTestConnection = async () => {
    try {
      setIsLoading(true);
      setSaveError(null);
      // First save current inputs temporarily to test
      await api.updateAIConfig({
        provider,
        baseUrl,
        model,
        apiKey: apiKey.trim() || undefined,
      });

      const health = await api.checkAIHealth();
      if (health.status === 'connected' && health.model) {
        setModel(health.model);
      }
      setTestResult(health);
      onHealthUpdated(health);
    } catch (err: any) {
      setTestResult({
        status: 'error',
        provider,
        baseUrl,
        model,
        message: err.message || 'Connection test failed',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      setSaveSuccess(false);
      setSaveError(null);

      await api.updateAIConfig({
        provider,
        baseUrl,
        model,
        apiKey: apiKey.trim() || undefined,
      });

      const health = await api.checkAIHealth();
      if (health.status === 'connected' && health.model) {
        setModel(health.model);
      }
      setTestResult(health);
      onHealthUpdated(health);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError('Failed to save config: ' + (err.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/80 sticky top-0 z-10 backdrop-blur-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-100 text-base">AI Engine Configuration</h3>
              <p className="text-xs text-slate-400">
                Connect your local LLM or cloud model for dynamic virtual interview generation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab navigation */}
        <div className="flex border-b border-slate-800 px-6 bg-slate-950/40">
          <button
            onClick={() => setActiveTab('settings')}
            className={`py-2.5 px-4 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'settings'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-300'
            }`}
          >
            Connection Settings
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`py-2.5 px-4 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-all ${
              activeTab === 'guide'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-300'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Local LLM Setup Guide
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 flex-1">
          {activeTab === 'settings' ? (
            <form onSubmit={handleSave} className="space-y-5">
              {saveError && (
                <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}

              {/* Status Alert Banner */}
              {testResult && (
                <div
                  className={`p-4 rounded-xl border flex items-start gap-3 ${
                    testResult.status === 'connected'
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                  }`}
                >
                  {testResult.status === 'connected' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-sm">
                      {testResult.status === 'connected' ? 'AI Connection Active' : 'AI Service Unavailable'}
                    </div>
                    <p className="text-slate-300">{testResult.message}</p>
                    {testResult.latencyMs && (
                      <div className="text-[11px] text-emerald-400">
                        Response Latency: {testResult.latencyMs}ms
                      </div>
                    )}
                    {testResult.availableModels && testResult.availableModels.length > 0 && (
                      <div className="mt-2 text-[11px] text-slate-300">
                        <span className="font-medium text-slate-200">Loaded Models: </span>
                        {testResult.availableModels.slice(0, 3).join(', ')}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Provider Selection */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  Select AI Provider
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setProvider('local');
                      if (model === 'gemini-3.8-flash') setModel('local-model');
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                      provider === 'local'
                        ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-sm'
                        : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm flex items-center gap-1.5 text-slate-100">
                        <Server className="w-4 h-4 text-cyan-400" />
                        Local AI Server
                      </span>
                      {provider === 'local' && (
                        <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      LM Studio, Ollama, LocalAI (OpenAI-compatible) on localhost. Free & private.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setProvider('gemini');
                      if (
                        model === 'local-model' ||
                        model === 'gemini-flash-latest' ||
                        model === 'gemini-3.8-flash' ||
                        model === 'gemini-2.5-flash'
                      ) {
                        setModel('gemini-4-hydrogen');
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                      provider === 'gemini'
                        ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-sm'
                        : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-sm flex items-center gap-1.5 text-slate-100">
                        <Sparkles className="w-4 h-4 text-indigo-400" />
                        Gemini Cloud AI
                      </span>
                      {provider === 'gemini' && (
                        <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Built-in cloud provider. Instant zero-setup in AI Studio with fast generation.
                    </p>
                  </button>
                </div>
              </div>

              {/* Endpoint inputs for Local AI */}
              {provider === 'local' ? (
                <div className="space-y-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                       Endpoint Base URL (OpenAI-compatible v1)
                    </label>
                    <input
                      type="text"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="http://localhost:1234/v1"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <div className="flex gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBaseUrl('http://localhost:1234/v1');
                          setModel('local-model');
                        }}
                        className="text-[11px] text-cyan-400 hover:underline"
                      >
                        LM Studio (port 1234)
                      </button>
                      <span className="text-slate-600">•</span>
                      <button
                        type="button"
                        onClick={() => {
                          setBaseUrl('http://localhost:11434/v1');
                          setModel('llama3.2');
                        }}
                        className="text-[11px] text-cyan-400 hover:underline"
                      >
                        Ollama (port 11434)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Model Identifier
                    </label>
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="local-model or e.g. mistral-7b-instruct"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      In LM Studio, any loaded model accepts <code className="text-slate-300">local-model</code>.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      API Key (Optional for local server)
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="Not required for standard local setups"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4 bg-slate-950/40 p-4 rounded-xl border border-slate-800">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-300">
                        Gemini Model
                      </label>
                      <span className="text-[11px] text-emerald-400 font-medium">
                        gemini-4-hydrogen (Active &amp; Fast)
                      </span>
                    </div>
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="gemini-4-hydrogen"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <div className="flex flex-wrap gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => setModel('gemini-4-hydrogen')}
                        className={`text-[11px] px-2.5 py-1 rounded-md border transition-all ${
                          model === 'gemini-4-hydrogen'
                            ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-semibold'
                            : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        gemini-4-hydrogen (Recommended)
                      </button>
                      <button
                        type="button"
                        onClick={() => setModel('gemini-3.1-flash-lite')}
                        className={`text-[11px] px-2.5 py-1 rounded-md border transition-all ${
                          model === 'gemini-3.1-flash-lite'
                            ? 'bg-indigo-600/30 border-indigo-500 text-indigo-300 font-semibold'
                            : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        gemini-3.1-flash-lite (Fast Lite)
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Gemini API Key (Pre-configured in AI Studio)
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="Leave empty to use GEMINI_API_KEY from environment"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 font-mono"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Injected automatically from AI Studio runtime environment.
                    </p>
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={isLoading}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  Test Connection
                </button>

                <div className="flex items-center gap-3">
                  {saveSuccess && (
                    <span className="text-xs text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Saved & Verified!
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isSaving ? 'Saving...' : 'Save Configuration'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            /* Setup Guide Tab */
            <div className="space-y-4 text-xs text-slate-300 leading-relaxed">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <h4 className="font-semibold text-sm text-indigo-300 mb-2 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-cyan-400" />
                  Running Intervex with LM Studio (Recommended on Windows / Mac)
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Download and launch <strong className="text-white">LM Studio</strong> (from lmstudio.ai).</li>
                  <li>Search and download any instruction model (e.g., <code className="text-cyan-300">Llama-3.2-3B-Instruct</code> or <code className="text-cyan-300">Mistral-7B-Instruct</code>).</li>
                  <li>Click the <strong className="text-white">Local Server</strong> icon (double arrow or server tab) on the left panel.</li>
                  <li>Select your downloaded model from the top dropdown.</li>
                  <li>Click <strong className="text-white">Start Server</strong>. The default port is <code className="text-indigo-300">1234</code>.</li>
                  <li>Verify Intervex endpoint is set to <code className="text-indigo-300">http://localhost:1234/v1</code> and click <em>Test Connection</em>!</li>
                </ol>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <h4 className="font-semibold text-sm text-indigo-300 mb-2 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-cyan-400" />
                  Running with Ollama
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300">
                  <li>Install Ollama from <code className="text-slate-300">ollama.com</code>.</li>
                  <li>Open Terminal/Command Prompt and run: <code className="bg-slate-900 px-2 py-0.5 rounded text-cyan-300">ollama run llama3.2</code></li>
                  <li>In Intervex settings, set Base URL to <code className="text-indigo-300">http://localhost:11434/v1</code> and Model to <code className="text-cyan-300">llama3.2</code>.</li>
                </ol>
              </div>

              <div className="p-4 rounded-xl bg-indigo-950/20 border border-indigo-500/20">
                <p className="text-slate-300">
                  <strong className="text-indigo-400">Previewing in AI Studio:</strong> Because AI Studio runs inside a cloud container, your machine's <code className="text-slate-200">localhost:1234</code> is not directly visible without a tunnel. Simply select the <strong>Gemini Cloud AI</strong> tab above to test full live interviews right in the browser!
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
