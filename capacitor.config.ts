import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.criclive.studio',
  appName: 'CricLive Studio',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // To connect this APK to a live hosted CricLive backend (for real-time
    // WebSocket Live Score Links across devices), uncomment and set your URL:
    // url: 'https://your-deployed-criclive-url.com',
    // cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
