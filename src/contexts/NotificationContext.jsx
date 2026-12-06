import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { notificationService } from '../services/notificationService';

const NotificationContext = createContext({ unreadCount: 0, setUnreadCount: () => {}, refresh: () => {} });
const POLL_MS = 60000;

/** Keeps the unread count current: fetched on load, refreshed every minute while the tab is visible, and updated instantly on read actions. */
export function NotificationProvider({ enabled, children }) {
  const [unreadCount, setUnreadCount] = useState(0);

  const refresh = useCallback(async () => {
    try { setUnreadCount((await notificationService.unreadCount()).unreadCount); } catch { /* the badge simply keeps its last value */ }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    refresh();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') refresh(); }, POLL_MS);
    return () => clearInterval(id);
  }, [enabled, refresh]);

  const value = useMemo(() => ({ unreadCount, setUnreadCount, refresh }), [unreadCount, refresh]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export const useNotifications = () => useContext(NotificationContext);
