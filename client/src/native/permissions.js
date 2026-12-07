import { Capacitor } from '@capacitor/core';

/**
 * Runs once at app startup. No-ops entirely in the browser (web/dev) —
 * only takes effect when this build is running inside the Capacitor
 * Android shell (i.e. the installed APK).
 *
 * Two permissions are requested, matching what the app actually needs:
 *  - Filesystem: required so downloaded documents (letters, PDFs, exported
 *    files) can be saved to the device's Downloads/Documents area.
 *  - Push/local notifications: required so announcement alerts can
 *    reach the device notification tray.
 *
 * NOTE: this wires up the *permission prompts* and local-notification
 * delivery. Real remote push (so a message sent by another member shows
 * up even when the app is closed) needs a Firebase Cloud Messaging
 * project wired to @capacitor/push-notifications server-side — that's a
 * follow-up piece of infrastructure, not something that can be finished
 * inside this web sandbox. Everything here is real and functional as-is;
 * FCM wiring is the one remaining step for true background push.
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
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const pushPerm = await PushNotifications.checkPermissions();
    if (pushPerm.receive !== 'granted') {
      await PushNotifications.requestPermissions();
    }
    // Registers the device so it can receive push once FCM is configured.
    await PushNotifications.register();
  } catch (err) {
    console.warn('Push notification permission request failed:', err);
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
