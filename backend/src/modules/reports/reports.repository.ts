import { pool } from '../../config/database';

export interface IncomeRow {
  period: string;
  invoiceCount: number;
  invoicedAmount: string;
  paidAmount: string;
  refundedAmount: string;
  netCollectedAmount: string;
  outstandingAmount: string;
}

export interface IncomeSummaryTotals {
  invoiceCount: number;
  invoicedAmount: string;
  paidAmount: string;
  refundedAmount: string;
  netCollectedAmount: string;
  outstandingAmount: string;
}

export interface IncomeReportResult {
  rows: IncomeRow[];
  totals: IncomeSummaryTotals;
}

function toPaise(val: string | number): number {
  return Math.round(Number(val) * 100);
}

function formatPaise(paise: number): string {
  return (paise / 100).toFixed(2);
}

export class ReportsRepository {
  async getDailyIncome(params: {
    startDate: string;
    endDate: string;
    doctorId: string | null;
  }): Promise<IncomeReportResult> {
    const queryParams: unknown[] = [params.startDate, params.endDate];
    const docFilterInv = params.doctorId ? `AND i.doctor_id = $3::uuid` : '';
    const docFilterPay = params.doctorId ? `AND p.doctor_id = $3::uuid` : '';
    if (params.doctorId) {
      queryParams.push(params.doctorId);
    }

    const { rows } = await pool.query<{
      period: string;
      invoice_count: string;
      invoiced_amount: string;
      paid_amount: string;
      refunded_amount: string;
      outstanding_amount: string;
    }>(
      `WITH inv AS (
         SELECT
           TO_CHAR((i.issued_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS period,
           COUNT(*)::text AS invoice_count,
           COALESCE(SUM(i.total_amount), 0)::text AS invoiced_amount,
           COALESCE(SUM(GREATEST(i.total_amount - (i.paid_amount - i.refunded_amount), 0)), 0)::text AS outstanding_amount
         FROM invoices i
         WHERE i.payment_status <> 'CANCELLED'
           AND i.invoice_status <> 'DRAFT'
           AND i.invoice_status <> 'VOID'
           AND (i.issued_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
           ${docFilterInv}
         GROUP BY 1
       ),
       pay AS (
         SELECT
           TO_CHAR((p.paid_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS period,
           COALESCE(SUM(CASE WHEN p.entry_type = 'PAYMENT' THEN p.amount ELSE 0 END), 0)::text AS paid_amount,
           COALESCE(SUM(CASE WHEN p.entry_type = 'REFUND' THEN p.amount ELSE 0 END), 0)::text AS refunded_amount
         FROM payments p
         WHERE (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
           ${docFilterPay}
         GROUP BY 1
       ),
       periods AS (
         SELECT period FROM inv
         UNION
         SELECT period FROM pay
       )
       SELECT
         pr.period,
         COALESCE(inv.invoice_count, '0') AS invoice_count,
         COALESCE(inv.invoiced_amount, '0') AS invoiced_amount,
         COALESCE(pay.paid_amount, '0') AS paid_amount,
         COALESCE(pay.refunded_amount, '0') AS refunded_amount,
         COALESCE(inv.outstanding_amount, '0') AS outstanding_amount
       FROM periods pr
       LEFT JOIN inv ON inv.period = pr.period
       LEFT JOIN pay ON pay.period = pr.period
       ORDER BY pr.period DESC`,
      queryParams,
    );

    return this.buildReportResult(rows);
  }

  async getMonthlyIncome(params: {
    year: number;
    doctorId: string | null;
  }): Promise<IncomeReportResult> {
    const queryParams: unknown[] = [params.year];
    const docFilterInv = params.doctorId ? `AND i.doctor_id = $2::uuid` : '';
    const docFilterPay = params.doctorId ? `AND p.doctor_id = $2::uuid` : '';
    if (params.doctorId) {
      queryParams.push(params.doctorId);
    }

    const { rows } = await pool.query<{
      period: string;
      invoice_count: string;
      invoiced_amount: string;
      paid_amount: string;
      refunded_amount: string;
      outstanding_amount: string;
    }>(
      `WITH inv AS (
         SELECT
           TO_CHAR(i.issued_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS period,
           COUNT(*)::text AS invoice_count,
           COALESCE(SUM(i.total_amount), 0)::text AS invoiced_amount,
           COALESCE(SUM(GREATEST(i.total_amount - (i.paid_amount - i.refunded_amount), 0)), 0)::text AS outstanding_amount
         FROM invoices i
         WHERE i.payment_status <> 'CANCELLED'
           AND i.invoice_status <> 'DRAFT'
           AND i.invoice_status <> 'VOID'
           AND EXTRACT(YEAR FROM (i.issued_at AT TIME ZONE 'Asia/Kolkata'))::int = $1
           ${docFilterInv}
         GROUP BY 1
       ),
       pay AS (
         SELECT
           TO_CHAR(p.paid_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS period,
           COALESCE(SUM(CASE WHEN p.entry_type = 'PAYMENT' THEN p.amount ELSE 0 END), 0)::text AS paid_amount,
           COALESCE(SUM(CASE WHEN p.entry_type = 'REFUND' THEN p.amount ELSE 0 END), 0)::text AS refunded_amount
         FROM payments p
         WHERE EXTRACT(YEAR FROM (p.paid_at AT TIME ZONE 'Asia/Kolkata'))::int = $1
           ${docFilterPay}
         GROUP BY 1
       ),
       periods AS (
         SELECT period FROM inv
         UNION
         SELECT period FROM pay
       )
       SELECT
         pr.period,
         COALESCE(inv.invoice_count, '0') AS invoice_count,
         COALESCE(inv.invoiced_amount, '0') AS invoiced_amount,
         COALESCE(pay.paid_amount, '0') AS paid_amount,
         COALESCE(pay.refunded_amount, '0') AS refunded_amount,
         COALESCE(inv.outstanding_amount, '0') AS outstanding_amount
       FROM periods pr
       LEFT JOIN inv ON inv.period = pr.period
       LEFT JOIN pay ON pay.period = pr.period
       ORDER BY pr.period DESC`,
      queryParams,
    );

    return this.buildReportResult(rows);
  }

  private buildReportResult(
    rows: Array<{
      period: string;
      invoice_count: string;
      invoiced_amount: string;
      paid_amount: string;
      refunded_amount: string;
      outstanding_amount: string;
    }>,
  ): IncomeReportResult {
    let totalCount = 0;
    let totalInvoicedP = 0;
    let totalPaidP = 0;
    let totalRefundedP = 0;
    let totalOutstandingP = 0;

    const mapped: IncomeRow[] = rows.map((r) => {
      const count = Number(r.invoice_count);
      const invoicedP = toPaise(r.invoiced_amount);
      const paidP = toPaise(r.paid_amount);
      const refundedP = toPaise(r.refunded_amount);
      const netP = paidP - refundedP;
      const outstandingP = toPaise(r.outstanding_amount);

      totalCount += count;
      totalInvoicedP += invoicedP;
      totalPaidP += paidP;
      totalRefundedP += refundedP;
      totalOutstandingP += outstandingP;

      return {
        period: r.period,
        invoiceCount: count,
        invoicedAmount: formatPaise(invoicedP),
        paidAmount: formatPaise(paidP),
        refundedAmount: formatPaise(refundedP),
        netCollectedAmount: formatPaise(netP),
        outstandingAmount: formatPaise(outstandingP),
      };
    });

    return {
      rows: mapped,
      totals: {
        invoiceCount: totalCount,
        invoicedAmount: formatPaise(totalInvoicedP),
        paidAmount: formatPaise(totalPaidP),
        refundedAmount: formatPaise(totalRefundedP),
        netCollectedAmount: formatPaise(totalPaidP - totalRefundedP),
        outstandingAmount: formatPaise(totalOutstandingP),
      },
    };
  }
}

export const reportsRepository = new ReportsRepository();
