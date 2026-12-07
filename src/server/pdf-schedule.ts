import { breakTextIntoLines, PageSizes, PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { PDFFont } from "pdf-lib";

type ScheduleEvent = {
  date: string;
  start_time: string;
  end_time: string;
  title: string;
  lecturer?: { name: string } | null;
  participant?: { name: string } | null;
};

const dateLabel = new Intl.DateTimeFormat("de-DE", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const exportDate = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin",
});
const exportTime = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin",
});

const columns = ["Datum", "Uhrzeit", "Titel", "Dozent", "Teilnehmer"];
const [pageWidth, pageHeight] = PageSizes.A4;
const millimeter = 72 / 25.4;
const widths = [45, 25, 40, 35, 35].map((width) => width * millimeter);
const tableWidth = widths.reduce((total, width) => total + width, 0);
const tableX = (pageWidth - tableWidth) / 2;
const headingX = 20 * millimeter + 6;
const marginBottom = 20 * millimeter;
const headerHeight = 28;
const fontSize = 9;
const lineHeight = 12;
const cellPadding = 6;
const violet = rgb(79 / 255, 70 / 255, 229 / 255);
const border = rgb(231 / 255, 229 / 255, 228 / 255);
const alternate = rgb(245 / 255, 245 / 255, 244 / 255);
const muted = rgb(120 / 255, 113 / 255, 108 / 255);
const foreground = rgb(28 / 255, 25 / 255, 23 / 255);
const white = rgb(1, 1, 1);
const black = rgb(0, 0, 0);

export function schedulePdfFilename(exportedAt: Date) {
  return "termine_" + exportDate.format(exportedAt).split(".").reverse().join("") + ".pdf";
}

export async function renderSchedulePdf({ events, title, period, exportedAt }: {
  events: ScheduleEvent[];
  title: string;
  period: string | null;
  exportedAt: Date;
}) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(font.getCharacterSet());
  function display(text: string) {
    return Array.from(text.replace(/\s/g, " "), (character) =>
      supported.has(character.codePointAt(0)!) ? character : "?").join("");
  }

  function wrap(text: string, width: number, face: PDFFont, size: number) {
    const measure = (value: string) => face.widthOfTextAtSize(value, size);
    return breakTextIntoLines(display(text), [" "], width, measure).flatMap((line) => {
      if (measure(line) <= width) return [line];
      const fragments: string[] = [];
      let fragment = "";
      for (const character of line) {
        if (fragment && measure(fragment + character) > width) {
          fragments.push(fragment);
          fragment = "";
        }
        fragment += character;
      }
      return [...fragments, fragment];
    });
  }

  const rows = events.length ? events.map((event) => [
    dateLabel.format(new Date(event.date + "T00:00:00Z")),
    event.start_time + " - " + event.end_time,
    event.title,
    event.lecturer?.name ?? "-",
    event.participant?.name ?? "-",
  ]) : [["Keine Termine gefunden", "", "", "", ""]];

  function writeHeading(page: ReturnType<PDFDocument["addPage"]>) {
    const titleLines = wrap(title, pageWidth - 2 * headingX, bold, 18);
    page.drawText(titleLines.join("\n"), {
      x: headingX, y: pageHeight - 80.69, size: 18, font: bold, lineHeight: 22, color: foreground,
    });
    const extraTitleHeight = Math.max(0, titleLines.length - 1) * 22;
    const subtitleY = pageHeight - 108.86 - extraTitleHeight;
    page.drawText("Bildungsakademie Kiel", { x: headingX, y: subtitleY, size: 10, font, color: muted });
    if (period) page.drawText(period, { x: headingX, y: subtitleY - 38, size: 10, font, color: black });
    return pageHeight - 139.21 - extraTitleHeight - (period ? 26.17 : 0);
  }

  let page = document.addPage(PageSizes.A4);
  let top = writeHeading(page);

  function drawCell(text: string, x: number, width: number, height: number, fill: ReturnType<typeof rgb>,
    face: PDFFont, size: number, textColor: ReturnType<typeof rgb>, inset: number) {
    page.drawRectangle({
      x, y: top - height, width, height, color: fill, borderColor: border, borderWidth: 0.5,
    });
    if (text) page.drawText(text, {
      x: x + cellPadding, y: top - inset, font: face, size, color: textColor, lineHeight,
    });
  }

  function drawHeader() {
    let x = tableX;
    columns.forEach((column, index) => {
      const width = widths[index];
      drawCell(column, x, width, headerHeight, violet, bold, 10, white, 18);
      x += width;
    });
    top -= headerHeight;
  }

  drawHeader();
  for (const [rowIndex, row] of rows.entries()) {
    const cells = row.map((text, col) => {
      const width = widths[col] - 2 * cellPadding;
      const measured = font.widthOfTextAtSize(display(text), fontSize);
      // Keep full German dates on one line whenever a small adjustment suffices.
      const size = col === 0 && measured > width ? Math.max(8, fontSize * width / measured) : fontSize;
      return { size, lines: wrap(text, width + 0.0001, font, size) };
    });
    const lines = Math.max(1, ...cells.map((cell) => cell.lines.length));
    const fill = rowIndex % 2 ? alternate : white;
    let offset = 0;
    while (offset < lines) {
      const footerSpace = rowIndex === rows.length - 1 ? 39 : 0;
      const available = Math.floor((top - marginBottom - footerSpace) / lineHeight) - 1;
      if (available < 1 || (offset === 0 && lines > available && top < pageHeight / 2)) {
        page = document.addPage(PageSizes.A4);
        top = pageHeight - marginBottom;
        drawHeader();
        continue;
      }

      const lineCount = Math.min(lines - offset, available);
      const height = (lineCount + 1) * lineHeight;
      let x = tableX;
      cells.forEach((cell, index) => {
        const width = widths[index];
        drawCell(cell.lines.slice(offset, offset + lineCount).join("\n"),
          x, width, height, fill, font, cell.size, black, 15);
        x += width;
      });
      top -= height;
      offset += lineCount;

      if (offset < lines) {
        page = document.addPage(PageSizes.A4);
        top = pageHeight - marginBottom;
        drawHeader();
      }
    }
  }

  page.drawText(
    "Erstellt am " + exportDate.format(exportedAt) + " um " + exportTime.format(exportedAt)
      + " Uhr | " + events.length + " Termine",
    { x: headingX, y: top - 38.35, size: 10, font, color: muted },
  );
  return new Uint8Array(await document.save());
}
