import { Capacitor } from '@capacitor/core';

/**
 * Runs once at app startup. No-ops entirely in the browser (web/dev) —
 * only takes effect when this build is running inside the Capacitor
 * Android shell (i.e. the installed APK).
 *
 * Two permissions are requested, matching what the app actually needs:
 *  - Filesystem: required so downloaded documents (letters, PDFs, exported
 *    files) can be saved to the device's Downloads/Documents area.
 *  - Local notifications: required so on-device alerts (a reminder this app
 *    schedules itself) can reach the device notification tray.
 *
 * Remote push is deliberately not wired up: there is no Firebase Cloud
 * Messaging project and the `@capacitor/push-notifications` dependency was
 * removed (2026-12-07) because nothing sent to it. When background push is
 * actually needed, re-add the plugin together with a server-side sender.
 */
export async function requestNativePermissions() {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const { Filesystem } = await import('@capacitor/filesystem');
    const filePerm = await Filesystem.checkPermissions();
    if (filePerm.publicStorage !== 'granted') {
      await Filesystem.requestPermissions();
    }
  } catch (err) {
    console.warn('Filesystem permission request failed:', err);
  }

  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const localPerm = await LocalNotifications.checkPermissions();
    if (localPerm.display !== 'granted') {
      await LocalNotifications.requestPermissions();
    }
  } catch (err) {
    console.warn('Local notification permission request failed:', err);
  }
}

/** Fires a local (on-device) notification — usable today, no server push needed.
 *  @param {string} title
 *  @param {string} body
 */
export async function notifyLocal(title, body) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.schedule({
      notifications: [{ id: Date.now() % 100000, title, body }],
    });
  } catch (err) {
    console.warn('Local notification failed:', err);
  }
}
