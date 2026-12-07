import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { getDb } from "./db";
import { eventFilter, eventOrder } from "./events";
import { HttpError } from "./http";
import { toMinutes } from "./scheduling";

const dateLabel = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" });
const columns = ["Datum", "Wochentag", "Von", "Bis", "Dauer (Min)", "Titel", "Dozent", "Teilnehmer"];
type Row = (string | number)[];

async function excel(rows: Row[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Termine");
  sheet.columns = columns.map((header, index) => ({ header, width: index < 5 ? 15 : 30 }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.addRows(rows);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

async function pdf(rows: Row[]) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const supported = new Set(font.getCharacterSet());
  const display = (cell: string | number) => Array.from(String(cell), (character) =>
    supported.has(character.codePointAt(0)!) ? character : "?"
  ).join("");
  const widths = [70, 65, 38, 38, 62, 166, 112, 145];
  const drawRows = [columns, ...rows];
  for (let offset = 1; offset < drawRows.length || offset === 1; offset += 28) {
    const page = document.addPage([842, 595]);
    page.drawText("Terminübersicht · Bildungsakademie Kiel", { x: 38, y: 551, size: 18, font });
    [columns, ...drawRows.slice(offset, offset + 28)].forEach((row, i) => {
      let x = 38;
      row.forEach((value, j) => {
        let text = display(value);
        if (font.widthOfTextAtSize(text, 9) > widths[j] - 8) {
          do { text = text.slice(0, -1); }
          while (font.widthOfTextAtSize(text + "…", 9) > widths[j] - 8);
          text += "…";
        }
        page.drawText(text, { x, y: 518 - i * 16, size: 9, font });
        x += widths[j];
      });
    });
  }
  return new Uint8Array(await document.save());
}

export async function exportSchedule(request: Request, format: string) {
  if (format !== "pdf" && format !== "excel") throw new HttpError(404, "Format nicht gefunden");
  const events = await getDb().event.findMany({
    where: eventFilter(request),
    include: { lecturer: { select: { name: true } }, participant: { select: { name: true } } },
    orderBy: eventOrder,
  });
  const rows = events.map((item) => {
    const day = new Date(item.date + "T00:00:00Z");
    return [
      dateLabel.format(day), weekday.format(day), item.start_time, item.end_time,
      toMinutes(item.end_time) - toMinutes(item.start_time), item.title,
      item.lecturer?.name ?? "", item.participant?.name ?? "",
    ];
  });
  const data = await (format === "pdf" ? pdf(rows) : excel(rows));
  return new Response(data, {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="termine.' + (format === "pdf" ? "pdf" : "xlsx") + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
