import { useCallback, useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

// ─── Detecção de plataforma ────────────────────────────────────────────────────
// Verdadeiro quando rodando dentro do app Android (Capacitor nativo).
// Falso quando rodando no browser web (PWA).
export const isNative = Capacitor.isNativePlatform();

// Notificações estão disponíveis quando: plataforma nativa OU há Service Worker.
export const isNotificationAvailable = isNative || ("serviceWorker" in navigator);

// ─── Tipo para agendamento ─────────────────────────────────────────────────────
export interface ScheduledNotification {
  enabled?: boolean; // Adicionado para corrigir erro de tipo

  reminderId: string;
  title: string;
  body: string;
  delayMs: number;
}

// ─── Interface do Service Worker (web only) ────────────────────────────────────
interface ServiceWorkerMessage {
  type: string;
  reminderId?: string;
  timerId?: string;
  deliveryAt?: number;
  timestamp?: number;
  count?: number;
}

// ─── Helper: ID numérico estável para notificações nativas ───────────────────
// Android exige IDs inteiros positivos. Geramos um hash determinístico a partir
// do reminderId + timestamp do slot para garantir unicidade e cancelamento correto.
function stableNotifId(reminderId: string, slotMs: number): number {
  const str = `${reminderId}_${slotMs}`;
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 2_147_483_647) || 1; // sempre positivo, nunca zero
}

// ─── Hook: Solicitar permissão ─────────────────────────────────────────────────
export function useNotificationPermission() {
  /**
   * Solicita permissão de notificação.
   * - Nativo (Android): usa @capacitor/local-notifications
   * - Web: usa Notification.requestPermission()
   */
  const requestPermission = useCallback(async (): Promise<boolean> => {
    if (isNative) {
      try {
        const result = await LocalNotifications.requestPermissions();
        return result.display === "granted";
      } catch (err) {
        console.warn("[Notifications] Erro ao solicitar permissão nativa:", err);
        return false;
      }
    }
    if (!("Notification" in window)) return false;
    if (Notification.permission === "granted") return true;
    try {
      const permission = await Notification.requestPermission();
      return permission === "granted";
    } catch {
      return false;
    }
  }, []);

  /**
   * Verifica estado atual da permissão.
   * Retorna "granted" | "denied" | "prompt"
   */
  const checkPermission = useCallback(async (): Promise<"granted" | "denied" | "prompt"> => {
    if (isNative) {
      try {
        const result = await LocalNotifications.checkPermissions();
        const s = result.display;
        if (s === "granted") return "granted";
        if (s === "denied") return "denied";
        return "prompt";
      } catch {
        return "denied";
      }
    }
    if (!("Notification" in window)) return "denied";
    return Notification.permission as "granted" | "denied" | "prompt";
  }, []);

  // Versão síncrona para web (retrocompatibilidade com o banner)
  const checkPermissionSync = useCallback((): NotificationPermission => {
    if (isNative) return "default"; // equivalente ao "prompt"
    return "Notification" in window ? Notification.permission : "denied";
  }, []);

  return { requestPermission, checkPermission, checkPermissionSync };
}

// ─── Hook: Agendar notificações locais ────────────────────────────────────────
//
// Arquitetura dual:
//  - Android nativo (isNative = true): @capacitor/local-notifications
//    · Funciona com app fechado, após reinicialização do dispositivo
//    · IDs numéricos estáveis por slot
//    · Rescheduling automático após boot via RECEIVE_BOOT_COMPLETED (Capacitor)
//
//  - Web/PWA (isNative = false): Service Worker (comportamento original)
//    · postMessage ao SW para agendar/cancelar via setTimeout
//    · Mantém todas as correções existentes (Bug 1, Bug 4, race condition)

export function useLocalNotifications() {
  const swRef = useRef<ServiceWorkerRegistration | null>(null);

  // Inicializar Service Worker (somente web)
  useEffect(() => {
    if (isNative) return;

    const init = async () => {
      if ("serviceWorker" in navigator) {
        swRef.current = await navigator.serviceWorker.ready;
      }
    };
    init();

    // Ouvir mensagens do SW (web only)
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as ServiceWorkerMessage;
      switch (data.type) {
        case "NOTIFICATION_DELIVERED":
          console.log(`[Notifications] Notificação entregue: ${data.reminderId}`, {
            timestamp: new Date(data.timestamp!).toISOString(),
          });
          break;
        case "SCHEDULE_CONFIRMED":
          console.log(
            `[Notifications] Agendado: ${data.reminderId} para ${new Date(data.deliveryAt!).toISOString()}`
          );
          break;
      }
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleMessage);
      return () => navigator.serviceWorker.removeEventListener("message", handleMessage);
    }
  }, []);

  // ─── Agendar notificação ─────────────────────────────────────────────────────
  // CORREÇÃO BUG 1: verificar sw.active explicitamente (evita false success)
  // CORREÇÃO BUG 4: aguardar serviceWorker.ready se swRef ainda não foi preenchido
  const scheduleNotification = useCallback(
    async (notification: ScheduledNotification): Promise<boolean> => {
      // ── Nativo: @capacitor/local-notifications ──────────────────────────────
      if (isNative) {
        try {
          const deliveryAt = new Date(Date.now() + notification.delayMs);
          const id = stableNotifId(notification.reminderId, deliveryAt.getTime());
          await LocalNotifications.schedule({
            notifications: [
              {
                id,
                title: notification.title,
                body: notification.body,
                schedule: {
                  at: deliveryAt,
                  allowWhileIdle: true,
                },
                extra: { reminderId: notification.reminderId },
                channelId: "reminders",
                sound: "default",
                smallIcon: "ic_stat_icon_config_sample",
              },
            ],
          });
          console.log(
            `[Notifications] Nativo: agendado "${notification.reminderId}" para ${deliveryAt.toISOString()}`
          );
          return true;
        } catch (err) {
          console.error("[Notifications] Erro ao agendar notificação nativa:", err);
          return false;
        }
      }

      // ── Web: Service Worker ──────────────────────────────────────────────────
      if (!swRef.current) {
        if (!("serviceWorker" in navigator)) {
          console.warn("[Notifications] Service Worker não suportado neste navegador");
          return false;
        }
        try {
          swRef.current = await navigator.serviceWorker.ready;
        } catch (err) {
          console.warn("[Notifications] Falha ao aguardar Service Worker:", err);
          return false;
        }
      }

      const sw = swRef.current;
      if (!sw.active) {
        console.warn(
          `[Notifications] sw.active é null — SW não está ativo. Mensagem NÃO enviada para: ${notification.reminderId}`
        );
        return false;
      }

      try {
        sw.active.postMessage({
          type: "SCHEDULE_NOTIFICATION",
          ...notification,
        });
        return true;
      } catch (err) {
        console.error("[Notifications] Erro ao enviar mensagem ao SW:", err);
        return false;
      }
    },
    []
  );

  // ─── Cancelar notificação específica ────────────────────────────────────────
  const cancelNotification = useCallback(async (reminderId: string) => {
    if (isNative) {
      try {
        const { notifications } = await LocalNotifications.getPending();
        const toCancel = notifications
          .filter((n) => n.extra?.reminderId === reminderId)
          .map((n) => ({ id: n.id }));
        if (toCancel.length > 0) {
          await LocalNotifications.cancel({ notifications: toCancel });
          console.log(
            `[Notifications] Canceladas ${toCancel.length} notificações nativas para: ${reminderId}`
          );
        }
      } catch (err) {
        console.error("[Notifications] Erro ao cancelar notificação nativa:", err);
      }
      return;
    }
    const sw = swRef.current;
    if (!sw) return;
    sw.active?.postMessage({ type: "CANCEL_NOTIFICATION", reminderId });
  }, []);

  // ─── Cancelar todas as notificações ─────────────────────────────────────────
  const cancelAll = useCallback(async () => {
    if (isNative) {
      try {
        const { notifications } = await LocalNotifications.getPending();
        if (notifications.length > 0) {
          await LocalNotifications.cancel({
            notifications: notifications.map((n) => ({ id: n.id })),
          });
          console.log(
            `[Notifications] Todas as ${notifications.length} notificações nativas canceladas.`
          );
        }
      } catch (err) {
        console.error("[Notifications] Erro ao cancelar todas as notificações nativas:", err);
      }
      return;
    }
    const sw = swRef.current;
    if (!sw) return;
    sw.active?.postMessage({ type: "CANCEL_ALL_NOTIFICATIONS" });
  }, []);

  // ─── Verificar agendamentos ativos ──────────────────────────────────────────
  const getActiveSchedules = useCallback(async (): Promise<number> => {
    if (isNative) {
      try {
        const { notifications } = await LocalNotifications.getPending();
        return notifications.length;
      } catch {
        return 0;
      }
    }
    return new Promise((resolve) => {
      const sw = swRef.current;
      if (!sw) {
        resolve(0);
        return;
      }
      const handler = (event: MessageEvent) => {
        if (event.data.type === "ACTIVE_SCHEDULES") {
          resolve(event.data.count || 0);
          navigator.serviceWorker.removeEventListener("message", handler);
        }
      };
      navigator.serviceWorker.addEventListener("message", handler);
      sw.active?.postMessage({ type: "GET_ACTIVE_SCHEDULES" });
      setTimeout(() => resolve(-1), 3000);
    });
  }, []);

  return { scheduleNotification, cancelNotification, cancelAll, getActiveSchedules };
}

// ─── Hook: Agendar lembretes recorrentes ──────────────────────────────────────
export function useRecurringReminders() {
  const { scheduleNotification, cancelNotification } = useLocalNotifications();

  // Agendar o próximo lembrete baseado na configuração
  const scheduleNextReminder = useCallback(
    async (reminder: {
      id: string;
      title: string;
      description: string;
      repetitionType: string;
      time?: string;
      timeStart?: string;
      timeEnd?: string;
      intervalHours?: number;
      daysOfWeek?: number[];
      enabled?: boolean;
    }): Promise<boolean> => {
      if (!reminder.enabled) {
        await cancelNotification(reminder.id);
        return false;
      }

      // Cancelar agendamento anterior antes de reagendar
      await cancelNotification(reminder.id);

      if (reminder.repetitionType === "every_x_hours") {
        // Nativo: agenda múltiplos dias para funcionar sem abrir o app
        // Web: agenda apenas o próximo dia válido (comportamento original do SW)
        const daysAhead = isNative ? 7 : 1;
        const delays = calculateSlotsEveryXHours(reminder, daysAhead);
        if (delays.length === 0) return false;

        let scheduled = 0;
        for (const delayMs of delays) {
          const ok = await scheduleNotification({
            reminderId: reminder.id,
            title: reminder.title,
            body: reminder.description,
            delayMs,
          });
          if (ok) scheduled++;
        }
        return scheduled > 0;
      }

      // once_a_day e tipos legados normalizados
      if (isNative) {
        // Nativo: agenda as próximas N ocorrências para funcionar sem abrir o app
        const delays = calculateNextDeliveries(reminder, 7);
        if (delays.length === 0) return false;

        let scheduled = 0;
        for (const delayMs of delays) {
          const ok = await scheduleNotification({
            reminderId: reminder.id,
            title: reminder.title,
            body: reminder.description,
            delayMs,
          });
          if (ok) scheduled++;
        }
        return scheduled > 0;
      }

      // Web: agenda apenas a próxima ocorrência (comportamento original)
      const delayMs = calculateNextDelivery(reminder);
      if (delayMs <= 0) return false;

      return scheduleNotification({
        reminderId: reminder.id,
        title: reminder.title,
        body: reminder.description,
        delayMs,
      });
    },
    [scheduleNotification, cancelNotification]
  );

  // Reagendar todos os lembretes ativos (chamado ao abrir o app/página)
  const rescheduleOnAppOpen = useCallback(
    async (
      reminders: Array<{
        id: string;
        title: string;
        description: string;
        repetitionType: string;
        time?: string;
        timeStart?: string;
        timeEnd?: string;
        intervalHours?: number;
        daysOfWeek?: number[];
        enabled?: boolean;
      }>
    ): Promise<number> => {
      const enabled = reminders.filter((r) => r.enabled);
      let count = 0;
      for (const reminder of enabled) {
        const ok = await scheduleNextReminder(reminder);
        if (ok) count++;
      }
      return count;
    },
    [scheduleNextReminder]
  );

  return { scheduleNextReminder, rescheduleOnAppOpen };
}

// ─── Cálculo de horários de entrega ───────────────────────────────────────────
//
// Novo modelo:
//  - once_a_day  → agenda às `time` nos dias em `daysOfWeek`
//  - every_x_hours → agenda slots de `intervalHours` dentro da janela
//                    [timeStart, timeEnd] nos dias em `daysOfWeek`
//
// Tipos legados (migração automática):
//  - daily, specific_days, training_days, workdays → tratados como once_a_day

function calculateNextDelivery(reminder: {
  repetitionType: string;
  time?: string;
  timeStart?: string;
  timeEnd?: string;
  intervalHours?: number;
  daysOfWeek?: number[];
}): number {
  const delays = calculateNextDeliveries(reminder, 1);
  return delays[0] ?? 0;
}

// Retorna os próximos N delays (ms) para lembretes once_a_day.
// maxCount = quantas ocorrências futuras calcular.
function calculateNextDeliveries(
  reminder: {
    repetitionType: string;
    time?: string;
    timeStart?: string;
    timeEnd?: string;
    intervalHours?: number;
    daysOfWeek?: number[];
  },
  maxCount: number
): number[] {
  const now = new Date();

  const effectiveDays =
    reminder.daysOfWeek && reminder.daysOfWeek.length > 0
      ? reminder.daysOfWeek
      : [0, 1, 2, 3, 4, 5, 6];

  // Normaliza tipos legados → novo modelo
  const normalizedType = (() => {
    switch (reminder.repetitionType) {
      case "daily":
      case "specific_days":
      case "training_days":
      case "workdays":
        return "once_a_day";
      default:
        return reminder.repetitionType;
    }
  })();

  if (normalizedType !== "once_a_day") return [];

  const [hours, minutes] = (reminder.time || "08:00").split(":").map(Number);
  const results: number[] = [];

  // Percorre os próximos 60 dias para encontrar maxCount ocorrências
  for (let i = 0; i < 60 && results.length < maxCount; i++) {
    const checkDate = new Date(now);
    checkDate.setDate(now.getDate() + i);
    if (effectiveDays.includes(checkDate.getDay())) {
      checkDate.setHours(hours, minutes, 0, 0);
      if (checkDate > now) {
        results.push(checkDate.getTime() - now.getTime());
      }
    }
  }

  return results;
}

// Retorna todos os delays (ms) para lembretes every_x_hours.
// daysAhead controla quantos dias futuros considerar (1 = apenas o próximo dia válido).
function calculateSlotsEveryXHours(
  reminder: {
    repetitionType: string;
    time?: string;
    timeStart?: string;
    timeEnd?: string;
    intervalHours?: number;
    daysOfWeek?: number[];
  },
  daysAhead: number = 1
): number[] {
  const now = new Date();
  const effectiveDays =
    reminder.daysOfWeek && reminder.daysOfWeek.length > 0
      ? reminder.daysOfWeek
      : [0, 1, 2, 3, 4, 5, 6];

  const intervalMs = (reminder.intervalHours || 2) * 60 * 60 * 1000;
  const [startH, startM] = (reminder.timeStart || reminder.time || "08:00")
    .split(":")
    .map(Number);
  const [endH, endM] = (reminder.timeEnd || "22:00").split(":").map(Number);

  const allDelays: number[] = [];
  let daysFound = 0;

  for (let dayOffset = 0; dayOffset < 14 && daysFound < daysAhead; dayOffset++) {
    const checkDay = new Date(now);
    checkDay.setDate(now.getDate() + dayOffset);

    if (!effectiveDays.includes(checkDay.getDay())) continue;

    const dayStart = new Date(checkDay);
    dayStart.setHours(startH, startM, 0, 0);
    const dayEnd = new Date(checkDay);
    dayEnd.setHours(endH, endM, 0, 0);

    // Janela de hoje já fechou — tentar próximo dia válido
    if (dayOffset === 0 && now >= dayEnd) continue;

    // Determinar o primeiro slot futuro dentro da janela
    let slotTime: Date;
    if (now < dayStart) {
      slotTime = new Date(dayStart);
    } else {
      // Já estamos dentro da janela: avançar ao próximo múltiplo do intervalo
      const elapsedMs = now.getTime() - dayStart.getTime();
      const slotsElapsed = Math.ceil(elapsedMs / intervalMs);
      slotTime = new Date(dayStart.getTime() + slotsElapsed * intervalMs);
    }

    const dayDelays: number[] = [];
    while (slotTime <= dayEnd) {
      if (slotTime > now) {
        dayDelays.push(slotTime.getTime() - now.getTime());
      }
      slotTime = new Date(slotTime.getTime() + intervalMs);
    }

    if (dayDelays.length > 0) {
      allDelays.push(...dayDelays);
      daysFound++;
    }
  }

  return allDelays;
}
