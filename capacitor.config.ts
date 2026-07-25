import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.projetoverao.app",
  appName: "Projeto Verão",
  webDir: "dist/public",
  server: {
    androidScheme: "https",
    // Em desenvolvimento, aponte para o servidor local (descomente se necessário):
    // url: "http://10.0.2.2:3000",
    // cleartext: true,
  },
  plugins: {
    // ─── Notificações Locais ──────────────────────────────────────────────────
    LocalNotifications: {
      smallIcon: "ic_stat_icon_config_sample",
      iconColor: "#1d4ed8",
      sound: "default",
    },
    // ─── Splash Screen ────────────────────────────────────────────────────────
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: "#000000",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    // ─── Status Bar ───────────────────────────────────────────────────────────
    StatusBar: {
      style: "dark",
      backgroundColor: "#000000",
    },
  },
};

export default config;
