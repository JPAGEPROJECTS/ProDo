import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.prodo.app",
  appName: "ProDo",
  webDir: "out",
  android: { allowMixedContent: false },
  server: { androidScheme: "https" },
};

export default config;
