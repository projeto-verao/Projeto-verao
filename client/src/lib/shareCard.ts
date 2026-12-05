// ─── Cartão de conquista compartilhável ─────────────────────────────────────
// Gera uma imagem (1080×1350) do treino concluído usando Canvas, sem
// dependências externas, e compartilha via Web Share API (com arquivos)
// ou faz download como fallback.

export interface WorkoutCardData {
  userName: string;
  date: Date;
  durationText: string;
  percentCompleted: number;
  exercisesDone: number;
  exercisesTotal: number;
}

function motivationalLine(percent: number): string {
  if (percent >= 100) return "Treino completo. Disciplina é tudo.";
  if (percent >= 51) return "Mais da metade feito. Consistência vence.";
  return "Todo treino conta. Amanhã tem mais.";
}

function drawCard(data: WorkoutCardData): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas não suportado neste dispositivo");

  // Fundo — gradiente escuro
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#101014");
  bg.addColorStop(1, "#1d1d24");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Brilho decorativo laranja
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 40, W * 0.85, H * 0.12, 520);
  glow.addColorStop(0, "rgba(249, 115, 22, 0.35)");
  glow.addColorStop(1, "rgba(249, 115, 22, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const centerX = W / 2;
  ctx.textAlign = "center";

  // Marca
  ctx.fillStyle = "#f97316";
  ctx.font = "700 40px Arial, sans-serif";
  ctx.fillText("P R O J E T O   V E R Ã O", centerX, 150);

  // Título
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 92px Arial, sans-serif";
  ctx.fillText("TREINO", centerX, 330);
  ctx.fillText("CONCLUÍDO!", centerX, 440);

  // Percentual em destaque
  ctx.fillStyle = "#f97316";
  ctx.font = "900 210px Arial, sans-serif";
  ctx.fillText(`${data.percentCompleted}%`, centerX, 700);

  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.font = "600 34px Arial, sans-serif";
  ctx.fillText("do treino de hoje", centerX, 760);

  // Estatísticas
  const stats: [string, string][] = [
    ["TEMPO", data.durationText],
    ["EXERCÍCIOS", `${data.exercisesDone}/${data.exercisesTotal}`],
    [
      "DATA",
      data.date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    ],
  ];
  const colW = W / 3;
  stats.forEach(([label, value], i) => {
    const x = colW * i + colW / 2;
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 52px Arial, sans-serif";
    ctx.fillText(value, x, 920);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "700 26px Arial, sans-serif";
    ctx.fillText(label, x, 970);
  });

  // Linha motivacional
  ctx.fillStyle = "#ffffff";
  ctx.font = "italic 600 40px Arial, sans-serif";
  ctx.fillText(`"${motivationalLine(data.percentCompleted)}"`, centerX, 1100);

  // Rodapé
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "600 30px Arial, sans-serif";
  const firstName = data.userName.split(" ")[0] || "Atleta";
  ctx.fillText(
    `${firstName} • ${data.date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}`,
    centerX,
    1240
  );

  return canvas;
}

export async function shareWorkoutCard(
  data: WorkoutCardData
): Promise<"shared" | "downloaded"> {
  const canvas = drawCard(data);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png")
  );
  if (!blob) throw new Error("Não foi possível gerar a imagem");

  const file = new File([blob], "projeto-verao-treino.png", { type: "image/png" });

  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
  };
  if (nav.canShare && nav.canShare({ files: [file] }) && navigator.share) {
    await navigator.share({
      files: [file],
      title: "Treino concluído — Projeto Verão",
      text: "Treino de hoje concluído! 💪 #ProjetoVerão",
    });
    return "shared";
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "projeto-verao-treino.png";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
