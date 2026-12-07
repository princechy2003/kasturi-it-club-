/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'club.itcore.app',
  appName: 'IT Core',
  webDir: 'dist',
  server: {
    // During development, point this at your running Vite/production API
    // origin so the WebView can reach /api and /uploads. For a real
    // release build, replace with your deployed HTTPS domain.
    androidScheme: 'https',
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

module.exports = config;
