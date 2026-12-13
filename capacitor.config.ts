import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.glueck.teacher',
  appName: 'Glück',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
      backgroundColor: '#00000000'
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_glueck',
      iconColor: '#D4AF37'
    },
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: "#ffffff",
      androidSplashResourceName: "splash",
      showSpinner: false
    },
    CapacitorUpdater: {
      // Manual mode: src/shared/otaUpdate.ts checks Vercel itself.
      autoUpdate: 'off',
      // 30s for the new bundle to call notifyAppReady() before rollback
      // (10s default was too tight on a busy phone, 2026-12-13).
      appReadyTimeout: 30000,
      resetWhenUpdate: true
    },
    GoogleCredentialAuth: {
      serverClientId: "874458026984-3ai954q2p8ga6h4b2b15is2gdjbi9768.apps.googleusercontent.com"
    }
  }
};

export default config;
