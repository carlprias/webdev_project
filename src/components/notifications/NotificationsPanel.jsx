import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Button from '../common/Button';
import Pagination from '../common/Pagination';
import { PageLoader } from '../common/Spinner';
import { useNotifications } from '../../contexts/NotificationContext';
import { notificationService } from '../../services/notificationService';
import { parseApiError } from '../../utils/errors';
import { TYPE_LABELS, notificationLink } from '../../utils/notifications';

const when = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function NotificationsPanel({ role }) {
  const { unreadCount, setUnreadCount } = useNotifications();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await notificationService.list({ page, limit: 15, unread: unreadOnly ? 'true' : undefined });
      setData(res);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, unreadOnly, setUnreadCount]);
  useEffect(() => { load(); }, [load]);

  const markRead = async (n) => {
    if (n.isRead) return;
    // Update the screen first so the click feels instant, then confirm with the server.
    setData((d) => d && { ...d, notifications: d.notifications.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) });
    setUnreadCount((c) => Math.max(0, c - 1));
    try { setUnreadCount((await notificationService.markRead(n.id)).unreadCount); } catch (err) { setError(parseApiError(err).message); load(); }
  };

  const markAll = async () => {
    setBusy(true);
    setError('');
    try {
      await notificationService.markAllRead();
      setUnreadCount(0);
      await load();
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head page-head-row">
        <div><h1>Notifications</h1><p>Updates about your {role === 'employer' ? 'postings and applicants' : 'applications and opportunities'}.</p></div>
        <Button variant="secondary" loading={busy} disabled={unreadCount === 0} onClick={markAll}>Mark all as read</Button>
      </div>

      <div className="category-tabs" role="group" aria-label="Filter notifications">
        <button type="button" className={`tab${!unreadOnly ? ' active' : ''}`} aria-pressed={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1); }}>All</button>
        <button type="button" className={`tab${unreadOnly ? ' active' : ''}`} aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1); }}>
          Unread{unreadCount > 0 && <span className="tab-count"> {unreadCount}</span>}
        </button>
      </div>

      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="notification-list" aria-busy={loading}>
          {data.notifications.map((n) => {
            const link = notificationLink(n, role);
            return (
              <article key={n.id} className={`notification${n.isRead ? '' : ' unread'}`} aria-label={`${n.isRead ? '' : 'Unread: '}${n.title}`}>
                <span className="notification-dot" aria-hidden="true" />
                <div className="notification-body">
                  <div className="notification-top">
                    <h2>{n.title}</h2>
                    <span className="chip chip-plain">{TYPE_LABELS[n.type] || 'Update'}</span>
                  </div>
                  <p className="notification-message">{n.message}</p>
                  <div className="notification-foot">
                    <time className="muted" dateTime={n.createdAt}>{when(n.createdAt)}</time>
                    {link && <Link to={link.to} onClick={() => markRead(n)}>{link.label}{n.relatedApplicationReference ? ` (${n.relatedApplicationReference})` : n.relatedJobTitle ? ` (${n.relatedJobTitle})` : ''}</Link>}
                    {!n.isRead && <Button variant="ghost" small onClick={() => markRead(n)}>Mark as read</Button>}
                  </div>
                </div>
              </article>
            );
          })}
          {!data.notifications.length && (
            <div className="empty-state">
              <h2>{unreadOnly ? 'No unread notifications' : 'You have no notifications yet'}</h2>
              <p className="muted">{unreadOnly ? 'You are all caught up.' : role === 'employer' ? 'You will be told here when students apply and when postings close.' : 'You will be told here when your applications change and when openings that suit you are closing soon.'}</p>
            </div>
          )}
          {data.notifications.length > 0 && <Pagination pagination={{ ...data.pagination, page }} onPage={setPage} />}
        </div>
      )}
    </>
  );
}
