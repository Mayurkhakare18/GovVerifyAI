/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { safeFetchJson } from '../../utils/safeFetch';

export type NotificationCategoryType =
  | 'NEW_SCHEME'
  | 'SCHEME_UPDATE'
  | 'ELIGIBILITY_CHANGE'
  | 'BENEFIT_CHANGE'
  | 'DEADLINE_UPDATE'
  | 'DOCUMENT_CHANGE'
  | 'GOVERNMENT_NOTIFICATION';

export type NotificationFilterTab = 'all' | 'unread' | 'read' | 'new_schemes' | 'scheme_updates';

export interface CitizenNotificationItem {
  id: string;
  userId: string;
  schemeId?: string;
  schemeKey?: string;
  schemeName?: string;
  eventId: string;
  title: string;
  message: string;
  notificationType: NotificationCategoryType;
  sourceUrl?: string;
  sourceTitle?: string;
  verificationStatus: 'VERIFIED' | 'OUTDATED';
  actionUrl: string;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
}

export interface NotificationPreferencesItem {
  userId: string;
  enabled: boolean;
  newSchemeAlerts: boolean;
  schemeUpdateAlerts: boolean;
  eligibilityAlerts: boolean;
  benefitAlerts: boolean;
  deadlineAlerts: boolean;
  documentAlerts: boolean;
  preferredStates: string[];
  preferredCategories: string[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationListResponse {
  success: boolean;
  notifications: CitizenNotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  totalPages: number;
  limit: number;
}

// Lightweight client event listeners so NotificationBell refreshes badge count instantly
const unreadChangeListeners = new Set<() => void>();

export function subscribeNotificationSync(cb: () => void): () => void {
  unreadChangeListeners.add(cb);
  return () => {
    unreadChangeListeners.delete(cb);
  };
}

export function triggerNotificationSync(): void {
  for (const cb of unreadChangeListeners) {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  }
}

class NotificationsApiService {
  public async listNotifications(
    accessToken: string,
    params: {
      filter?: NotificationFilterTab;
      category?: NotificationCategoryType | 'ALL';
      page?: number;
      limit?: number;
    } = {}
  ): Promise<NotificationListResponse> {
    const query = new URLSearchParams();
    if (params.filter) query.set('filter', params.filter);
    if (params.category && params.category !== 'ALL') query.set('category', params.category);
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));

    const res = await safeFetchJson<NotificationListResponse>(
      `/api/v1/notifications?${query.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Failed to load notifications.');
    }
    return res.data;
  }

  public async getUnreadCount(accessToken: string): Promise<number> {
    const res = await safeFetchJson<{ unreadCount: number }>('/api/v1/notifications/unread-count', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok || !res.data) {
      return 0;
    }
    return res.data.unreadCount;
  }

  public async markAsRead(accessToken: string, id: string): Promise<CitizenNotificationItem> {
    const res = await safeFetchJson<{ notification: CitizenNotificationItem }>(
      `/api/v1/notifications/${encodeURIComponent(id)}/read`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok || !res.data?.notification) {
      throw new Error(res.error || 'Failed to mark notification as read.');
    }
    triggerNotificationSync();
    return res.data.notification;
  }

  public async markAllAsRead(accessToken: string): Promise<{ updatedCount: number }> {
    const res = await safeFetchJson<{ updatedCount: number }>('/api/v1/notifications/read-all', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok || !res.data) {
      throw new Error(res.error || 'Failed to mark all notifications as read.');
    }
    triggerNotificationSync();
    return res.data;
  }

  public async deleteNotification(accessToken: string, id: string): Promise<void> {
    const res = await safeFetchJson<{ success: boolean }>(
      `/api/v1/notifications/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) {
      throw new Error(res.error || 'Failed to delete notification.');
    }
    triggerNotificationSync();
  }

  public async getPreferences(accessToken: string): Promise<NotificationPreferencesItem> {
    const res = await safeFetchJson<{ preferences: NotificationPreferencesItem }>(
      '/api/v1/notification-preferences',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok || !res.data?.preferences) {
      throw new Error(res.error || 'Failed to fetch notification preferences.');
    }
    return res.data.preferences;
  }

  public async updatePreferences(
    accessToken: string,
    patch: Partial<{
      enabled: boolean;
      newSchemeAlerts: boolean;
      schemeUpdateAlerts: boolean;
      eligibilityAlerts: boolean;
      benefitAlerts: boolean;
      deadlineAlerts: boolean;
      documentAlerts: boolean;
      preferredStates: string[];
      preferredCategories: string[];
    }>
  ): Promise<NotificationPreferencesItem> {
    const res = await safeFetchJson<{ preferences: NotificationPreferencesItem }>(
      '/api/v1/notification-preferences',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(patch),
      }
    );
    if (!res.ok || !res.data?.preferences) {
      throw new Error(res.error || 'Failed to save notification preferences.');
    }
    return res.data.preferences;
  }
}

export const notificationsApi = new NotificationsApiService();
