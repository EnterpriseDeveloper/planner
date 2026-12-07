import { z } from "zod";

const content = z.object({
  output: z.array(z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

export async function askOpenAI(instructions: string, input: unknown): Promise<unknown> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return undefined;
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-5.2",
        instructions,
        input: JSON.stringify(input),
        store: false,
        text: { format: { type: "json_object" } },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return undefined;
    const parsed = content.safeParse(await response.json());
    const text = parsed.data?.output.flatMap((item) => item.content ?? [])
      .find((item) => item.type === "output_text")?.text;
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

const topicsResponse = z.object({
  topics: z.array(z.object({
    title: z.string().trim().min(1).max(240),
    description: z.string().max(8000).nullish(),
    suggested_ue: z.number().int().min(1).max(500),
  })).max(250),
});

export async function extractProgramTopics(raw: string | null | undefined) {
  if (!raw) return [];
  const response = await askOpenAI(
    "Analysiere diesen Lehrplan. Gib ein JSON-Objekt mit topics zurück. Jedes Thema enthält title, description und suggested_ue als positive ganze Zahl (Einheiten von 45 Minuten).",
    { curriculum: raw },
  );
  return (topicsResponse.safeParse(response).data?.topics ?? []).map(
    (topic, order) => ({ ...topic, order }),
  );
}
