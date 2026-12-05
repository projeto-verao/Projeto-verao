import { useEffect, useState } from "react";
import { onSnapshotsInSync } from "firebase/firestore";
import { db } from "@/lib/firebase";

/**
 * Estado de conectividade + sincronização do Firestore.
 *
 * - `online`: eventos online/offline do navegador (no app nativo, refletem
 *   a conexão do aparelho).
 * - `syncing`: true quando voltamos a ficar online e ainda há dados por
 *   sincronizar; vira false quando o Firestore confirma que está tudo em
 *   dia (onSnapshotsInSync) — com um teto de segurança de 8s.
 *
 * A persistência offline do Firestore já está ativa em lib/firebase.ts:
 * marcações feitas offline ficam na fila local e sobem sozinhas.
 */
export function useOnlineStatus() {
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  useEffect(() => {
    if (!online) {
      setSyncing(false);
      return;
    }
    setSyncing(true);
    const unsub = onSnapshotsInSync(db, () => setSyncing(false));
    const timeout = setTimeout(() => setSyncing(false), 8000);
    return () => {
      unsub();
      clearTimeout(timeout);
    };
  }, [online]);

  return { online, syncing };
}
