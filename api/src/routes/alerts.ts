import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

export const alertsRouter = Router();
alertsRouter.use(requireAuth);

/**
 * GET /alerts/due — installments grouped into overdue / due_today / upcoming.
 * Query params:
 *   window=7   (number of days to include in "upcoming"; default 7)
 *
 * Each row includes the borrower's name + phone so the frontend can show
 * actionable alerts (e.g. for follow-up calls/SMS).
 */
alertsRouter.get('/due', async (req, res, next) => {
  try {
    const windowDays = Math.max(1, Math.min(90, Number(req.query.window) || 7));
    const sql = `
      WITH s AS (
        SELECT v.*,
               b.name  AS borrower_name,
               b.phone AS borrower_phone,
               b.alt_phone AS borrower_alt_phone,
               r.name  AS referrer_name
          FROM loan_installment_status v
          JOIN loans l   ON l.id = v.loan_id
          JOIN borrowers b ON b.id = l.borrower_id
          LEFT JOIN referrers r ON r.id = l.referrer_id
         WHERE v.status IN ('overdue', 'due_today', 'partial', 'upcoming')
           AND l.status = 'open'
           AND (v.status <> 'upcoming' OR v.due_date <= CURRENT_DATE + ($1::INT * INTERVAL '1 day'))
      )
      SELECT
        id, loan_id, seq, due_date, principal_due, interest_due, total_due,
        principal_paid, interest_paid, balance_due, status, fy_label,
        borrower_name, borrower_phone, borrower_alt_phone, referrer_name,
        (due_date - CURRENT_DATE)::INT AS days_until_due
      FROM s
      ORDER BY
        CASE status WHEN 'overdue' THEN 0 WHEN 'due_today' THEN 1 WHEN 'partial' THEN 2 ELSE 3 END,
        due_date ASC`;
    const { rows } = await pool.query(sql, [windowDays]);

    const grouped = {
      overdue:   rows.filter((r) => r.status === 'overdue'),
      due_today: rows.filter((r) => r.status === 'due_today'),
      partial:   rows.filter((r) => r.status === 'partial'),
      upcoming:  rows.filter((r) => r.status === 'upcoming'),
    };
    const counts = {
      overdue: grouped.overdue.length,
      due_today: grouped.due_today.length,
      partial: grouped.partial.length,
      upcoming: grouped.upcoming.length,
      total: rows.length,
    };
    res.json({ window_days: windowDays, counts, ...grouped, items: rows });
  } catch (e) { next(e); }
});
