/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Phase 9: Voice Conversation Panel Component
 * Displays multi-turn conversational messages with voice playback,
 * interactive scheme cards, single-question progressive eligibility flow,
 * application roadmaps, and factual claim verification verdicts.
 */

import React, { useRef, useEffect, useState } from 'react';
import {
  User,
  Bot,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  FileText,
  Compass,
  ArrowRight,
  Shield,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Calendar,
  Building2,
  Scale,
  ListOrdered,
} from 'lucide-react';
import { SupportedLanguage } from '../../i18n';
import { useLanguage } from '../../contexts/LanguageContext';
import { VoiceResponsePlayer } from './VoiceResponsePlayer';
import { VoiceAssistantResponse, VoiceChatMessage } from '../../services/api/types';

export interface ExtendedVoiceMessage extends VoiceChatMessage {
  assistantResponse?: VoiceAssistantResponse;
}

interface VoiceConversationPanelProps {
  messages: ExtendedVoiceMessage[];
  language: SupportedLanguage;
  isLoading?: boolean;
  onSelectOption?: (optionText: string) => void;
  onSelectSchemeAction?: (schemeId: string, action: 'eligibility' | 'roadmap', schemeName?: string) => void;
  onClearConversation?: () => void;
  onSpeakingChange?: (isSpeaking: boolean) => void;
  className?: string;
}

export const VoiceConversationPanel: React.FC<VoiceConversationPanelProps> = ({
  messages,
  language,
  isLoading = false,
  onSelectOption,
  onSelectSchemeAction,
  onClearConversation,
  onSpeakingChange,
  className = '',
}) => {
  const { t } = useLanguage();
  const bottomRef = useRef<HTMLDivElement>(null);
  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({});
  const [expandedRoadmaps, setExpandedRoadmaps] = useState<Record<string, boolean>>({});

  const toggleDocSection = (key: string) => {
    setExpandedDocs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleRoadmapSection = (key: string) => {
    setExpandedRoadmaps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Auto-scroll on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  return (
    <div className={`flex flex-col h-full overflow-hidden ${className}`}>
      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        {messages.length === 0 && (
          <div className="py-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-softblue text-brand-blue flex items-center justify-center mx-auto shadow-xs">
              <Bot className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-brand-navy">
                {t('voice.title')}
              </h3>
              <p className="text-xs text-brand-slate max-w-sm mx-auto leading-relaxed">
                {t('voice.subtitle')}
              </p>
            </div>
          </div>
        )}

        {messages.map((msg, index) => {
          const isUser = msg.role === 'user';
          const assistantResponse = msg.assistantResponse;
          const payload = msg.assistantResponse?.actionPayload;
          const citations = msg.assistantResponse?.citations;

          return (
            <div
              key={msg.id || index}
              className={`flex gap-3 animate-in fade-in duration-150 ${
                isUser ? 'justify-end' : 'justify-start'
              }`}
            >
              {/* Avatar */}
              {!isUser && (
                <div className="w-8 h-8 rounded-xl bg-brand-navy text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              {/* Message Bubble Container */}
              <div className={`space-y-2 max-w-[88%] sm:max-w-[80%] ${isUser ? 'items-end' : 'items-start'}`}>
                {/* Main Bubble */}
                <div
                  className={`p-3.5 sm:p-4 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                    isUser
                      ? 'bg-brand-blue text-white rounded-br-xs shadow-xs font-medium'
                      : 'bg-white text-brand-navy border border-brand-border rounded-bl-xs shadow-xs'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {/* Visible Insufficient Evidence / Retrieval Warning Banner */}
                  {!isUser && (assistantResponse?.insufficientEvidence || assistantResponse?.retrievalWarning) && (
                    <div className="mt-2.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        {assistantResponse?.retrievalWarning ||
                          (language === 'mr'
                            ? 'या प्रश्नासाठी पुरेसे अधिकृत सरकारी पुरावे उपलब्ध होऊ शकले नाहीत.'
                            : language === 'hi'
                            ? 'इस प्रश्न के लिए पर्याप्त आधिकारिक सरकारी प्रमाण उपलब्ध नहीं हो सका।'
                            : 'Insufficient verified government evidence was found to fully confirm this request.')}
                      </span>
                    </div>
                  )}

                  {/* Explicit Retrieval Timestamp */}
                  {!isUser && assistantResponse?.retrievedAt && (
                    <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      <span>
                        {language === 'mr'
                          ? 'माहिती संकलित:'
                          : language === 'hi'
                          ? 'जानकारी प्राप्त:'
                          : 'Information retrieved on:'}{' '}
                        {new Date(assistantResponse.retrievedAt).toLocaleString()}
                        {assistantResponse.isCached ? ' (Cached reference)' : ''}
                      </span>
                    </div>
                  )}

                  {/* Audio Player for Assistant Messages */}
                  {!isUser && msg.assistantResponse?.spokenText && (
                    <div className="pt-2 mt-2 border-t border-brand-border/40">
                      <VoiceResponsePlayer
                        textToSpeak={msg.assistantResponse.spokenText}
                        language={msg.assistantResponse.language || language}
                        autoPlay={index === messages.length - 1}
                        onSpeakingChange={onSpeakingChange}
                      />
                    </div>
                  )}
                </div>

                {/* ACTION PAYLOAD: Discovered Schemes */}
                {!isUser && payload?.schemes && payload.schemes.length > 0 && (
                  <div className="space-y-2 pt-1 w-full">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-brand-slate flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-brand-blue" />
                      <span>{t('voiceExtra.sovereignSchemes')}</span>
                    </div>

                    <div className="space-y-2">
                      {payload.schemes.map((scheme: any) => (
                        <div
                          key={scheme.id}
                          className="p-3 rounded-xl border border-brand-border bg-white shadow-2xs space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-1.5">
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-brand-navy">
                                {scheme.schemeName}
                              </h4>
                              {scheme.shortName && (
                                <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold bg-brand-softblue text-brand-blue">
                                  {scheme.shortName}
                                </span>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-brand-bg-subtle text-brand-slate border border-brand-border/60">
                              {scheme.jurisdiction}
                            </span>
                          </div>

                          <p className="text-xs text-brand-slate leading-relaxed">
                            {scheme.benefits}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {onSelectSchemeAction && (
                              <button
                                type="button"
                                onClick={() => onSelectSchemeAction(scheme.id, 'eligibility', scheme.schemeName || scheme.shortName)}
                                className="px-3 py-1 rounded-lg bg-brand-blue hover:bg-brand-blue-hover text-white text-[11px] font-bold transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                              >
                                <span>{t('schemes.checkEligibility')}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}

                            {onSelectSchemeAction && (
                              <button
                                type="button"
                                onClick={() => onSelectSchemeAction(scheme.id, 'roadmap', scheme.schemeName || scheme.shortName)}
                                className="px-3 py-1 rounded-lg bg-brand-softblue hover:bg-brand-softblue-border text-brand-blue text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                {t('guidance.tabRoadmap')}
                              </button>
                            )}

                            {scheme.officialUrl && (
                              <a
                                href={scheme.officialUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] text-brand-slate hover:text-brand-navy flex items-center gap-0.5 underline font-medium ml-auto"
                              >
                                <span>{t('voiceExtra.officialPortal')}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ACTION PAYLOAD: Progressive Eligibility Single Question */}
                {!isUser && payload?.eligibilityStep && !payload.eligibilityStep.isComplete && (
                  <div className="p-3.5 rounded-xl border border-brand-blue/30 bg-brand-softblue/30 space-y-2.5 w-full">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-brand-blue uppercase tracking-wide">
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>{t('voiceExtra.statutoryQuestion')}</span>
                    </div>

                    <p className="text-xs sm:text-sm font-semibold text-brand-navy">
                      {payload.eligibilityStep.question}
                    </p>

                    <p className="text-[11px] text-brand-slate italic">
                      {payload.eligibilityStep.rationale}
                    </p>

                    {payload.eligibilityStep.options && onSelectOption && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {payload.eligibilityStep.options.map((opt: string, i: number) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => onSelectOption(opt)}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-brand-softblue text-brand-navy text-xs font-semibold border border-brand-border shadow-2xs transition-colors cursor-pointer"
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ACTION PAYLOAD: Completed Eligibility Assessment */}
                {!isUser && payload?.eligibilityStep?.isComplete && payload.eligibilityStep.finalAssessment && (
                  <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50/70 space-y-2 w-full">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-brand-navy flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>{t('voiceExtra.assessmentComplete')}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-600 text-white">
                        {payload.eligibilityStep.finalAssessment.overallStatus}
                      </span>
                    </div>

                    <p className="text-xs text-brand-slate leading-relaxed">
                      {payload.eligibilityStep.finalAssessment.summaryExplanation}
                    </p>
                  </div>
                )}

                {/* 1. VERIFICATION FINDING (Where applicable - never forced on informational queries) */}
                {!isUser && (assistantResponse?.verificationFinding?.isApplicable || payload?.verdict) && (
                  <div className="p-3.5 rounded-xl border border-brand-border bg-white shadow-2xs space-y-2 w-full">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-brand-navy flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-brand-blue" />
                        <span>{t('voiceExtra.sovereignAudit')}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {assistantResponse?.verificationFinding?.confidence !== undefined && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                            {assistantResponse.verificationFinding.confidence}% {t('dashboard.confidence')}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                            (assistantResponse?.verificationFinding?.verdict || payload?.verdict?.verdict) === 'SUPPORTED'
                              ? 'bg-emerald-600 text-white'
                              : (assistantResponse?.verificationFinding?.verdict || payload?.verdict?.verdict) === 'PARTIALLY_SUPPORTED'
                              ? 'bg-amber-500 text-white'
                              : (assistantResponse?.verificationFinding?.verdict || payload?.verdict?.verdict) === 'CONTRADICTED'
                              ? 'bg-red-600 text-white'
                              : 'bg-slate-500 text-white'
                          }`}
                        >
                          {assistantResponse?.verificationFinding?.verdict || payload?.verdict?.verdict}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-brand-slate leading-relaxed">
                      {assistantResponse?.verificationFinding?.summary || payload?.verdict?.explanation}
                    </p>
                  </div>
                )}

                {/* 2. RELATED OFFICIAL DOCUMENTS (Retrieved via Tavily sovereign discovery) */}
                {!isUser && assistantResponse?.documents && assistantResponse.documents.length > 0 && (
                  <div className="rounded-xl border border-brand-border bg-white shadow-2xs overflow-hidden w-full">
                    <button
                      type="button"
                      onClick={() => toggleDocSection(msg.id || String(index))}
                      className="w-full px-3.5 py-2.5 bg-brand-bg-subtle/70 hover:bg-brand-bg-subtle flex items-center justify-between text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-brand-blue" />
                        <span className="text-xs font-bold text-brand-navy">
                          {t('dashboard.officialSourcesTitle')} ({assistantResponse.documents.length})
                        </span>
                      </div>
                      {expandedDocs[msg.id || String(index)] === false ? (
                        <ChevronDown className="w-3.5 h-3.5 text-brand-slate" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5 text-brand-slate" />
                      )}
                    </button>

                    {expandedDocs[msg.id || String(index)] !== false && (
                      <div className="p-3 space-y-2.5 border-t border-brand-border/60">
                        {assistantResponse.documents.map((doc, docIdx) => (
                          <div key={docIdx} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h5 className="text-xs font-bold text-brand-navy leading-snug">
                                {doc.title}
                              </h5>
                              <div className="flex items-center gap-1 shrink-0">
                                {(doc.sourceLabel || doc.classification) && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-blue-100 text-blue-800">
                                    {doc.sourceLabel || doc.classification}
                                  </span>
                                )}
                                {doc.isPdf && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-purple-100 text-purple-800">
                                    PDF
                                  </span>
                                )}
                                {doc.linkStatus === 'VERIFIED_WORKING' || doc.linkStatus === 'REDIRECTED_WORKING' ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800">
                                    Verified Live
                                  </span>
                                ) : doc.linkStatus === 'UNAVAILABLE' || doc.linkStatus === 'SOFT_ERROR' ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-rose-100 text-rose-800">
                                    Unavailable
                                  </span>
                                ) : doc.linkStatus === 'BOT_PROTECTED' ? (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800">
                                    Browser Check
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            {doc.linkWarning && (
                              <div className="text-[10px] text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200">
                                {doc.linkWarning}
                              </div>
                            )}

                            {doc.freshnessNote && (
                              <div className="text-[10px] text-slate-600 italic">
                                {doc.freshnessNote}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-brand-slate">
                              <span className="flex items-center gap-1">
                                <Building2 className="w-3 h-3 text-slate-400" />
                                <span>{doc.department}</span>
                              </span>
                              {doc.date && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3 h-3 text-slate-400" />
                                  <span>{doc.date}</span>
                                </span>
                              )}
                            </div>

                            {doc.passage && (
                              <blockquote className="p-2 text-[11px] text-slate-700 bg-white rounded border-l-2 border-brand-blue italic leading-relaxed">
                                "{doc.passage}"
                              </blockquote>
                            )}

                            <div className="flex items-center justify-between pt-0.5 text-[11px]">
                              <span className="text-slate-500 italic text-[10px]">
                                {doc.relevance}
                              </span>
                              <a
                                href={doc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-brand-blue hover:text-brand-navy font-semibold flex items-center gap-1 hover:underline ml-2 shrink-0"
                              >
                                <span>{doc.domain}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. EVIDENCE SUMMARY (Supporting, Contradicting, Limitations, Meaning) */}
                {!isUser && assistantResponse?.evidenceSummary && (
                  <div className="p-3 rounded-xl border border-brand-border/80 bg-slate-50/70 space-y-2 w-full text-xs">
                    <span className="font-bold text-brand-navy flex items-center gap-1.5 text-[11px] uppercase tracking-wider">
                      <Scale className="w-3.5 h-3.5 text-brand-blue" />
                      <span>{t('dashboard.evidenceSummary')}</span>
                    </span>

                    {assistantResponse.evidenceSummary.supportingPoints.length > 0 && (
                      <div className="space-y-1">
                        {assistantResponse.evidenceSummary.supportingPoints.map((pt, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px] text-emerald-900">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{pt}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {assistantResponse.evidenceSummary.contradictingPoints.length > 0 && (
                      <div className="space-y-1">
                        {assistantResponse.evidenceSummary.contradictingPoints.map((pt, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-[11px] text-red-900">
                            <XCircle className="w-3 h-3 text-red-600 shrink-0 mt-0.5" />
                            <span>{pt}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {assistantResponse.evidenceSummary.missingEvidence && (
                      <div className="flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-50 p-1.5 rounded">
                        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0 mt-0.5" />
                        <span><strong>{t('dashboard.missingEvidence')}:</strong> {assistantResponse.evidenceSummary.missingEvidence}</span>
                      </div>
                    )}

                    <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-200 flex items-center justify-between">
                      <span>{assistantResponse.evidenceSummary.confidenceMeaning}</span>
                    </div>
                  </div>
                )}

                {/* 4. PRACTICAL STEP-BY-STEP ROADMAP */}
                {!isUser && assistantResponse?.roadmap && (
                  <div className="rounded-xl border border-indigo-200 bg-white shadow-2xs overflow-hidden w-full">
                    <button
                      type="button"
                      onClick={() => toggleRoadmapSection(msg.id || String(index))}
                      className="w-full px-3.5 py-2.5 bg-gradient-to-r from-indigo-50 to-blue-50 flex items-center justify-between text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <ListOrdered className="w-3.5 h-3.5 text-indigo-700" />
                        <span className="text-xs font-bold text-indigo-950">
                          {assistantResponse.roadmap.title}
                        </span>
                      </div>
                      {expandedRoadmaps[msg.id || String(index)] === false ? (
                        <ChevronDown className="w-3.5 h-3.5 text-indigo-700" />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5 text-indigo-700" />
                      )}
                    </button>

                    {expandedRoadmaps[msg.id || String(index)] !== false && (
                      <div className="p-3.5 space-y-3 border-t border-indigo-100">
                        {/* Steps */}
                        <div className="space-y-2">
                          {assistantResponse.roadmap.steps.map((st) => (
                            <div key={st.stepNumber} className="flex items-start gap-2.5 text-xs">
                              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center shrink-0 text-[10px] mt-0.5 shadow-2xs">
                                {st.stepNumber}
                              </span>
                              <div className="flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-slate-900">{st.title}</span>
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                                      st.isVerifiedSpecific
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {st.isVerifiedSpecific ? t('guidance.verifiedPortal') : t('guidance.generalGuidance')}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                  {st.description}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Checklist */}
                        {assistantResponse.roadmap.checklist && assistantResponse.roadmap.checklist.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1.5">
                            <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider block">
                              {t('guidance.tabChecklist')}:
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {assistantResponse.roadmap.checklist.map((chk, i) => (
                                <div key={i} className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between">
                                  <span className="font-medium text-slate-800 truncate">{chk.documentName}</span>
                                  <span className="text-[9px] text-slate-500 shrink-0 ml-1">({chk.authority})</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Portal Link */}
                        {assistantResponse.roadmap.officialPortalUrl && (
                          <div className="pt-1 flex justify-end">
                            <a
                              href={assistantResponse.roadmap.officialPortalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition-colors"
                            >
                              <span>{t('guidance.openPortal')}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Official Sovereign Citations */}
                {!isUser && citations && citations.length > 0 && (
                  <div className="p-2.5 rounded-lg border border-brand-border/60 bg-brand-bg-subtle/50 text-[11px] text-brand-slate space-y-1 w-full">
                    <div className="font-bold text-brand-navy flex items-center gap-1 text-[10px] uppercase tracking-wider">
                      <Shield className="w-3 h-3 text-brand-blue" />
                      <span>{t('voiceExtra.verifiedSources')}</span>
                    </div>
                    {citations.map((c: any, i: number) => (
                      <div key={i} className="flex items-center gap-1.5 truncate">
                        <span className="font-mono text-brand-blue font-bold">[{i + 1}]</span>
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline text-brand-navy truncate flex items-center gap-1"
                        >
                          <span className="truncate">{c.title || c.authority}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* User Avatar */}
              {isUser && (
                <div className="w-8 h-8 rounded-xl bg-brand-softblue text-brand-blue flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex gap-3 justify-start animate-in fade-in duration-150">
            <div className="w-8 h-8 rounded-xl bg-brand-navy text-white flex items-center justify-center shrink-0 mt-0.5">
              <Bot className="w-4 h-4" />
            </div>
            <div className="p-3.5 rounded-2xl bg-white border border-brand-border rounded-bl-xs shadow-xs text-xs text-brand-slate flex items-center gap-2">
              <span className="flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-blue animate-bounce [animation-delay:-0.3s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-brand-blue animate-bounce [animation-delay:-0.15s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-brand-blue animate-bounce" />
              </span>
              <span>{t('voice.processing')}</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Conversation Toolbar */}
      {messages.length > 0 && onClearConversation && (
        <div className="px-4 py-2 border-t border-brand-border/60 bg-brand-bg-subtle/40 flex justify-end">
          <button
            type="button"
            onClick={onClearConversation}
            className="text-[11px] font-semibold text-brand-slate hover:text-brand-navy transition-colors flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t('voiceExtra.resetAssistant')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
