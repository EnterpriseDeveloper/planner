import { z } from "zod";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { askOpenAI } from "./openai";
import { planSessions } from "./approved-plan";
import { suggestSlots } from "./scheduling";
import { absence, availability, programTopic, schedule } from "./validation";

const recommendation = z.object({
  index: z.number().int().nonnegative(),
  topic: z.string().trim().min(1).max(240).nullish(),
  reason: z.string().trim().min(1).max(500).optional(),
});

function readList<T>(schema: z.ZodType<T>, value: unknown): T[] {
  return z.array(schema).safeParse(value).data ?? [];
}

export async function scheduleSuggestions(request: Request) {
  const data = await readBody(request, schedule);
  const db = getDb();
  const lecturerIds = [...new Set(data.lecturer_ids ?? (data.lecturer_id ? [data.lecturer_id] : []))];
  const [participant, lecturers, program, booked] = await Promise.all([
    db.participant.findUniqueOrThrow({ where: { id: data.participant_id } }),
    lecturerIds.length ? db.lecturer.findMany({ where: { id: { in: lecturerIds } } }) : [],
    data.program_id ? db.program.findUniqueOrThrow({ where: { id: data.program_id } }) : null,
    db.event.findMany({
      where: {
        date: { gte: data.start_date, lte: data.end_date },
        OR: [
          { participant_id: data.participant_id },
          ...(lecturerIds.length ? [{ lecturer_id: { in: lecturerIds } }] : []),
        ],
      },
      select: { date: true, start_time: true, end_time: true, lecturer_id: true, participant_id: true },
    }),
  ]);

  if (lecturers.length !== lecturerIds.length) throw new HttpError(404, "Dozent nicht gefunden");

  const topics = readList(programTopic, program?.topics);
  const plan = planSessions({
    approvedUnits: data.approved_ue,
    programUnits: program?.total_ue,
    duration: data.duration_minutes,
    fallbackCount: data.sessions_count,
    topics,
  });
  if (plan.count > 250) throw new HttpError(422, "Pro Planung sind höchstens 250 Termine möglich.");
  if (!plan.count) return json({ suggestions: [], message: "Die genehmigten UE reichen für keinen vollständigen Termin." });

  const startDate = participant.program_start && participant.program_start > data.start_date
    ? participant.program_start : data.start_date;
  const endDate = participant.program_end && participant.program_end < data.end_date
    ? participant.program_end : data.end_date;
  const participantBlocked = readList(absence, participant.unavailabilities);
  const participantHours = readList(availability, participant.availabilities);
  const lecturersById = new Map(lecturers.map((lecturer) => [lecturer.id, lecturer]));
  const slots = (lecturerIds.length ? lecturerIds : [null]).flatMap((lecturerId) => {
    const lecturer = lecturerId ? lecturersById.get(lecturerId) : undefined;
    return suggestSlots({
      startDate, endDate, duration: data.duration_minutes,
      participantHours,
      lecturerHours: lecturer ? readList(availability, lecturer.availabilities) : undefined,
      blocked: [...participantBlocked, ...readList(absence, lecturer?.unavailabilities)],
      booked: booked.filter((item) =>
        item.participant_id === participant.id || (lecturerId !== null && item.lecturer_id === lecturerId)),
    }).map((slot) => ({ ...slot, lecturer_id: lecturerId }));
  });
  if (!slots.length) return json({ suggestions: [], message: "Keine verfügbaren Zeitslots gefunden" });

  const chronological = (first: typeof slots[number], second: typeof slots[number]) =>
    first.date.localeCompare(second.date) || first.start_time.localeCompare(second.start_time);
  slots.sort(chronological);
  const curriculum = data.curriculum_text || program?.raw_content;
  const candidates = slots.slice(0, Math.max(50, plan.count * 2));
  const result = await askOpenAI(
    "Wähle passende Unterrichtstermine ausschließlich anhand der vorgegebenen Slot-Indizes. Verteile Termine möglichst gleichmäßig über die verfügbaren Tage. Gib ein JSON-Objekt mit suggestions zurück. Jedes Element hat index, reason und optional topic. Bei vorgegebener Themenfolge vergibt das System die Themen; gib dann keine eigenen Themen an.",
    {
      count: plan.count, durationMinutes: data.duration_minutes,
      approvedUnits: plan.budget, adjustmentFactor: plan.adjustment,
      curriculum, topicSequence: plan.assignTopics(plan.count),
      options: candidates.map(({ date, start_time, end_time }, index) => ({ index, date, start_time, end_time })),
    },
  );
  const ranked = z.object({ suggestions: z.array(recommendation) }).safeParse(result).data?.suggestions ?? [];
  type Suggestion = typeof slots[number] & {
    participant_id: string;
    reason: string;
    topic: string | null;
    ue_count: number;
  };

  function selectSlots(recommendations: typeof ranked) {
    const selected: Suggestion[] = [];
    const assigned = new Map<string | null, number>();
    function add(slot: typeof slots[number] | undefined, choice?: z.infer<typeof recommendation>) {
      if (!slot || selected.some((item) =>
        item.date === slot.date && item.start_time < slot.end_time && item.end_time > slot.start_time)) return;
      selected.push({
        ...slot,
        participant_id: data.participant_id,
        reason: choice?.reason ?? "Verfügbarer Zeitslot basierend auf Verfügbarkeit",
        topic: curriculum ? choice?.topic ?? null : null,
        ue_count: data.duration_minutes / 45,
      });
      assigned.set(slot.lecturer_id, (assigned.get(slot.lecturer_id) ?? 0) + 1);
    }

    for (const choice of recommendations) {
      if (selected.length >= plan.count) break;
      add(candidates[choice.index], choice);
    }
    for (let index = 0; index < slots.length && selected.length < plan.count;) {
      let end = index + 1;
      while (end < slots.length && chronological(slots[index], slots[end]) === 0) end++;
      const preferred = slots.slice(index, end).reduce((first, second) =>
        (assigned.get(first.lecturer_id) ?? 0) <= (assigned.get(second.lecturer_id) ?? 0) ? first : second);
      add(preferred);
      index = end;
    }
    return selected;
  }

  let selected = selectSlots(ranked);
  if (ranked.length && selected.length < plan.count) {
    // All slots have the same duration, so chronological selection maximizes usable sessions.
    const fallback = selectSlots([]);
    if (fallback.length > selected.length) selected = fallback;
  }
  selected.sort(chronological);
  const allocatedTopics = plan.assignTopics(selected.length);
  const suggestions = selected.map((slot, index) => ({
    ...slot, topic: allocatedTopics[index] ?? slot.topic,
  }));
  return json({ suggestions });
}
