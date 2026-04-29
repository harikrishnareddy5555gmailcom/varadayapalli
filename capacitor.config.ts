import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.village.app',
  appName: 'Varadayapalli village',
  webDir: 'dist',
  plugins: {
    App: {},
    Filesystem: {}
  }
};

export default config;
