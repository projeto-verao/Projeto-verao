/**
 * capacitorSetup.ts
 * Inicialização do Capacitor ao subir o app.
 * Cria o canal de notificações no Android e aplica configurações de status bar.
 */

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { StatusBar, Style } from "@capacitor/status-bar";

export const isNativePlatform = Capacitor.isNativePlatform();

/**
 * Inicializa os recursos Capacitor necessários.
 * Deve ser chamado uma vez na raiz do app (App.tsx).
 */
export async function initCapacitor(): Promise<void> {
  if (!isNativePlatform) return;

  try {
    // ─── Canal de Notificações Android ──────────────────────────────────────
    // Android 8+ exige que as notificações sejam associadas a um canal.
    // O channelId "reminders" é referenciado em useLocalNotifications.ts.
    await LocalNotifications.createChannel({
      id: "reminders",
      name: "Lembretes",
      description: "Lembretes de treino, hidratação, alimentação e metas",
      importance: 5, // IMPORTANCE_HIGH — exibe badge e som
      visibility: 1, // VISIBILITY_PUBLIC
      sound: "default",
      vibration: true,
      lights: true,
      lightColor: "#1d4ed8",
    });
    console.log("[Capacitor] Canal de notificações 'reminders' criado.");
  } catch (err) {
    // Canal pode já existir — não é um erro crítico
    console.warn("[Capacitor] Canal de notificações:", err);
  }

  try {
    // ─── Status Bar ──────────────────────────────────────────────────────────
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#000000" });
  } catch (err) {
    console.warn("[Capacitor] StatusBar:", err);
  }
}
