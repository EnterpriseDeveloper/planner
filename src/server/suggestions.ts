import { z } from "zod";
import { getDb } from "./db";
import { json, readBody } from "./http";
import { askOpenAI } from "./openai";
import { suggestSlots } from "./scheduling";
import { absence, schedule } from "./validation";

const recommendation = z.object({
  index: z.number().int().nonnegative(),
  topic: z.string().trim().min(1).max(240).nullish(),
  reason: z.string().trim().min(1).max(500).optional(),
});

export async function scheduleSuggestions(request: Request) {
  const data = await readBody(request, schedule);
  const db = getDb();
  const [participant, lecturer, program, booked] = await Promise.all([
    db.participant.findUniqueOrThrow({ where: { id: data.participant_id } }),
    data.lecturer_id ? db.lecturer.findUniqueOrThrow({ where: { id: data.lecturer_id } }) : null,
    data.program_id ? db.program.findUniqueOrThrow({ where: { id: data.program_id } }) : null,
    db.event.findMany({
      where: {
        date: { gte: data.start_date, lte: data.end_date },
        OR: [
          { participant_id: data.participant_id },
          ...(data.lecturer_id ? [{ lecturer_id: data.lecturer_id }] : []),
        ],
      },
      select: { date: true, start_time: true, end_time: true },
    }),
  ]);

  const startDate = participant.program_start && participant.program_start > data.start_date
    ? participant.program_start : data.start_date;
  const endDate = participant.program_end && participant.program_end < data.end_date
    ? participant.program_end : data.end_date;
  const blocked = [participant.unavailabilities, lecturer?.unavailabilities]
    .flatMap((value) => z.array(absence).safeParse(value).data ?? []);
  const slots = suggestSlots({ startDate, endDate, duration: data.duration_minutes, blocked, booked });
  if (!slots.length) return json({ suggestions: [], message: "Keine verfügbaren Zeitslots gefunden" });

  const curriculum = data.curriculum_text || program?.raw_content;
  const candidates = slots.slice(0, Math.max(50, data.sessions_count * 2));
  const result = await askOpenAI(
    "Wähle passende Unterrichtstermine ausschließlich anhand der vorgegebenen Slot-Indizes. Verteile Termine möglichst gleichmäßig über die verfügbaren Tage. Gib ein JSON-Objekt mit suggestions zurück. Jedes Element hat index, reason und optional topic. Verwende Themen nur wenn ein Lehrplan vorliegt.",
    {
      count: data.sessions_count, durationMinutes: data.duration_minutes,
      approvedUnits: data.approved_ue, curriculum, topics: program?.topics,
      options: candidates.map((slot, index) => ({ index, ...slot })),
    },
  );
  const ranked = z.object({ suggestions: z.array(recommendation) }).safeParse(result).data?.suggestions ?? [];
  const selected: (typeof slots[number] & {
    lecturer_id: string | null;
    participant_id: string;
    reason: string;
    topic: string | null;
    ue_count: number;
  })[] = [];

  function add(slot: typeof slots[number] | undefined, choice?: z.infer<typeof recommendation>) {
    if (!slot || selected.some((item) =>
      item.date === slot.date && item.start_time < slot.end_time && item.end_time > slot.start_time)) return;
    selected.push({
      ...slot,
      lecturer_id: data.lecturer_id ?? null,
      participant_id: data.participant_id,
      reason: choice?.reason ?? "Verfügbarer Zeitslot basierend auf Verfügbarkeit",
      topic: curriculum || program ? choice?.topic ?? null : null,
      ue_count: Math.floor(data.duration_minutes / 45),
    });
  }

  for (const choice of ranked) {
    if (selected.length >= data.sessions_count) break;
    add(candidates[choice.index], choice);
  }
  for (const slot of slots) {
    if (selected.length >= data.sessions_count) break;
    add(slot);
  }
  selected.sort((first, second) =>
    first.date.localeCompare(second.date) || first.start_time.localeCompare(second.start_time));
  return json({ suggestions: selected });
}
