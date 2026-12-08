import type { Scope } from "./access";
import ExcelJS from "exceljs";
import { renderSchedulePdf, schedulePdfFilename } from "./pdf-schedule";
import { getDb } from "./db";
import { eventFilter, eventOrder } from "./events";
import { HttpError } from "./http";
import { toMinutes } from "./scheduling";

const dateLabel = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const reportDateTime = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
});
const weekdays = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const widths = [12, 12, 8, 8, 12, 20, 18, 18];
const columns = ["Datum", "Wochentag", "Von", "Bis", "Dauer (Min)", "Titel", "Dozent", "Teilnehmer"];
type Row = (string | number)[];

async function excel(rows: Row[], totalMinutes: number, exportedAt: Date) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Termine");
  sheet.columns = columns.map((header, index) => ({ header, width: widths[index] }));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.addRows(rows);
  const line = { style: "thin", color: { argb: "FFE7E5E4" } } as const;
  const border = { top: line, left: line, bottom: line, right: line };
  sheet.eachRow((row, number) => row.eachCell({ includeEmpty: true }, (cell) => {
    const header = number === 1;
    cell.font = header ? { bold: true, color: { argb: "FFFFFFFF" }, size: 11 } : { size: 10 };
    cell.alignment = { vertical: "middle", horizontal: header ? "center" : "left" };
    cell.border = border;
    if (header || number % 2 === 0) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: header ? "FF4F46E5" : "FFF5F5F4" } };
    }
  }));
  const summary = workbook.addWorksheet("Zusammenfassung");
  summary.columns = [{ width: 44 }, { width: 27 }];
  summary.getCell("A1").value = "Bildungsakademie Kiel - Terminübersicht";
  summary.getCell("A1").font = { bold: true, size: 14 };
  summary.getCell("A3").value = "Erstellt am:";
  summary.getCell("B3").value = reportDateTime.format(exportedAt).replace(", ", " ");
  summary.getCell("A4").value = "Anzahl Termine:";
  summary.getCell("B4").value = rows.length;
  summary.getCell("A5").value = "Gesamt UE:";
  summary.getCell("B5").value = (totalMinutes / 45).toFixed(1) + " UE (" + totalMinutes + " Min)";
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function exportSchedule(request: Request, scope: Scope, format: string) {
  if (format !== "pdf" && format !== "excel") throw new HttpError(404, "Format nicht gefunden");
  const db = getDb();
  const where = eventFilter(request, scope);
  const events = await db.event.findMany({
    where,
    include: { lecturer: { select: { name: true } }, participant: { select: { name: true } } },
    orderBy: eventOrder,
  });
  let data: Uint8Array<ArrayBuffer>;
  const exportedAt = new Date();
  const pdfFilename = schedulePdfFilename(exportedAt);
  let filename = pdfFilename.replace(/\.pdf$/, ".xlsx");
  if (format === "excel") {
    const rows = events.map((item) => {
      const day = new Date(item.date + "T00:00:00Z");
      return [
        dateLabel.format(day), weekdays[day.getUTCDay()], item.start_time, item.end_time,
        toMinutes(item.end_time) - toMinutes(item.start_time), item.title,
        item.lecturer?.name ?? "-", item.participant?.name ?? "-",
      ];
    });
    const totalMinutes = events.reduce(
      (total, event) => total + toMinutes(event.end_time) - toMinutes(event.start_time), 0,
    );
    data = await excel(rows, totalMinutes, exportedAt);
  } else {
    const params = new URL(request.url).searchParams;
    const participantId = params.get("participant_id");
    const lecturerId = params.get("lecturer_id");
    const participant = participantId
      ? await db.participant.findUnique({ where: { id: participantId, ...scope }, select: { name: true } })
      : null;
    const lecturer = !participant && lecturerId
      ? await db.lecturer.findUnique({ where: { id: lecturerId, ...scope }, select: { name: true } })
      : null;
    const person = participant ?? lecturer;
    const start = params.get("start_date");
    const end = params.get("end_date");
    const period = start || end ? "Zeitraum: " + (start ?? "Anfang") + " bis " + (end ?? "Ende") : null;
    data = await renderSchedulePdf({
      events, title: person ? "Termine: " + person.name : "Terminübersicht", period, exportedAt,
    });
    filename = pdfFilename;
  }
  return new Response(data, {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
