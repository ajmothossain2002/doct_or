/**
 * Pure-Node PDF 1.4 generator for clinical invoices (zero native dependencies).
 * Uses standard Type1 Helvetica / Helvetica-Bold fonts on A4 (595 x 842 pt).
 */

export interface InvoicePdfInput {
  practiceName: string;
  practiceAddress?: string | null;
  practicePhone?: string | null;
  paymentInstructions?: string | null;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  visitDate: string;
  visitCode: string | null;
  issuedAtIst: string;
  currencyCode: string;
  status: string;
  paymentStatus: string;
  doctorName: string;
  doctorCode: string | null;
  doctorQualification?: string | null;
  patientName: string;
  patientCode: string;
  patientPhone: string | null;
  lineItems: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  }>;
  subtotalAmount: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  outstandingAmount: string;
  notes: string | null;
  voidReason?: string | null;
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function truncateText(input: string, maxLen: number): string {
  if (input.length <= maxLen) return input;
  return `${input.slice(0, Math.max(0, maxLen - 3))}...`;
}

function drawText(
  ops: string[],
  x: number,
  y: number,
  text: string,
  options?: { font?: 'F1' | 'F2'; size?: number },
): void {
  const font = options?.font ?? 'F1';
  const size = options?.size ?? 10;
  ops.push(`BT /${font} ${size} Tf ${x} ${y} Td (${escapePdfText(text)}) Tj ET`);
}

function drawLine(ops: string[], x1: number, y1: number, x2: number, y2: number, width = 0.6): void {
  ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
}

export function buildInvoicePdfBuffer(invoice: InvoicePdfInput): Buffer {
  const ops: string[] = [];
  const currency = invoice.currencyCode || 'INR';
  ops.push('0.15 0.19 0.25 RG 0.10 0.13 0.18 rg');

  // Header & configurable practice branding (omitted safely when optional fields are empty)
  drawText(ops, 48, 796, `${invoice.practiceName.toUpperCase()} - INVOICE`, { font: 'F2', size: 15 });
  let headerY = 781;
  if (invoice.practiceAddress) {
    drawText(ops, 48, headerY, truncateText(invoice.practiceAddress, 55), { size: 8.5 });
    headerY -= 12;
  }
  if (invoice.practicePhone) {
    drawText(ops, 48, headerY, `Phone: ${invoice.practicePhone}`, { size: 8.5 });
    headerY -= 12;
  }

  drawText(ops, 355, 796, `Invoice No: ${invoice.invoiceNumber}`, { font: 'F2', size: 10.5 });
  drawText(ops, 355, 782, `Status: ${invoice.status}`, { font: 'F2', size: 10 });
  drawText(ops, 355, 768, `Payment Status: ${invoice.paymentStatus}`, { size: 9 });

  const metaTopY = Math.min(headerY - 4, 752);
  drawText(ops, 48, metaTopY, `Invoice Date: ${invoice.invoiceDate}`, { size: 9.5 });
  drawText(ops, 195, metaTopY, `Visit Date: ${invoice.visitDate}${invoice.visitCode ? ` (${invoice.visitCode})` : ''}`, { size: 9.5 });
  if (invoice.dueDate) {
    drawText(ops, 420, metaTopY, `Due Date: ${invoice.dueDate}`, { size: 9.5 });
  }
  drawText(ops, 48, metaTopY - 13, `Issued (IST): ${invoice.issuedAtIst}`, { size: 9 });
  if (invoice.status === 'VOID' && invoice.voidReason) {
    drawText(ops, 250, metaTopY - 13, truncateText(`Void Reason: ${invoice.voidReason}`, 52), {
      font: 'F2',
      size: 9,
    });
  }

  const sep1Y = metaTopY - 24;
  drawLine(ops, 48, sep1Y, 547, sep1Y, 1.0);

  // Patient & Doctor Metadata
  const partyY = sep1Y - 18;
  drawText(ops, 48, partyY, 'BILLED TO (PATIENT)', { font: 'F2', size: 9 });
  drawText(ops, 48, partyY - 14, `${invoice.patientName} (${invoice.patientCode})`, {
    font: 'F2',
    size: 10.5,
  });
  drawText(ops, 48, partyY - 28, `Phone: ${invoice.patientPhone || 'N/A'}`, { size: 9.5 });

  drawText(ops, 320, partyY, 'CONSULTING DOCTOR', { font: 'F2', size: 9 });
  drawText(
    ops,
    320,
    partyY - 14,
    `${invoice.doctorName}${invoice.doctorCode ? ` (${invoice.doctorCode})` : ''}`,
    { font: 'F2', size: 10.5 },
  );
  if (invoice.doctorQualification) {
    drawText(ops, 320, partyY - 28, truncateText(invoice.doctorQualification, 40), { size: 9 });
  }

  const sep2Y = partyY - 42;
  drawLine(ops, 48, sep2Y, 547, sep2Y, 0.5);

  // Line Items Table Header
  let y = sep2Y - 20;
  drawText(ops, 48, y, 'Description', { font: 'F2', size: 10 });
  drawText(ops, 330, y, 'Days', { font: 'F2', size: 10 });
  drawText(ops, 382, y, `Price/Day (${currency})`, { font: 'F2', size: 10 });
  drawText(ops, 476, y, `Total (${currency})`, { font: 'F2', size: 10 });
  drawLine(ops, 48, y - 6, 547, y - 6, 0.8);
  y -= 22;

  const visibleItems = invoice.lineItems.slice(0, 16);
  for (const item of visibleItems) {
    drawText(ops, 48, y, truncateText(item.description, 46), { size: 9.5 });
    drawText(ops, 332, y, item.quantity, { size: 9.5 });
    drawText(ops, 392, y, item.unitPrice, { size: 9.5 });
    drawText(ops, 482, y, item.lineTotal, { size: 9.5 });
    y -= 17;
  }

  drawLine(ops, 48, y + 5, 547, y + 5, 0.6);
  y -= 16;

  // Totals Summary
  const summaryRows: Array<[string, string, boolean]> = [
    ['Subtotal:', `${currency} ${invoice.subtotalAmount}`, false],
  ];
  if (Number(invoice.discountAmount) > 0) {
    summaryRows.push(['Discount:', `- ${currency} ${invoice.discountAmount}`, false]);
  }
  if (Number(invoice.taxAmount) > 0) {
    summaryRows.push(['Tax:', `${currency} ${invoice.taxAmount}`, false]);
  }
  summaryRows.push(['Grand Total:', `${currency} ${invoice.totalAmount}`, true]);
  summaryRows.push(['Amount Paid:', `${currency} ${invoice.paidAmount}`, false]);
  if (Number(invoice.refundedAmount) > 0) {
    summaryRows.push(['Refunded:', `${currency} ${invoice.refundedAmount}`, false]);
  }
  summaryRows.push(['Outstanding Balance:', `${currency} ${invoice.outstandingAmount}`, true]);

  for (const [label, value, bold] of summaryRows) {
    drawText(ops, 325, y, label, { font: bold ? 'F2' : 'F1', size: bold ? 10.5 : 9.5 });
    drawText(ops, 455, y, value, { font: bold ? 'F2' : 'F1', size: bold ? 10.5 : 9.5 });
    y -= 15;
  }

  if (invoice.notes) {
    y -= 8;
    drawText(ops, 48, y, 'Notes:', { font: 'F2', size: 9.5 });
    drawText(ops, 48, y - 13, truncateText(invoice.notes, 92), { size: 9 });
    y -= 26;
  }

  if (invoice.paymentInstructions) {
    y -= 6;
    drawText(ops, 48, y, 'Payment Instructions:', { font: 'F2', size: 9.5 });
    drawText(ops, 48, y - 13, truncateText(invoice.paymentInstructions, 92), { size: 9 });
  }

  drawLine(ops, 48, 72, 547, 72, 0.4);
  drawText(ops, 48, 56, `Generated by ${invoice.practiceName}. Amounts preserved as billed at time of visit.`, {
    size: 8.5,
  });

  const streamBody = ops.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  let offset = Buffer.byteLength(header, 'latin1');
  const offsets: number[] = [0];
  let body = '';

  for (const obj of objects) {
    offsets.push(offset);
    body += obj;
    offset += Buffer.byteLength(obj, 'latin1');
  }

  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  return Buffer.from(header + body + xref + trailer, 'latin1');
}
