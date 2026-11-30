// CSV sin dependencias (aparte de export.ts para poder testearlo sin cargar pdfkit).

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | null;
}

/**
 * CSV con `;` y BOM UTF-8: así lo abre bien Excel con configuración regional de Argentina (coma decimal)
 * y no se rompen las tildes. Los campos con `;`, comillas o saltos de línea van entre comillas.
 */
export function toCsv<T>({ columns, rows }: { columns: CsvColumn<T>[]; rows: T[] }): Buffer {
  const cell = (v: string | number | null) => {
    const text = v === null || v === undefined ? '' : String(v);
    // Evita que Excel interprete el texto como fórmula (inyección CSV)
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [columns.map((c) => cell(c.header)).join(';')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(';'));
  const BOM = String.fromCharCode(0xfeff);
  return Buffer.from(BOM + lines.join('\r\n') + '\r\n', 'utf8');
}
