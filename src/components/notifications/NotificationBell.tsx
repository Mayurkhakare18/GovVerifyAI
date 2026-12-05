/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCheck,
  Clock,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  CitizenNotificationItem,
  NotificationCategoryType,
  notificationsApi,
  subscribeNotificationSync,
} from '../../services/api/notifications';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useRouter } from '../../contexts/RouterContext';

interface NotificationBellProps {
  className?: string;
}

const CATEGORY_KEY_MAP: Record<NotificationCategoryType, string> = {
  NEW_SCHEME: 'notifications.catNewScheme',
  SCHEME_UPDATE: 'notifications.catSchemeUpdate',
  ELIGIBILITY_CHANGE: 'notifications.catEligibilityChange',
  BENEFIT_CHANGE: 'notifications.catBenefitChange',
  DEADLINE_UPDATE: 'notifications.catDeadlineUpdate',
  DOCUMENT_CHANGE: 'notifications.catDocumentChange',
  GOVERNMENT_NOTIFICATION: 'notifications.catGovernmentNotice',
};

export const NotificationBell: React.FC<NotificationBellProps> = ({ className = '' }) => {
  const { isAuthenticated, token } = useAuth();
  const { t } = useLanguage();
  const { navigate } = useRouter();

  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentItems, setRecentItems] = useState<CitizenNotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setUnreadCount(0);
      return;
    }
    const count = await notificationsApi.getUnreadCount(token);
    setUnreadCount(count);
  }, [isAuthenticated, token]);

  const loadRecentDropdown = useCallback(async () => {
    if (!isAuthenticated || !token) return;
    setIsLoading(true);
    try {
      const data = await notificationsApi.listNotifications(token, { page: 1, limit: 5 });
      setRecentItems(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Safe silent fallback inside bell dropdown
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    refreshUnreadCount();
    const unsub = subscribeNotificationSync(() => {
      refreshUnreadCount();
    });
    return unsub;
  }, [refreshUnreadCount]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (!isAuthenticated) {
    return null;
  }

  const handleToggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (next) {
      loadRecentDropdown();
    }
  };

  const handleItemClick = async (item: CitizenNotificationItem) => {
    if (!item.isRead && token) {
      try {
        await notificationsApi.markAsRead(token, item.id);
        setRecentItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Non-fatal
      }
    }
    setIsOpen(false);
    navigate(item.actionUrl || '/notifications');
  };

  const handleMarkAllRead = async () => {
    if (!token || unreadCount === 0) return;
    try {
      await notificationsApi.markAllAsRead(token);
      setRecentItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Non-fatal
    }
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-label={t('notifications.bellLabel')}
        title={t('notifications.bellLabel')}
        className="relative p-2 rounded-lg text-[#344054] hover:text-[#182230] hover:bg-[#F2F4F7] border border-[#E4E7EC] bg-white transition-colors focus:outline-none focus:ring-2 focus:ring-[#2457C5] cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <>
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs border border-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          </>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-[#E4E7EC] z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#F2F4F7] flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#182230]">
                {t('notifications.bellLabel')}
              </span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold border border-rose-200">
                  {unreadCount} {t('notifications.unreadLabel')}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-[11px] font-bold text-[#2457C5] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{t('notifications.markAllReadBtn')}</span>
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {isLoading ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#2457C5]" />
                <span>{t('common.loading')}</span>
              </div>
            ) : recentItems.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Sparkles className="w-5 h-5 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-600 leading-relaxed">
                  {t('notifications.noRecentNotifications')}
                </p>
              </div>
            ) : (
              recentItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`p-3.5 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5 ${
                    !item.isRead ? 'bg-blue-50/40' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {!item.isRead && (
                        <span className="w-2 h-2 rounded-full bg-brand-blue shrink-0" />
                      )}
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brand-softblue text-brand-blue truncate">
                        {t((CATEGORY_KEY_MAP[item.notificationType] || 'notifications.catSchemeUpdate') as any)}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0 inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                    </span>
                  </div>

                  <p className="text-xs font-bold text-[#182230] line-clamp-1">{item.title}</p>
                  <p className="text-[11px] text-[#475467] line-clamp-2 leading-relaxed">
                    {item.message}
                  </p>

                  <div className="flex items-center justify-between pt-0.5 text-[10px]">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <ShieldCheck className="w-3 h-3" />
                      <span>{t('notifications.verifiedSourceBadge')}</span>
                    </span>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-brand-blue font-semibold inline-flex items-center gap-0.5 hover:underline"
                      >
                        <span>{t('notifications.viewOfficialSourceBtn')}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer CTA */}
          <div className="p-2.5 border-t border-[#F2F4F7] bg-slate-50">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('/notifications');
              }}
              className="w-full py-2 px-3 rounded-xl bg-brand-navy hover:bg-brand-blue text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>{t('notifications.viewAllBtn')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
