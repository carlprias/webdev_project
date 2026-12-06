import { useNotifications } from '../../contexts/NotificationContext';
import { badgeText } from '../../utils/notifications';

export default function NotificationBadge() {
  const { unreadCount } = useNotifications();
  if (!unreadCount) return null;
  return <span className="nav-badge" aria-label={`${unreadCount} unread`}>{badgeText(unreadCount)}</span>;
}
