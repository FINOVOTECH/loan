import { Router } from 'express';
import { z } from 'zod';
import { pool, withTx } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';
import { generateSchedule, type Frequency } from '../services/installments.js';

export const installmentsRouter = Router();
installmentsRouter.use(requireAuth);

/* ------------------------------------------------------------------ */
/* List installments for a loan                                        */
/* ------------------------------------------------------------------ */
installmentsRouter.get('/loans/:loanId/installments', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, loan_id, seq, due_date, principal_due, interest_due, total_due,
              principal_paid, interest_paid, balance_due, outstanding_after,
              paid_at, notes, fy_label, status
         FROM loan_installment_status
        WHERE loan_id = $1
        ORDER BY seq`,
      [req.params.loanId],
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

/* ------------------------------------------------------------------ */
/* Generate schedule for a loan (admin only)                           */
/* ------------------------------------------------------------------ */
const generateBody = z.object({
  tenure_months: z.coerce.number().int().min(1).max(600),
  installment_frequency: z.enum(['monthly', 'weekly', 'quarterly']).default('monthly'),
  interest_method: z.enum(['reducing', 'flat']).default('reducing'),
  first_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Whether to replace existing installments (forces re-generation). */
  replace: z.boolean().default(false),
});

installmentsRouter.post('/loans/:loanId/schedule', requireAdmin, async (req, res, next) => {
  try {
    const b = generateBody.parse(req.body);
    const { rows: lr } = await pool.query(
      `SELECT id, principal, interest_rate_pct FROM loans WHERE id = $1`,
      [req.params.loanId],
    );
    if (!lr[0]) throw new HttpError(404, 'loan_not_found');

    // Block re-generation if installments already exist (unless `replace` is set)
    const { rows: exist } = await pool.query(
      `SELECT COUNT(*)::INT AS n FROM loan_installments WHERE loan_id = $1`,
      [req.params.loanId],
    );
    if (exist[0].n > 0 && !b.replace) {
      throw new HttpError(409, 'schedule_exists', 'Schedule already exists. Pass {replace:true} to regenerate.');
    }
    // Block regenerate if any installment has payments already
    if (exist[0].n > 0 && b.replace) {
      const { rows: paid } = await pool.query(
        `SELECT COUNT(*)::INT AS n FROM loan_installments
          WHERE loan_id = $1 AND (principal_paid > 0 OR interest_paid > 0)`,
        [req.params.loanId],
      );
      if (paid[0].n > 0) throw new HttpError(409, 'has_payments', 'Cannot regenerate — some installments are paid.');
    }

    const principal = Number(lr[0].principal);
    const ratePct = Number(lr[0].interest_rate_pct);
    const result = generateSchedule({
      principal,
      annualRatePct: ratePct,
      tenure: b.tenure_months,
      frequency: b.installment_frequency as Frequency,
      firstDueDate: b.first_due_date,
      method: b.interest_method,
    });

    await withTx(async (client) => {
      if (b.replace) {
        await client.query(`DELETE FROM loan_installments WHERE loan_id = $1`, [req.params.loanId]);
      }
      await client.query(
        `UPDATE loans SET
           tenure_months         = $1,
           installment_frequency = $2,
           interest_method       = $3,
           first_due_date        = $4,
           emi_amount            = $5
         WHERE id = $6`,
        [b.tenure_months, b.installment_frequency, b.interest_method, b.first_due_date, result.emi, req.params.loanId],
      );
      for (const row of result.rows) {
        await client.query(
          `INSERT INTO loan_installments
             (loan_id, seq, due_date, principal_due, interest_due, outstanding_after)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [req.params.loanId, row.seq, row.dueDate, row.principalDue, row.interestDue, row.outstandingAfter],
        );
      }
    });
    await audit(null, req.user!.userId, 'generate_schedule', 'loans', req.params.loanId, null, result);
    res.status(201).json({ ok: true, ...result });
  } catch (e) { next(e); }
});

/* ------------------------------------------------------------------ */
/* Record payment against a single installment                         */
/* Optionally auto-posts the ledger entries when head_id_* are passed. */
/* ------------------------------------------------------------------ */
const payBody = z.object({
  principal_amount: z.coerce.number().min(0).default(0),
  interest_amount:  z.coerce.number().min(0).default(0),
  paid_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** If provided, the API also posts ledger entries: Dr cash, Cr principal_head + interest_head */
  cash_head_id:     z.string().uuid().optional(),
  principal_head_id: z.string().uuid().optional(),
  interest_head_id:  z.string().uuid().optional(),
  notes: z.string().optional().nullable(),
});

installmentsRouter.post('/installments/:id/pay', async (req, res, next) => {
  try {
    const b = payBody.parse(req.body);
    if (b.principal_amount === 0 && b.interest_amount === 0) {
      throw new HttpError(400, 'no_amount', 'Provide principal_amount or interest_amount > 0');
    }
    const result = await withTx(async (client) => {
      const { rows } = await client.query(
        `SELECT i.*, l.borrower_id
           FROM loan_installments i
           JOIN loans l ON l.id = i.loan_id
          WHERE i.id = $1 FOR UPDATE`,
        [req.params.id],
      );
      const inst = rows[0];
      if (!inst) throw new HttpError(404, 'installment_not_found');

      const newPrincipalPaid = Number(inst.principal_paid) + b.principal_amount;
      const newInterestPaid  = Number(inst.interest_paid)  + b.interest_amount;
      const paidInFull = newPrincipalPaid >= Number(inst.principal_due) &&
                          newInterestPaid  >= Number(inst.interest_due);
      const { rows: upd } = await client.query(
        `UPDATE loan_installments SET
            principal_paid = $1,
            interest_paid  = $2,
            paid_at        = CASE WHEN $3 THEN now() ELSE paid_at END,
            notes          = COALESCE($4, notes),
            updated_at     = now()
          WHERE id = $5 RETURNING *`,
        [newPrincipalPaid, newInterestPaid, paidInFull, b.notes ?? null, req.params.id],
      );

      // Optionally post the corresponding ledger transaction.
      let ledgerTxnId: string | null = null;
      if (b.cash_head_id && (b.principal_head_id || b.interest_head_id)) {
        ledgerTxnId = (await client.query('SELECT gen_random_uuid() AS id')).rows[0].id;
        const entryDate = b.paid_on ?? new Date().toISOString().slice(0, 10);
        const total = b.principal_amount + b.interest_amount;
        // Dr Cash (total)
        await client.query(
          `INSERT INTO ledger_entries
             (transaction_id, entry_date, head_id, dr_amount, cr_amount, narration, loan_id, created_by)
           VALUES ($1, $2, $3, $4, 0, $5, $6, $7)`,
          [ledgerTxnId, entryDate, b.cash_head_id, total, `Installment #${inst.seq} payment`, inst.loan_id, req.user!.userId],
        );
        // Cr principal head
        if (b.principal_amount > 0 && b.principal_head_id) {
          await client.query(
            `INSERT INTO ledger_entries
               (transaction_id, entry_date, head_id, dr_amount, cr_amount, narration, loan_id, created_by)
             VALUES ($1, $2, $3, 0, $4, $5, $6, $7)`,
            [ledgerTxnId, entryDate, b.principal_head_id, b.principal_amount, `Principal recovery #${inst.seq}`, inst.loan_id, req.user!.userId],
          );
        }
        // Cr interest head
        if (b.interest_amount > 0 && b.interest_head_id) {
          await client.query(
            `INSERT INTO ledger_entries
               (transaction_id, entry_date, head_id, dr_amount, cr_amount, narration, loan_id, created_by)
             VALUES ($1, $2, $3, 0, $4, $5, $6, $7)`,
            [ledgerTxnId, entryDate, b.interest_head_id, b.interest_amount, `Interest received #${inst.seq}`, inst.loan_id, req.user!.userId],
          );
        }
      }
      return { installment: upd[0], ledgerTxnId };
    });
    await audit(null, req.user!.userId, 'pay_installment', 'loan_installments', req.params.id, null, result);
    res.json(result);
  } catch (e) { next(e); }
});
