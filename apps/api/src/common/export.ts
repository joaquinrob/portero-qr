import { StreamableFile } from '@nestjs/common';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { toCsv } from './csv';

export type ExportFormat = 'xlsx' | 'pdf' | 'csv';

const CONTENT_TYPE: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

export interface ExportColumn<T> {
  header: string;
  width: number;
  value: (row: T) => string | number | null;
}

export interface ExportOptions<T> {
  title: string;
  subtitle?: string;
  fileName: string;
  columns: ExportColumn<T>[];
  rows: T[];
}

/** Arma el reporte en el formato pedido y lo devuelve listo para descargar. */
export async function exportFile<T>(format: ExportFormat, opts: ExportOptions<T>): Promise<StreamableFile> {
  const buffer = format === 'pdf' ? await toPdf(opts) : format === 'csv' ? toCsv(opts) : await toXlsx(opts);
  return new StreamableFile(buffer, {
    type: CONTENT_TYPE[format],
    disposition: `attachment; filename="${opts.fileName}.${format}"`,
    length: buffer.length,
  });
}

async function toXlsx<T>({ title, columns, rows }: ExportOptions<T>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Portero QR';
  const ws = wb.addWorksheet(title.slice(0, 31));
  ws.columns = columns.map((c, i) => ({ header: c.header, key: `c${i}`, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of rows) {
    ws.addRow(Object.fromEntries(columns.map((c, i) => [`c${i}`, c.value(row) ?? ''])));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function toPdf<T>({ title, subtitle, columns, rows }: ExportOptions<T>): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const usable = doc.page.width - left - doc.page.margins.right;
    const totalWidth = columns.reduce((s, c) => s + c.width, 0);
    const widths = columns.map((c) => (c.width / totalWidth) * usable);
    const bottom = () => doc.page.height - doc.page.margins.bottom;

    const drawRow = (cells: string[], bold: boolean) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5);
      const height = Math.max(...cells.map((t, i) => doc.heightOfString(t, { width: widths[i] - 6 }))) + 8;
      if (doc.y + height > bottom()) {
        doc.addPage();
        if (!bold) drawRow(columns.map((c) => c.header), true);
      }
      const y = doc.y;
      let x = left;
      cells.forEach((text, i) => {
        doc.text(text, x + 3, y + 4, { width: widths[i] - 6 });
        x += widths[i];
      });
      doc
        .moveTo(left, y + height)
        .lineTo(left + usable, y + height)
        .strokeColor(bold ? '#18191d' : '#e3dfd4')
        .lineWidth(bold ? 1 : 0.5)
        .stroke();
      doc.y = y + height;
    };

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#18191d').text(title);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#6b6b70')
      .text([subtitle, `Generado el ${formatDateTime(new Date())} · ${rows.length} registros`].filter(Boolean).join(' · '));
    doc.moveDown(0.8).fillColor('#18191d');

    drawRow(columns.map((c) => c.header), true);
    if (!rows.length) {
      doc.moveDown().font('Helvetica').fontSize(9).text('No hay registros para los filtros elegidos.', left);
    }
    for (const row of rows) drawRow(columns.map((c) => String(c.value(row) ?? '')), false);
    doc.end();
  });
}

/** Fecha y hora de Argentina para los reportes (la API trabaja en UTC). */
export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return '';
  return date.toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}
