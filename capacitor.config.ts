import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.village.app',
  appName: 'Varadayapalli village',
  webDir: 'dist',
  plugins: {
    App: {},
    Filesystem: {},
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert']
    },
    LocalNotifications: {
      iconColor: '#1f8f45'
    }
  }
};

export default config;

