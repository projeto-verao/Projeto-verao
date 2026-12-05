import { db } from "@/lib/firebase";
import {
  collection,
  doc,
  setDoc,
  query,
  where,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  orderBy,
  limit as fsLimit,
  Timestamp,
  writeBatch,
  onSnapshot,
  getDoc,
  serverTimestamp,
  increment,
} from "firebase/firestore";
// imageService removido daqui para evitar dependência circular ou uso desnecessário de storage legado

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface StoredExercise {
  name: string;
  sets: number;
  reps: string;
  weight: string;
  rest: string;
  notes: string;
}

export interface StoredWorkoutDay {
  dayNumber: number;
  title: string;
  emoji: string;
  exercises: StoredExercise[];
}

export interface StoredWorkout {
  id: string;
  userId: string;
  title: string;
  days: StoredWorkoutDay[];
  isActive: boolean;
  version: number;
  changeDescription?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface BodyProgressEntry {
  id: string;
  userId: string;
  weightKg?: number;
  bodyFatPercent?: number;
  chestCm?: number;
  waistCm?: number;
  armCm?: number;
  thighCm?: number;
  photoUrl?: string;
  notes?: string;
  createdAt: Timestamp;
}

export interface ExerciseLoadEntry {
  exerciseName: string;
  loadKg: number;
}

/** Carga persistida por exercício — fonte de verdade entre sessões. */
export interface ExerciseWeightEntry {
  exerciseName: string;
  loadKg: number;
  previousLoadKg?: number; // carga anterior — estrutura pronta para evolução futura
  updatedAt: Timestamp;
}

export interface ExerciseVideo {
  id: string; // exerciseName slug
  exerciseName: string;
  muscleGroup?: string;
  equipment?: string;
  videoId: string; // YouTube Video ID
  videoUrl: string;
  videoTitle?: string;
  channelTitle?: string;
  language: string;
  likes: number;
  dislikes: number;
  totalRatings: number;
  ratingAverage: number;
  backupVideoUrl?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VideoFeedback {
  userId: string;
  exerciseId: string;
  isUseful: boolean;
  reason?: string;
  createdAt: Timestamp;
}

export interface WorkoutCompletionEntry {
  id: string;
  userId: string;
  workoutId: string;
  day: number;
  completedExercises: number;
  totalExercises: number;
  duration: number; // duração em segundos
  startTime?: Timestamp;
  endTime?: Timestamp;
  workoutTitle?: string;
  exerciseLoads?: ExerciseLoadEntry[];
  createdAt: Timestamp;
}

export interface GoalsData {
  mainGoal?: string;
  currentWeightKg?: number;
  targetWeightKg?: number;
  targetBodyFatPercent?: number;
  weeklyGoalKg?: number;
  targetDate?: string;
  updatedAt?: Timestamp;
}

export interface MealEntry {
  id: string;
  mealType?: string;
  description: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  summary?: string;
  createdAt: Timestamp;
}

export interface WaterLogEntry {
  id: string;
  amountMl: number;
  createdAt: Timestamp;
}

export interface ChatMessageEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Timestamp;
}

export interface ReminderConfig {
  id: string;
  enabled: boolean;
  type: string;
  title: string;
  description: string;
  icon: string;
  repetitionType: 'once_a_day' | 'every_x_hours' | 'specific_days' | 'training_days' | 'workdays' | 'daily';
  time?: string;      // HH:mm — horário único (once_a_day)
  timeStart?: string; // HH:mm — hora inicial da janela (every_x_hours)
  timeEnd?: string;   // HH:mm — hora final da janela (every_x_hours)
  intervalHours?: number;
  daysOfWeek?: number[]; // 0-6
  sound: boolean;
  vibration: boolean;
  repeatUntilDone: boolean;
  lastCompletedAt?: Timestamp;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function userCol(userId: string, name: string) {
  return collection(db, "users", userId, name);
}

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function startOfWeek(): number {
  const d = new Date();
  const day = d.getDay(); // 0 = domingo
  const diff = day === 0 ? 6 : day - 1; // semana começa segunda
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

function getCurrentWeekNumber(): number {
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  const weekNum = Math.ceil((((d.getTime() - onejan.getTime()) / 86400000) + onejan.getDay() + 1) / 7);
  return weekNum;
}

// ─── Serviço ──────────────────────────────────────────────────────────────────

export const firestoreService = {
  // ── Workouts ───────────────────────────────────────────────────────────────

  async createWorkout(
    userId: string,
    workout: { title: string; days: StoredWorkoutDay[]; changeDescription?: string }
  ): Promise<string> {
    // Desativar treinos anteriores
    const activeQ = query(userCol(userId, "workouts"), where("isActive", "==", true));
    const activeSnap = await getDocs(activeQ);
    await Promise.all(
      activeSnap.docs.map((d) => updateDoc(d.ref, { isActive: false, updatedAt: Timestamp.now() }))
    );

    const version = (await getDocs(userCol(userId, "workouts"))).size + 1;

    const docRef = await addDoc(userCol(userId, "workouts"), {
      userId,
      title: workout.title,
      days: workout.days,
      isActive: true,
      version,
      changeDescription: workout.changeDescription || "Treino gerado pela IA",
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getActiveWorkout(userId: string): Promise<StoredWorkout | null> {
    const q = query(userCol(userId, "workouts"), where("isActive", "==", true));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as StoredWorkout;
  },

  async listWorkouts(userId: string): Promise<StoredWorkout[]> {
    const q = query(
      userCol(userId, "workouts"),
      orderBy("createdAt", "desc"),
      fsLimit(20) // Limite de 20 treinos na lista
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as StoredWorkout);
  },

  async updateWorkout(userId: string, workoutId: string, updates: Partial<Omit<StoredWorkout, "id">>) {
    await updateDoc(doc(db, "users", userId, "workouts", workoutId), {
      ...updates,
      updatedAt: Timestamp.now(),
    });
  },

  async deleteWorkout(userId: string, workoutId: string) {
    await deleteDoc(doc(db, "users", userId, "workouts", workoutId));
  },

  async restoreWorkout(userId: string, workoutId: string) {
    const q = query(userCol(userId, "workouts"), fsLimit(100));
    const all = await getDocs(q);
    await Promise.all(
      all.docs.map((d) =>
        updateDoc(d.ref, { isActive: d.id === workoutId, updatedAt: Timestamp.now() })
      )
    );
  },

  // ── Workout Completions ────────────────────────────────────────────────────

  async addWorkoutCompletion(
    userId: string,
    completion: { 
      workoutId: string; 
      day: number; 
      completedExercises: number; 
      totalExercises: number; 
      duration: number;
      startTime?: Timestamp;
      endTime?: Timestamp;
      workoutTitle?: string;
      exerciseLoads?: ExerciseLoadEntry[];
    }
  ): Promise<string> {
    const docRef = await addDoc(userCol(userId, "completions"), {
      userId,
      ...completion,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getLastExerciseLoads(userId: string): Promise<Record<string, number>> {
    const q = query(
      userCol(userId, "completions"),
      orderBy("createdAt", "desc"),
      fsLimit(50)
    );
    const snap = await getDocs(q);
    const loads: Record<string, number> = {};
    
    // Processar do mais antigo para o mais novo no limite para que o mais recente prevaleça
    const docs = [...snap.docs].reverse();
    docs.forEach(d => {
      const data = d.data() as WorkoutCompletionEntry;
      if (data.exerciseLoads) {
        data.exerciseLoads.forEach(entry => {
          loads[entry.exerciseName.toLowerCase()] = entry.loadKg;
        });
      }
    });
    return loads;
  },

  // ── Exercise Weights (cargas persistidas por exercício) ────────────────────

  /**
   * Retorna todas as cargas salvas pelo usuário, indexadas pelo slug do nome
   * do exercício (lowercase, espaços → hífens).
   */
  async getExerciseWeights(userId: string): Promise<Record<string, ExerciseWeightEntry>> {
    const q = query(userCol(userId, "exerciseWeights"), fsLimit(300));
    const snap = await getDocs(q);
    const result: Record<string, ExerciseWeightEntry> = {};
    snap.docs.forEach(d => {
      result[d.id] = d.data() as ExerciseWeightEntry;
    });
    return result;
  },

  /**
   * Salva (ou atualiza) a carga de um exercício.
   * Preserva a carga anterior em `previousLoadKg` para permitir acompanhar
   * a evolução futura sem perder o histórico.
   */
  async saveExerciseWeight(userId: string, exerciseName: string, loadKg: number): Promise<void> {
    const key = exerciseName.toLowerCase().trim().replace(/\s+/g, "-");
    const ref = doc(db, "users", userId, "exerciseWeights", key);
    const existing = await getDoc(ref);
    const currentLoad = existing.exists()
      ? (existing.data() as ExerciseWeightEntry).loadKg
      : undefined;
    const currentPrev = existing.exists()
      ? (existing.data() as ExerciseWeightEntry).previousLoadKg
      : undefined;
    await setDoc(ref, {
      exerciseName,
      loadKg,
      // Só atualiza previousLoadKg se o valor mudou
      previousLoadKg: currentLoad !== undefined && currentLoad !== loadKg ? currentLoad : currentPrev,
      updatedAt: Timestamp.now(),
    });
  },

  /**
   * Salva em lote as cargas de uma lista de exercícios.
   * Ignora entradas com loadKg = 0.
   */
  async saveAllExerciseWeights(userId: string, loads: ExerciseLoadEntry[]): Promise<void> {
    await Promise.all(
      loads
        .filter(l => l.loadKg > 0)
        .map(async l => {
          const key = l.exerciseName.toLowerCase().trim().replace(/\s+/g, "-");
          const ref = doc(db, "users", userId, "exerciseWeights", key);
          const existing = await getDoc(ref);
          const currentLoad = existing.exists()
            ? (existing.data() as ExerciseWeightEntry).loadKg
            : undefined;
          const currentPrev = existing.exists()
            ? (existing.data() as ExerciseWeightEntry).previousLoadKg
            : undefined;
          await setDoc(ref, {
            exerciseName: l.exerciseName,
            loadKg: l.loadKg,
            previousLoadKg: currentLoad !== undefined && currentLoad !== l.loadKg ? currentLoad : currentPrev,
            updatedAt: Timestamp.now(),
          });
        })
    );
  },

  // ── Exercise Video Library ──────────────────────────────────────────────────

  async getExerciseVideo(exerciseName: string): Promise<ExerciseVideo | null> {
    const id = exerciseName.toLowerCase().trim().replace(/\s+/g, '-');
    const docRef = doc(db, "exerciseVideos", id);
    const snap = await getDoc(docRef);
    if (snap.exists()) return { id: snap.id, ...snap.data() } as ExerciseVideo;
    return null;
  },

  async saveExerciseVideo(video: Omit<ExerciseVideo, "id" | "createdAt" | "updatedAt">): Promise<void> {
    const id = video.exerciseName.toLowerCase().trim().replace(/\s+/g, '-');
    const docRef = doc(db, "exerciseVideos", id);
    await setDoc(docRef, {
      ...video,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });
  },

  async rateExerciseVideo(userId: string, exerciseId: string, isUseful: boolean, reason?: string): Promise<void> {
    const feedbackRef = doc(db, "exerciseVideos", exerciseId, "feedback", userId);
    
    const feedbackData: any = {
      userId,
      exerciseId,
      isUseful,
      createdAt: serverTimestamp()
    };
    
    if (reason) feedbackData.reason = reason;

    await setDoc(feedbackRef, feedbackData);

    // Atualizar contadores no documento principal do vídeo usando increment do Firestore (mais seguro e atômico)
    const videoRef = doc(db, "exerciseVideos", exerciseId);
    
    // Buscar dados atuais para recalcular a média (increment não suporta cálculos complexos)
    const videoSnap = await getDoc(videoRef);
    if (videoSnap.exists()) {
      const data = videoSnap.data() as ExerciseVideo;
      const currentLikes = data.likes || 0;
      const currentTotal = data.totalRatings || 0;
      
      const newLikes = isUseful ? currentLikes + 1 : currentLikes;
      const newTotal = currentTotal + 1;
      const newAvg = (newLikes / newTotal) * 5;

      await updateDoc(videoRef, {
        likes: isUseful ? increment(1) : currentLikes,
        dislikes: !isUseful ? increment(1) : (data.dislikes || 0),
        totalRatings: increment(1),
        ratingAverage: newAvg,
        updatedAt: serverTimestamp()
      });
    }
  },

  async updateVideoUrl(exerciseId: string, newVideoData: Partial<ExerciseVideo>, oldUrl: string): Promise<void> {
    const videoRef = doc(db, "exerciseVideos", exerciseId);
    await updateDoc(videoRef, {
      ...newVideoData,
      backupVideoUrl: oldUrl,
      likes: 0,
      dislikes: 0,
      totalRatings: 0,
      ratingAverage: 0,
      updatedAt: serverTimestamp()
    });
  },

  async getWeekCompletions(userId: string): Promise<WorkoutCompletionEntry[]> {
    const weekStart = startOfWeek();
    const q = query(
      userCol(userId, "completions"),
      orderBy("createdAt", "desc"),
      fsLimit(30) // Limite razoável: no máximo 30 registros por semana
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as WorkoutCompletionEntry)
      .filter((c) => c.createdAt.toMillis() >= weekStart);
  },

  async getCompletionHistory(userId: string, max = 90): Promise<WorkoutCompletionEntry[]> {
    const q = query(
      userCol(userId, "completions"),
      orderBy("createdAt", "desc"),
      fsLimit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as WorkoutCompletionEntry);
  },

  // ── Body Progress ──────────────────────────────────────────────────────────

  async addBodyProgress(
    userId: string,
    progress: Partial<Omit<BodyProgressEntry, "id" | "createdAt" | "userId">>
  ): Promise<string> {
    const clean = Object.fromEntries(
      Object.entries(progress).filter(([, v]) => v !== undefined && v !== null && v !== "")
    );
    const docRef = await addDoc(userCol(userId, "bodyProgress"), {
      userId,
      ...clean,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getBodyProgressHistory(userId: string, max = 60): Promise<BodyProgressEntry[]> {
    const q = query(
      userCol(userId, "bodyProgress"),
      orderBy("createdAt", "desc"),
      fsLimit(max)
    );
    const snap = await getDocs(q);
    const entries = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BodyProgressEntry);

    // Migração automática removida (Firebase Storage desativado)

    return entries;
  },

  async deleteBodyProgress(userId: string, entryId: string) {
    await deleteDoc(doc(db, "users", userId, "bodyProgress", entryId));
  },

  // ── Goals ──────────────────────────────────────────────────────────────────

  async getGoals(userId: string): Promise<GoalsData | null> {
    const snap = await getDocs(userCol(userId, "meta"));
    const goalsDoc = snap.docs.find((d) => d.id === "goals");
    return goalsDoc ? (goalsDoc.data() as GoalsData) : null;
  },

  async saveGoals(userId: string, goals: GoalsData) {
    const clean = Object.fromEntries(
      Object.entries(goals).filter(([, v]) => v !== undefined)
    );
    await setDoc(
      doc(db, "users", userId, "meta", "goals"),
      { ...clean, updatedAt: Timestamp.now() },
      { merge: true }
    );
  },

  // ── Meals ──────────────────────────────────────────────────────────────────

  async addMeal(userId: string, meal: Omit<MealEntry, "id" | "createdAt">): Promise<string> {
    const clean = Object.fromEntries(
      Object.entries(meal).filter(([, v]) => v !== undefined)
    );
    const docRef = await addDoc(userCol(userId, "meals"), {
      ...clean,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getTodayMeals(userId: string): Promise<MealEntry[]> {
    const today = startOfToday();
    const todayTimestamp = Timestamp.fromMillis(today);
    const q = query(
      userCol(userId, "meals"),
      where("createdAt", ">=", todayTimestamp),
      orderBy("createdAt", "asc")
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as MealEntry);
  },

  // ── Water ──────────────────────────────────────────────────────────────────

  async addWater(userId: string, amountMl: number): Promise<string> {
    const docRef = await addDoc(userCol(userId, "waterLogs"), {
      amountMl,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getTodayWater(userId: string): Promise<number> {
    const today = startOfToday();
    const todayTimestamp = Timestamp.fromMillis(today);
    const q = query(
      userCol(userId, "waterLogs"),
      where("createdAt", ">=", todayTimestamp)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Omit<WaterLogEntry, "id">)
      .reduce((sum, w) => sum + (w.amountMl || 0), 0);
  },

  async getWaterHistory(userId: string, days = 14): Promise<WaterLogEntry[]> {
    const cutoff = Timestamp.fromMillis(Date.now() - days * 24 * 60 * 60 * 1000);
    const q = query(
      userCol(userId, "waterLogs"),
      where("createdAt", ">=", cutoff),
      orderBy("createdAt", "desc"),
      fsLimit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as WaterLogEntry);
  },

  async getLast7DaysMeals(userId: string): Promise<MealEntry[]> {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const cutoffTimestamp = Timestamp.fromMillis(cutoff);
    const q = query(
      userCol(userId, "meals"),
      where("createdAt", ">=", cutoffTimestamp),
      orderBy("createdAt", "desc"),
      fsLimit(100) // Limite de 100 refeições nos últimos 7 dias
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as MealEntry);
  },

  async getLast7DaysWater(userId: string): Promise<{ amountMl: number; createdAt: Timestamp }[]> {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const cutoffTimestamp = Timestamp.fromMillis(cutoff);
    const q = query(
      userCol(userId, "waterLogs"),
      where("createdAt", ">=", cutoffTimestamp),
      orderBy("createdAt", "desc"),
      fsLimit(100) // Limite de 100 registros nos últimos 7 dias
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as { amountMl: number; createdAt: Timestamp });
  },

  // ── Reminder AI suggestion ────────────────────────────────────────────────

  async getReminderAiSuggestion(userId: string): Promise<{ suggestion: string; detailedPlan: string; updatedAt: Timestamp } | null> {
    const snap = await getDoc(doc(db, "users", userId, "meta", "reminderAiSuggestion"));
    return snap.exists() ? (snap.data() as { suggestion: string; detailedPlan: string; updatedAt: Timestamp }) : null;
  },

  async saveReminderAiSuggestion(userId: string, suggestion: string, detailedPlan: string) {
    await setDoc(
      doc(db, "users", userId, "meta", "reminderAiSuggestion"),
      { suggestion, detailedPlan, updatedAt: Timestamp.now() },
      { merge: true }
    );
  },

  async clearReminderAiSuggestion(userId: string) {
    await setDoc(
      doc(db, "users", userId, "meta", "reminderAiSuggestion"),
      { suggestion: null, detailedPlan: null, updatedAt: Timestamp.now() },
      { merge: true }
    );
  },

  // ── Nutrition recommendation ───────────────────────────────────────────────

  async saveNutritionRecommendation(userId: string, content: string) {
    await setDoc(
      doc(db, "users", userId, "meta", "nutritionRecommendation"),
      { content, updatedAt: Timestamp.now() },
      { merge: true }
    );
  },

  async getNutritionRecommendation(userId: string): Promise<{ content: string; updatedAt: Timestamp } | null> {
    const snap = await getDocs(userCol(userId, "meta"));
    const recDoc = snap.docs.find((d) => d.id === "nutritionRecommendation");
    return recDoc ? (recDoc.data() as { content: string; updatedAt: Timestamp }) : null;
  },

  // ── Chat ───────────────────────────────────────────────────────────────────

  async addChatMessage(userId: string, role: "user" | "assistant", content: string): Promise<string> {
    const docRef = await addDoc(userCol(userId, "chatMessages"), {
      role,
      content,
      createdAt: Timestamp.now(),
    });
    return docRef.id;
  },

  async getChatHistory(userId: string, max = 50): Promise<ChatMessageEntry[]> {
    const q = query(userCol(userId, "chatMessages"), orderBy("createdAt", "desc"), fsLimit(max));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as ChatMessageEntry)
      .reverse();
  },

  async clearChatHistory(userId: string) {
    // Limitar a 100 por vez para evitar timeouts em chats longos
    const q = query(userCol(userId, "chatMessages"), fsLimit(100));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    // Se ainda houver mais, deletar em lotes
    if (snap.docs.length === 100) {
      const remaining = await getDocs(q);
      await Promise.all(remaining.docs.map((d) => deleteDoc(d.ref)));
    }
  },

  // ── Reminders ──────────────────────────────────────────────────────────────

  async getReminderConfigs(userId: string): Promise<ReminderConfig[]> {
    const colRef = userCol(userId, "reminders");
    const q = query(colRef);
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReminderConfig));
  },

  subscribeToReminders(userId: string, callback: (configs: ReminderConfig[]) => void) {
    const colRef = userCol(userId, "reminders");
    return onSnapshot(colRef, (snapshot) => {
      const configs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReminderConfig));
      callback(configs);
    });
  },

  async saveAllReminders(userId: string, configs: ReminderConfig[]) {
    const batch = writeBatch(db);
    configs.forEach(config => {
      const docRef = doc(db, "users", userId, "reminders", config.id);
      batch.set(docRef, config, { merge: true });
    });
    await batch.commit();
  },

  async updateReminderConfig(userId: string, config: Partial<ReminderConfig> & { id: string }) {
    const docRef = doc(db, "users", userId, "reminders", config.id);
    await setDoc(docRef, config, { merge: true });
  },

  async deleteReminderConfig(userId: string, reminderId: string) {
    await deleteDoc(doc(db, "users", userId, "reminders", reminderId));
  },

  async updateReminder(userId: string, reminderId: string, updates: Partial<ReminderConfig>) {
    const docRef = doc(db, "users", userId, "reminders", reminderId);
    await updateDoc(docRef, updates);
  }
};

// Exportar funções auxiliares para uso em outros componentes
export const dateHelpers = {
  getCurrentWeekNumber,
  startOfWeek,
};
