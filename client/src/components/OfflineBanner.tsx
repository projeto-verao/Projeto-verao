import { useEffect, useState } from "react";
import { Loader2, WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

/**
 * Aviso discreto de conectividade, visível em qualquer tela:
 * - Offline: pill fixa enquanto durar a falta de conexão.
 * - Sincronizando: só aparece se a sincronização demorar mais de 700ms
 *   depois que a internet volta (para não piscar a cada abertura do app).
 */
export default function OfflineBanner() {
  const { online, syncing } = useOnlineStatus();
  const [showSync, setShowSync] = useState(false);

  useEffect(() => {
    if (!syncing) {
      setShowSync(false);
      return;
    }
    const t = setTimeout(() => setShowSync(true), 700);
    return () => clearTimeout(t);
  }, [syncing]);

  if (!online) {
    return (
      <div className="fixed top-0 inset-x-0 z-[105] flex justify-center px-4 pt-2 pointer-events-none">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-900 text-white text-xs font-semibold shadow-lg max-w-full">
          <WifiOff size={14} className="shrink-0" />
          <span className="truncate">Você está offline — pode treinar tranquilo, tudo sincroniza quando a internet voltar</span>
        </div>
      </div>
    );
  }

  if (showSync) {
    return (
      <div className="fixed top-0 inset-x-0 z-[105] flex justify-center px-4 pt-2 pointer-events-none">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-semibold shadow-lg">
          <Loader2 size={14} className="animate-spin" />
          <span>Sincronizando seus dados…</span>
        </div>
      </div>
    );
  }

  return null;
}
