import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export function NotificationsPage() {
  const { activeOrganizationId } = useAuth();
  const { formatDate } = useLanguage();
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationRow[] }>('/notifications');
      setItems(res.notifications);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (n: NotificationRow) => {
    if (!n.is_read) {
      await apiFetch(`/notifications/${n.id}/read`, { method: 'PATCH' });
    }
    if (n.link) {
      navigate(n.link);
    } else {
      load();
    }
  };

  const markAll = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Bell className="h-6 w-6 text-emerald-400" />
            <span>Notification Center</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Proactive Forgotten Knowledge alerts, conflict notifications, and team events
          </p>
        </div>

        <button
          type="button"
          onClick={markAll}
          className="px-3.5 py-2 rounded-lg bg-zinc-950 border border-emerald-900/60 text-xs text-emerald-300 flex items-center gap-1.5"
        >
          <CheckCheck className="h-4 w-4" />
          Mark All Read
        </button>
      </div>

      {loading ? (
        <div className="text-xs text-slate-400">Loading notifications...</div>
      ) : items.length === 0 ? (
        <div className="echo-surface rounded-2xl p-8 text-center text-xs text-slate-400">
          You have no notifications yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n)}
              className={`w-full text-left echo-surface rounded-xl p-4 flex items-start justify-between gap-4 border transition-colors ${
                n.is_read ? 'opacity-70' : 'border-emerald-500/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    {n.type}
                  </span>
                  {!n.is_read && (
                    <span className="h-2 w-2 rounded-full bg-emerald-400" aria-label="Unread" />
                  )}
                </div>
                <div className="text-sm font-semibold text-white">{n.title}</div>
                <div className="text-xs text-slate-300">{n.message}</div>
              </div>
              <span className="text-[11px] text-slate-500 shrink-0">
                {formatDate(n.created_at)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

