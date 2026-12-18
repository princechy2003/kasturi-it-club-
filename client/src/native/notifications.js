import { Capacitor } from '@capacitor/core';

/**
 * Native Android helpers for the IT Core member portal.
 * All functions are no-ops in a normal web browser.
 */
const SEEN_KEY = 'itcore_seen_announcement_id';
const CHANNEL_ID = 'itcore_announcements';
const API_BASE = window.location.pathname.startsWith('/portal') ? '/api/portal' : '/api';

function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function getPlugins() {
  if (!isNative()) return {};
  const plugins = window.Capacitor?.Plugins || {};
  return plugins;
}

export async function initNativeNotifications() {
  if (!isNative()) return;

  const { LocalNotifications } = await getPlugins();
  if (!LocalNotifications) {
    console.warn('LocalNotifications plugin is not available in this build.');
    return;
  }

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      await LocalNotifications.requestPermissions();
    }
  } catch (err) {
    console.warn('Notification permission request failed:', err);
  }

  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Announcements',
      description: 'Club announcements from IT Core',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch (err) {
    console.warn('Notification channel setup failed:', err);
  }

  try {
    await LocalNotifications.addListener('localNotificationActionPerformed', () => {
      const base = window.location.pathname.startsWith('/portal') ? '/portal' : '';
      window.location.assign(`${base}/announcements`);
    });
  } catch {
    // Listener is optional; notifications still show without it.
  }

  pollAnnouncements();
  window.setInterval(pollAnnouncements, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pollAnnouncements();
  });
}

async function pollAnnouncements() {
  if (!isNative()) return;
  try {
    const res = await fetch(`${API_BASE}/announcements`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data?.announcements) ? data.announcements : [];
    if (!list.length) return;

    const maxId = Math.max(...list.map((a) => Number(a.id) || 0));
    if (!maxId) return;

    const raw = localStorage.getItem(SEEN_KEY);
    const seen = raw ? Number(raw) : null;
    if (!seen || Number.isNaN(seen)) {
      // First run: remember what is already there so we do not spam old posts.
      localStorage.setItem(SEEN_KEY, String(maxId));
      return;
    }

    const fresh = list
      .filter((a) => Number(a.id) > seen)
      .sort((a, b) => Number(a.id) - Number(b.id))
      .slice(-3);
    localStorage.setItem(SEEN_KEY, String(maxId));

    const { LocalNotifications } = await getPlugins();
    if (!LocalNotifications || !fresh.length) return;

    const notifications = fresh.map((a) => ({
      id: Number(a.id) || Date.now() % 1000000,
      title: a.title || 'IT Core announcement',
      body: String(a.body || '').replace(/\s+/g, ' ').slice(0, 180) || 'New announcement from IT Core',
      channelId: CHANNEL_ID,
      smallIcon: 'ic_stat_itcore',
      autoCancel: true,
    }));

    await LocalNotifications.schedule({ notifications });
  } catch (err) {
    // Network or permission errors should never break the app.
    console.warn('Announcement notification check failed:', err);
  }
}
