import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { currentFyLabel } from '../services/fy.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

reportsRouter.get('/head-balances', async (req, res, next) => {
  try {
    const fy = (typeof req.query.fy === 'string' && req.query.fy) || currentFyLabel();
    const { rows } = await pool.query(
      `SELECT h.id, h.name, h.type,
              COALESCE(SUM(e.dr_amount),0)::TEXT AS total_dr,
              COALESCE(SUM(e.cr_amount),0)::TEXT AS total_cr,
              (COALESCE(SUM(e.dr_amount),0) - COALESCE(SUM(e.cr_amount),0))::TEXT AS balance
         FROM account_heads h
         LEFT JOIN ledger_entries e
           ON e.head_id = h.id AND e.fy_label = $1 AND e.deleted_at IS NULL
        WHERE h.active = true
        GROUP BY h.id, h.name, h.type
        ORDER BY h.type, h.name`,
      [fy],
    );
    res.json({ fy, items: rows });
  } catch (e) { next(e); }
});

// Commission due per referrer = (interest credited on loans referred by them) * commission_pct_snapshot
// We compute from ledger: any credit to an 'income' head linked to a loan counts as interest;
// commissions already posted (is_commission=true credit to a liability/expense or with referrer_id) reduce it.
reportsRouter.get('/commission-due', async (req, res, next) => {
  try {
    const fy = (typeof req.query.fy === 'string' && req.query.fy) || currentFyLabel();
    const referrer = typeof req.query.referrer === 'string' ? req.query.referrer : null;

    // Sum interest credited per loan in this FY (cr_amount on income heads, linked to a loan).
    const params: unknown[] = [fy];
    let referrerFilter = '';
    if (referrer) { params.push(referrer); referrerFilter = `AND l.referrer_id = $${params.length}`; }

    const { rows } = await pool.query(
      `WITH interest AS (
         SELECT l.id AS loan_id, l.referrer_id, l.commission_pct_snapshot,
                COALESCE(SUM(e.cr_amount),0) AS interest_received
           FROM loans l
           LEFT JOIN ledger_entries e
             ON e.loan_id = l.id
            AND e.fy_label = $1
            AND e.deleted_at IS NULL
            AND e.cr_amount > 0
            AND e.is_commission = false
            AND e.head_id IN (SELECT id FROM account_heads WHERE type = 'income')
          WHERE l.referrer_id IS NOT NULL ${referrerFilter}
          GROUP BY l.id, l.referrer_id, l.commission_pct_snapshot
       ),
       posted AS (
         SELECT l.id AS loan_id,
                COALESCE(SUM(e.dr_amount - e.cr_amount),0) AS commission_posted
           FROM loans l
           LEFT JOIN ledger_entries e
             ON e.loan_id = l.id
            AND e.fy_label = $1
            AND e.deleted_at IS NULL
            AND e.is_commission = true
            AND e.head_id IN (SELECT id FROM account_heads WHERE type = 'expense')
          GROUP BY l.id
       )
       SELECT r.id AS referrer_id, r.name AS referrer_name,
              i.loan_id, b.name AS borrower_name,
              i.commission_pct_snapshot::TEXT AS commission_pct,
              i.interest_received::TEXT AS interest_received,
              ROUND(i.interest_received * i.commission_pct_snapshot / 100.0, 2)::TEXT AS commission_total,
              COALESCE(p.commission_posted,0)::TEXT AS commission_posted,
              ROUND(i.interest_received * i.commission_pct_snapshot / 100.0 - COALESCE(p.commission_posted,0), 2)::TEXT AS commission_due
         FROM interest i
         JOIN referrers r ON r.id = i.referrer_id
         JOIN loans l ON l.id = i.loan_id
         JOIN borrowers b ON b.id = l.borrower_id
         LEFT JOIN posted p ON p.loan_id = i.loan_id
         ORDER BY r.name, b.name`,
      params,
    );
    res.json({ fy, items: rows });
  } catch (e) { next(e); }
});

reportsRouter.get('/loan-ledger/:id', async (req, res, next) => {
  try {
    const fy = typeof req.query.fy === 'string' ? req.query.fy : null;
    const params: unknown[] = [req.params.id];
    let fyFilter = '';
    if (fy) { params.push(fy); fyFilter = `AND e.fy_label = $${params.length}`; }
    const { rows } = await pool.query(
      `SELECT e.id, e.entry_date, e.dr_amount, e.cr_amount, e.narration,
              e.is_commission, e.reversal_of_id, h.name AS head_name, h.type AS head_type,
              r.name AS referrer_name
         FROM ledger_entries e
         JOIN account_heads h ON h.id = e.head_id
         LEFT JOIN referrers r ON r.id = e.referrer_id
        WHERE e.loan_id = $1 AND e.deleted_at IS NULL ${fyFilter}
        ORDER BY e.entry_date, e.created_at`,
      params,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

// Comprehensive analytics: book totals, interest booked/received/pending,
// commission booked/paid/outstanding, plus a disbursement-by-bucket series.
// Query params:
//   scope=fy (default) | all
//   fy=2026-27 (used when scope=fy)
//   bucket=year | month | week | day (default: month)
reportsRouter.get('/analytics', async (req, res, next) => {
  try {
    const scope = req.query.scope === 'all' ? 'all' : 'fy';
    const fy = (typeof req.query.fy === 'string' && req.query.fy) || currentFyLabel();
    const bucketRaw = typeof req.query.bucket === 'string' ? req.query.bucket : 'month';
    const bucket = ['year', 'month', 'week', 'day'].includes(bucketRaw) ? bucketRaw : 'month';
    const fyFilter = scope === 'fy' ? 'WHERE fy_label = $1' : '';
    const fyFilterE = scope === 'fy' ? 'AND e.fy_label = $1' : '';
    const params = scope === 'fy' ? [fy] : [];

    // -------- Summary KPIs --------
    const { rows: sumRows } = await pool.query(
      `WITH loan_scope AS (
         SELECT * FROM loans ${fyFilter}
       ),
       interest_received_per_loan AS (
         SELECT e.loan_id, COALESCE(SUM(e.dr_amount - e.cr_amount),0) AS recv_net
           FROM ledger_entries e
           JOIN account_heads h_in ON h_in.id = e.head_id
          WHERE e.deleted_at IS NULL ${fyFilterE}
            AND e.is_commission = false
            AND e.loan_id IS NOT NULL
            AND h_in.type = 'asset'
            AND EXISTS (
              SELECT 1 FROM ledger_entries e2
              JOIN account_heads h2 ON h2.id = e2.head_id
              WHERE e2.transaction_id = e.transaction_id AND h2.type = 'income'
            )
          GROUP BY e.loan_id
       )
       SELECT
         (SELECT COUNT(*)::INT FROM loan_scope) AS total_loans_count,
         (SELECT COALESCE(SUM(principal),0)::TEXT FROM loan_scope) AS total_disbursed,
         (SELECT COUNT(*)::INT FROM loan_scope WHERE status = 'open') AS open_loans_count,
         (SELECT COALESCE(SUM(principal),0)::TEXT FROM loan_scope WHERE status = 'open') AS open_loan_book,
         (SELECT COUNT(*)::INT FROM loan_scope WHERE status = 'closed') AS closed_loans_count,
         (SELECT COUNT(DISTINCT borrower_id)::INT FROM loan_scope) AS distinct_borrowers,
         -- Interest booked = credits to income heads on loan-linked entries (excluding commission)
         (SELECT COALESCE(SUM(e.cr_amount - e.dr_amount),0)::TEXT
            FROM ledger_entries e JOIN account_heads h ON h.id = e.head_id
           WHERE h.type = 'income' AND e.deleted_at IS NULL ${fyFilterE}
             AND e.is_commission = false AND e.loan_id IS NOT NULL
         ) AS interest_booked,
         -- Interest received in cash/bank = debits to asset heads in same txn as income credit, loan-linked
         (SELECT COALESCE(SUM(recv_net),0)::TEXT FROM interest_received_per_loan) AS interest_received,
         (SELECT COUNT(*)::INT FROM interest_received_per_loan WHERE recv_net > 0) AS loans_with_interest_received,
         -- Commission booked = dr on expense heads where is_commission=true (net of any reversals)
         (SELECT COALESCE(SUM(e.dr_amount - e.cr_amount),0)::TEXT
            FROM ledger_entries e JOIN account_heads h ON h.id = e.head_id
           WHERE h.type = 'expense' AND e.is_commission = true
             AND e.deleted_at IS NULL ${fyFilterE}
         ) AS commission_paid`,
      params,
    );
    const summaryRow = sumRows[0] ?? {};

    // commission_total_due = total commission earned (computed from interest_received × commission_pct)
    // Reuse logic: from interest received per loan, multiply by snapshot %.
    const { rows: commRows } = await pool.query(
      `WITH interest AS (
         SELECT l.id AS loan_id, l.commission_pct_snapshot,
                COALESCE(SUM(e.cr_amount - e.dr_amount),0) AS interest_received
           FROM loans l
           LEFT JOIN ledger_entries e
             ON e.loan_id = l.id
            AND e.deleted_at IS NULL ${fyFilterE}
            AND e.is_commission = false
            AND e.head_id IN (SELECT id FROM account_heads WHERE type = 'income')
          ${scope === 'fy' ? 'WHERE l.fy_label = $1' : ''}
          ${scope === 'fy' ? 'AND' : 'WHERE'} l.referrer_id IS NOT NULL
          GROUP BY l.id, l.commission_pct_snapshot
       )
       SELECT
         COALESCE(SUM(ROUND(interest_received * commission_pct_snapshot / 100.0, 2)),0)::TEXT AS commission_total
       FROM interest`,
      params,
    );
    const commissionTotal = commRows[0]?.commission_total ?? '0';
    const commissionPaid = summaryRow.commission_paid ?? '0';
    const commissionOutstanding = (Number(commissionTotal) - Number(commissionPaid)).toFixed(2);
    const interestBooked = summaryRow.interest_booked ?? '0';
    const interestReceived = summaryRow.interest_received ?? '0';
    const interestPending = (Number(interestBooked) - Number(interestReceived)).toFixed(2);

    // -------- Disbursement buckets --------
    const { rows: bucketRows } = await pool.query(
      `SELECT
         to_char(date_trunc('${bucket}', disbursed_date), $${params.length + 1}) AS bucket,
         COUNT(*)::INT AS loans_count,
         COALESCE(SUM(principal),0)::TEXT AS total_disbursed,
         COUNT(DISTINCT borrower_id)::INT AS distinct_borrowers
       FROM loans
       ${fyFilter}
       GROUP BY 1
       ORDER BY 1`,
      [...params, bucketFormat(bucket)],
    );

    res.json({
      scope, fy: scope === 'fy' ? fy : null, bucket,
      summary: {
        total_loans_count: summaryRow.total_loans_count ?? 0,
        total_disbursed: summaryRow.total_disbursed ?? '0',
        open_loans_count: summaryRow.open_loans_count ?? 0,
        open_loan_book: summaryRow.open_loan_book ?? '0',
        closed_loans_count: summaryRow.closed_loans_count ?? 0,
        distinct_borrowers: summaryRow.distinct_borrowers ?? 0,
        interest_booked: interestBooked,
        interest_received: interestReceived,
        interest_pending: interestPending,
        loans_with_interest_received: summaryRow.loans_with_interest_received ?? 0,
        commission_total: commissionTotal,
        commission_paid: commissionPaid,
        commission_outstanding: commissionOutstanding,
      },
      disbursement_buckets: bucketRows,
    });
  } catch (e) { next(e); }
});

function bucketFormat(bucket: string): string {
  switch (bucket) {
    case 'year':  return 'YYYY';
    case 'month': return 'YYYY-MM';
    case 'week':  return 'IYYY-"W"IW'; // ISO week e.g. 2026-W20
    case 'day':   return 'YYYY-MM-DD';
    default:      return 'YYYY-MM';
  }
}

reportsRouter.get('/dashboard', async (req, res, next) => {
  try {
    const fy = (typeof req.query.fy === 'string' && req.query.fy) || currentFyLabel();
    const { rows: kpis } = await pool.query(
      `SELECT
         (SELECT COALESCE(SUM(principal),0)::TEXT FROM loans WHERE fy_label = $1) AS total_disbursed_fy,
         (SELECT COUNT(*)::INT FROM loans WHERE status = 'open') AS open_loans,
         (SELECT COALESCE(SUM(cr_amount),0)::TEXT
            FROM ledger_entries e JOIN account_heads h ON h.id = e.head_id
           WHERE h.type = 'income' AND e.fy_label = $1 AND e.deleted_at IS NULL AND e.is_commission = false
         ) AS interest_received_fy`,
      [fy],
    );
    res.json({ fy, ...(kpis[0] ?? {}) });
  } catch (e) { next(e); }
});
