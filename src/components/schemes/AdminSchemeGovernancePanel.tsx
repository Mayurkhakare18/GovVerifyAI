/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  History,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  MonitoredSourceItem,
  MonitoringJobItem,
  SchemeChangeLogItem,
  SchemeItem,
  SchemeVerificationStatus,
  schemeApi,
} from '../../services/api/schemes';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useRouter } from '../../contexts/RouterContext';

export const AdminSchemeGovernancePanel: React.FC = () => {
  const { t } = useLanguage();
  const { token, profile, isAuthenticated } = useAuth();
  const { navigate } = useRouter();

  const isAdmin = isAuthenticated && profile?.role === 'admin';

  const [queueFilter, setQueueFilter] = useState<SchemeVerificationStatus | 'ALL'>('ALL');
  const [schemes, setSchemes] = useState<SchemeItem[]>([]);
  const [jobs, setJobs] = useState<MonitoringJobItem[]>([]);
  const [sources, setSources] = useState<MonitoredSourceItem[]>([]);
  const [changeLogs, setChangeLogs] = useState<SchemeChangeLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMonitorRunning, setIsMonitorRunning] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBenefits, setEditBenefits] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const loadGovernanceData = useCallback(async () => {
    if (!token || !isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setActionError(null);
    try {
      const [schemeList, monitorReport] = await Promise.all([
        schemeApi.getAdminSchemes(token, queueFilter),
        schemeApi.adminGetMonitorJobs(token),
      ]);
      setSchemes(schemeList);
      setJobs(monitorReport.jobs);
      setSources(monitorReport.monitoredSources);
      setChangeLogs(monitorReport.recentChanges);
    } catch (err: any) {
      setActionError(err.message || 'Unable to load governance queue.');
    } finally {
      setIsLoading(false);
    }
  }, [token, isAdmin, queueFilter]);

  useEffect(() => {
    loadGovernanceData();
  }, [loadGovernanceData]);

  const handleGovernanceAction = async (
    schemeId: string,
    action: 'APPROVE' | 'REJECT' | 'MARK_OUTDATED' | 'EDIT'
  ) => {
    if (!token) return;
    setActionError(null);
    try {
      await schemeApi.adminUpdateScheme(schemeId, token, {
        action,
        reason: reviewReason.trim() || undefined,
        patch:
          action === 'EDIT'
            ? {
                schemeName: editTitle.trim(),
                benefits: editBenefits.trim(),
              }
            : undefined,
      });
      setEditingId(null);
      setReviewReason('');
      await loadGovernanceData();
    } catch (err: any) {
      setActionError(err.message || 'Governance update failed.');
    }
  };

  const handleTriggerMonitor = async () => {
    if (!token) return;
    setIsMonitorRunning(true);
    setActionError(null);
    try {
      await schemeApi.adminTriggerMonitor(token, 'ALL');
      await loadGovernanceData();
    } catch (err: any) {
      setActionError(err.message || 'Monitoring scan failed.');
    } finally {
      setIsMonitorRunning(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white border border-rose-200 rounded-3xl p-8 text-center space-y-4 shadow-2xs">
          <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="text-xl font-bold text-brand-navy">{t('schemesPortal.accessDeniedTitle')}</h1>
          <p className="text-sm text-brand-slate">{t('schemesPortal.accessDeniedDesc')}</p>
          <button
            type="button"
            onClick={() => navigate('/schemes')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-blue text-white text-xs sm:text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('schemesPortal.backToSchemes')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-brand-border pb-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/schemes')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-blue hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('schemesPortal.backToSchemes')}</span>
          </button>
          <h1 className="text-2xl font-extrabold text-brand-navy">{t('schemesPortal.adminTitle')}</h1>
          <p className="text-xs sm:text-sm text-brand-slate">{t('schemesPortal.adminSubtitle')}</p>
        </div>

        <button
          type="button"
          disabled={isMonitorRunning}
          onClick={handleTriggerMonitor}
          className="px-4 py-2.5 rounded-xl bg-brand-blue hover:bg-brand-blue-hover text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer shrink-0"
        >
          {isMonitorRunning ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4" />
          )}
          <span>
            {isMonitorRunning
              ? t('schemesPortal.monitoringRunning')
              : t('schemesPortal.triggerMonitorBtn')}
          </span>
        </button>
      </div>

      {actionError && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 font-medium">
          {actionError}
        </div>
      )}

      {/* Governance Queue Filter & Reason Input */}
      <div className="bg-white border border-brand-border rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'ALL', label: t('schemesPortal.queueAll') },
              { key: 'DISCOVERED', label: t('schemesPortal.queueDiscovered') },
              { key: 'UNDER_REVIEW', label: t('schemesPortal.queueUnderReview') },
              { key: 'VERIFIED', label: t('schemesPortal.queueVerified') },
              { key: 'OUTDATED', label: t('schemesPortal.queueOutdated') },
              { key: 'REJECTED', label: t('schemesPortal.queueRejected') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setQueueFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                queueFilter === tab.key
                  ? 'bg-brand-navy text-white'
                  : 'bg-slate-100 text-brand-slate hover:text-brand-navy'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={reviewReason}
          onChange={(e) => setReviewReason(e.target.value)}
          placeholder={t('schemesPortal.reasonPlaceholder')}
          aria-label={t('schemesPortal.reasonPlaceholder')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-brand-border text-xs sm:text-sm text-brand-navy bg-slate-50 focus:bg-white outline-none focus:border-brand-blue"
        />
      </div>

      {/* Scheme Moderation Queue */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-brand-slate gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-brand-blue" />
          <span>{t('common.loading')}</span>
        </div>
      ) : schemes.length === 0 ? (
        <div className="bg-white border border-brand-border rounded-2xl p-10 text-center text-sm text-brand-slate">
          {t('schemesPortal.noPendingItems')}
        </div>
      ) : (
        <div className="space-y-4">
          {schemes.map((s) => {
            const isEditing = editingId === s.id;
            return (
              <div
                key={s.id}
                className="bg-white border border-brand-border rounded-2xl p-5 space-y-4 shadow-2xs"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-brand-navy font-bold border border-slate-200">
                        {s.verificationStatus || 'VERIFIED'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-brand-softblue text-brand-blue font-semibold">
                        {s.jurisdiction} {s.state ? `• ${s.state}` : ''}
                      </span>
                      <a
                        href={s.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-brand-blue font-semibold hover:underline"
                      >
                        <span>{s.officialUrl}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2.5 pt-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-brand-border text-sm font-bold text-brand-navy"
                        />
                        <textarea
                          rows={3}
                          value={editBenefits}
                          onChange={(e) => setEditBenefits(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-brand-border text-xs text-brand-navy"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleGovernanceAction(s.id, 'EDIT')}
                            className="px-3.5 py-1.5 rounded-lg bg-brand-blue text-white text-xs font-bold cursor-pointer"
                          >
                            {t('schemesPortal.saveChangesBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3.5 py-1.5 rounded-lg bg-slate-100 text-brand-navy text-xs font-bold cursor-pointer"
                          >
                            {t('schemesPortal.cancelBtn')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h2 className="text-base font-bold text-brand-navy">{s.schemeName}</h2>
                        <p className="text-xs text-brand-slate leading-relaxed">{s.benefits}</p>
                      </>
                    )}
                  </div>

                  {/* Governance Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleGovernanceAction(s.id, 'APPROVE')}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('schemesPortal.approveBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(s.id);
                        setEditTitle(s.schemeName);
                        setEditBenefits(s.benefits);
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-brand-border hover:border-brand-blue text-brand-navy text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('schemesPortal.editBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGovernanceAction(s.id, 'MARK_OUTDATED')}
                      className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{t('schemesPortal.markOutdatedBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGovernanceAction(s.id, 'REJECT')}
                      className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{t('schemesPortal.rejectBtn')}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Monitoring Jobs & Change Logs Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <Clock className="w-4 h-4 text-brand-blue" />
            <h2>{t('schemesPortal.jobsTitle')}</h2>
          </div>
          <div className="space-y-2.5 text-xs">
            {jobs.map((job) => (
              <div key={job.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-brand-navy">{job.sourceName}</div>
                  <div className="text-brand-slate-light">
                    {new Date(job.startedAt).toLocaleString()} • +{job.schemesDiscovered} / ~{job.schemesUpdated}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold text-brand-navy">
                  {job.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <History className="w-4 h-4 text-brand-blue" />
            <h2>{t('schemesPortal.changesTitle')}</h2>
          </div>
          <div className="space-y-2.5 text-xs">
            {changeLogs.map((log) => (
              <div key={log.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-brand-navy">{log.changeType}</span>
                  <span className="text-brand-slate-light">{new Date(log.detectedAt).toLocaleString()}</span>
                </div>
                <div className="text-brand-slate mt-1">{log.summary}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monitored Sources Reference */}
      <div className="bg-white border border-brand-border rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-navy">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h2>{t('schemesPortal.sourcesMonitoredTitle')}</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {sources.map((src) => (
            <div key={src.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-brand-navy">{src.name}</div>
                <div className="text-brand-slate-light">{src.domain}</div>
              </div>
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold text-brand-blue">
                {src.frequency}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
