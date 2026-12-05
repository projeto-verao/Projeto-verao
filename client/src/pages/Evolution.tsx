import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import AppLayout from "@/components/AppLayout";
import {
  firestoreService,
  BodyProgressEntry,
  WorkoutCompletionEntry,
  WaterLogEntry,
} from "@/hooks/useFirebaseFirestore";
import {
  Loader2, TrendingUp, Scale, Flame, Clock, Droplets,
  ChevronRight, Dumbbell, Camera,
} from "lucide-react";
import { useLocation } from "wouter";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h${minutes > 0 ? ` ${minutes}min` : ""}`;
  return `${minutes} min`;
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export default function Evolution() {
  const [, navigate] = useLocation();
  const { user, isAuthenticated, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) navigate("/login");
  }, [isAuthenticated, loading, navigate]);

  const [completions, setCompletions] = useState<WorkoutCompletionEntry[]>([]);
  const [progress, setProgress] = useState<BodyProgressEntry[]>([]);
  const [waterLogs, setWaterLogs] = useState<WaterLogEntry[]>([]);
  const [todayWater, setTodayWater] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const [comp, prog, water, today] = await Promise.all([
        firestoreService.getCompletionHistory(user.uid, 90),
        firestoreService.getBodyProgressHistory(user.uid, 60),
        firestoreService.getWaterHistory(user.uid, 14),
        firestoreService.getTodayWater(user.uid),
      ]);
      setCompletions(comp);
      setProgress(prog);
      setWaterLogs(water);
      setTodayWater(today);
    } catch (err) {
      console.error("Erro ao carregar evolução:", err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => { if (user) load(); }, [user, load]);

  // ── Derivados ──────────────────────────────────────────────────────────────
  const totalWorkouts = completions.length;
  const totalDuration = completions.reduce((sum, c) => sum + (c.duration || 0), 0);

  const streak = (() => {
    const days = new Set(completions.map((c) => dayKey(c.createdAt.toMillis())));
    let count = 0;
    const cursor = new Date();
    // Se hoje ainda não treinou, a sequência pode terminar ontem
    if (!days.has(dayKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
    while (days.has(dayKey(cursor.getTime()))) {
      count++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  })();

  // Janelas móveis de 7 dias, da mais antiga (8 semanas atrás) até hoje
  const weeklyBars = (() => {
    const result: { label: string; treinos: number }[] = [];
    for (let i = 7; i >= 0; i--) {
      const endMs = Date.now() - i * 7 * 24 * 60 * 60 * 1000;
      const startMs = endMs - 7 * 24 * 60 * 60 * 1000;
      const count = completions.filter((c) => {
        const t = c.createdAt.toMillis();
        return t > startMs && t <= endMs;
      }).length;
      result.push({ label: formatShortDate(startMs), treinos: count });
    }
    return result;
  })();

  const waterBars = (() => {
    const result: { label: string; ml: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dayKey(d.getTime());
      const total = waterLogs
        .filter((w) => dayKey(w.createdAt.toMillis()) === key)
        .reduce((sum, w) => sum + (w.amountMl || 0), 0);
      result.push({
        label: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
        ml: total,
      });
    }
    return result;
  })();

  const latestProgress = progress[0];
  const oldestProgress = progress[progress.length - 1];
  const weightDiff =
    latestProgress?.weightKg && oldestProgress?.weightKg && progress.length > 1
      ? latestProgress.weightKg - oldestProgress.weightKg
      : null;

  const photos = progress.filter((p) => p.photoUrl);
  const firstPhoto = photos[photos.length - 1];
  const lastPhoto = photos[0];

  if (loading || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
      </div>
    );
  }

  return (
    <AppLayout>
      <div className="px-5 pt-8 pb-4">
        <h1 className="text-2xl font-black text-foreground tracking-tight flex items-center gap-2">
          <TrendingUp className="text-green-600" /> MINHA EVOLUÇÃO
        </h1>
        <p className="text-sm text-muted-foreground">Seu progresso num só lugar</p>
      </div>

      <div className="px-5 pb-24 space-y-6">
        {/* Resumo */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Dumbbell size={14} className="text-orange-500" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Treinos</span>
            </div>
            <p className="text-xl font-black text-foreground">{totalWorkouts}</p>
            <p className="text-[11px] text-muted-foreground">concluídos (últimos 90)</p>
          </div>
          <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Flame size={14} className="text-red-500" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Sequência</span>
            </div>
            <p className="text-xl font-black text-foreground">{streak} {streak === 1 ? "dia" : "dias"}</p>
            <p className="text-[11px] text-muted-foreground">treinando sem falhar</p>
          </div>
          <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Clock size={14} className="text-blue-500" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Tempo total</span>
            </div>
            <p className="text-xl font-black text-foreground">{formatDuration(totalDuration)}</p>
            <p className="text-[11px] text-muted-foreground">de treino acumulado</p>
          </div>
          <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Droplets size={14} className="text-cyan-500" />
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Água hoje</span>
            </div>
            <p className="text-xl font-black text-foreground">{todayWater} ml</p>
            <p className="text-[11px] text-muted-foreground">registrados hoje</p>
          </div>
        </div>

        {/* Peso resumido */}
        <button
          onClick={() => navigate("/history")}
          className="w-full bg-card p-4 rounded-2xl border border-border shadow-sm flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 flex items-center justify-center">
              <Scale size={18} className="text-orange-500" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">
                {latestProgress?.weightKg ? `${latestProgress.weightKg} kg` : "Sem pesagem ainda"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {weightDiff !== null
                  ? `${weightDiff > 0 ? "+" : ""}${weightDiff.toFixed(1)} kg desde o primeiro registro`
                  : "Toque para ver o histórico completo de medidas"}
              </p>
            </div>
          </div>
          <ChevronRight size={18} className="text-muted-foreground" />
        </button>

        {/* Treinos por semana */}
        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
          <h3 className="text-xs font-black text-foreground uppercase tracking-widest mb-4">Treinos por semana</h3>
          {totalWorkouts > 0 ? (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyBars}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                  <Tooltip />
                  <Bar dataKey="treinos" fill="#f97316" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Conclua seu primeiro treino para ver o gráfico aqui.</p>
          )}
        </div>

        {/* Água últimos 7 dias */}
        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
          <h3 className="text-xs font-black text-foreground uppercase tracking-widest mb-4">Água — últimos 7 dias (ml)</h3>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waterBars}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} width={36} />
                <Tooltip />
                <Bar dataKey="ml" fill="#06b6d4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Antes e depois */}
        {photos.length > 0 && firstPhoto && lastPhoto && (
          <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
            <h3 className="text-xs font-black text-foreground uppercase tracking-widest mb-4 flex items-center gap-2">
              <Camera size={14} className="text-purple-500" /> Antes e depois
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <img
                  src={firstPhoto.photoUrl}
                  alt="Primeira foto de progresso"
                  className="w-full h-48 object-cover rounded-2xl border border-border"
                />
                <p className="text-[11px] text-muted-foreground mt-2 text-center font-bold uppercase tracking-widest">
                  {formatShortDate(firstPhoto.createdAt.toMillis())}
                </p>
              </div>
              <div>
                <img
                  src={lastPhoto.photoUrl}
                  alt="Foto de progresso mais recente"
                  className="w-full h-48 object-cover rounded-2xl border border-border"
                />
                <p className="text-[11px] text-muted-foreground mt-2 text-center font-bold uppercase tracking-widest">
                  {formatShortDate(lastPhoto.createdAt.toMillis())}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Últimos treinos */}
        <div className="bg-card p-4 rounded-2xl border border-border shadow-sm">
          <h3 className="text-xs font-black text-foreground uppercase tracking-widest mb-4">Últimos treinos</h3>
          {completions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum treino concluído ainda. Bora começar?</p>
          ) : (
            <div className="space-y-3">
              {completions.slice(0, 5).map((c) => (
                <div key={c.id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-foreground">{c.workoutTitle || `Dia ${c.day}`}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(c.createdAt.toMillis()).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })}
                      {" • "}{c.completedExercises}/{c.totalExercises} exercícios
                    </p>
                  </div>
                  <span className="text-xs font-bold text-muted-foreground">{formatDuration(c.duration || 0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
