import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { pool, withTx } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { ensureFyExists, fyLabelFromDate, isFyClosed } from '../services/fy.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const ledgerRouter = Router();
ledgerRouter.use(requireAuth);

// GET /ledger?fy=&head=&loan=&from=&to=
ledgerRouter.get('/', async (req, res, next) => {
  try {
    const fy = typeof req.query.fy === 'string' ? req.query.fy : null;
    const head = typeof req.query.head === 'string' ? req.query.head : null;
    const loan = typeof req.query.loan === 'string' ? req.query.loan : null;
    const from = typeof req.query.from === 'string' ? req.query.from : null;
    const to = typeof req.query.to === 'string' ? req.query.to : null;
    const params: unknown[] = [];
    const where: string[] = ['e.deleted_at IS NULL'];
    if (fy)   { params.push(fy);   where.push(`e.fy_label = $${params.length}`); }
    if (head) { params.push(head); where.push(`e.head_id = $${params.length}`); }
    if (loan) { params.push(loan); where.push(`e.loan_id = $${params.length}`); }
    if (from) { params.push(from); where.push(`e.entry_date >= $${params.length}`); }
    if (to)   { params.push(to);   where.push(`e.entry_date <= $${params.length}`); }
    const sql = `
      SELECT e.id, e.transaction_id, e.entry_date, e.head_id, e.dr_amount, e.cr_amount,
             e.narration, e.loan_id, e.referrer_id, e.is_commission, e.fy_label,
             e.reversal_of_id, e.created_at,
             h.name AS head_name, h.type AS head_type,
             l.id AS loan_id_ref, b.name AS borrower_name,
             r.name AS referrer_name,
             u.email AS created_by_email
        FROM ledger_entries e
        JOIN account_heads h ON h.id = e.head_id
        LEFT JOIN loans l ON l.id = e.loan_id
        LEFT JOIN borrowers b ON b.id = l.borrower_id
        LEFT JOIN referrers r ON r.id = e.referrer_id
        LEFT JOIN users u ON u.id = e.created_by
        WHERE ${where.join(' AND ')}
        ORDER BY e.entry_date DESC, e.created_at DESC`;
    const { rows } = await pool.query(sql, params);
    res.json({ items: rows });
  } catch (e) { next(e); }
});

const lineSchema = z.object({
  head_id: z.string().uuid(),
  dr_amount: z.coerce.number().min(0).default(0),
  cr_amount: z.coerce.number().min(0).default(0),
  loan_id: z.string().uuid().optional().nullable(),
  referrer_id: z.string().uuid().optional().nullable(),
  is_commission: z.boolean().optional(),
});

const postBody = z.object({
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  narration: z.string().optional().nullable(),
  lines: z.array(lineSchema).min(1),
});

ledgerRouter.post('/', async (req, res, next) => {
  try {
    const b = postBody.parse(req.body);
    const fy = fyLabelFromDate(b.entry_date);
    if (await isFyClosed(fy)) {
      throw new HttpError(403, 'fy_closed', `FY ${fy} is closed; only reversals are allowed.`);
    }
    await ensureFyExists(fy);

    // Validate each line: exactly one of dr/cr > 0
    for (const ln of b.lines) {
      const drOk = ln.dr_amount > 0 && ln.cr_amount === 0;
      const crOk = ln.cr_amount > 0 && ln.dr_amount === 0;
      if (!drOk && !crOk) throw new HttpError(400, 'invalid_line', 'Each line must have exactly one of dr or cr > 0');
    }

    const txnId = crypto.randomUUID();
    const inserted = await withTx(async (client) => {
      const out: unknown[] = [];
      for (const ln of b.lines) {
        const { rows } = await client.query(
          `INSERT INTO ledger_entries
            (transaction_id, entry_date, head_id, dr_amount, cr_amount,
             narration, loan_id, referrer_id, is_commission, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING *`,
          [
            txnId, b.entry_date, ln.head_id, ln.dr_amount, ln.cr_amount,
            b.narration ?? null, ln.loan_id ?? null, ln.referrer_id ?? null,
            ln.is_commission ?? false, req.user!.userId,
          ],
        );
        out.push(rows[0]);
      }
      return out;
    }, 'SERIALIZABLE');
    await audit(null, req.user!.userId, 'create_txn', 'ledger_entries', txnId, null, inserted);
    res.status(201).json({ transaction_id: txnId, lines: inserted });
  } catch (e) { next(e); }
});

// Reverse: creates inverse rows in a NEW transaction_id, with reversal_of_id back-pointer.
ledgerRouter.post('/:id/reverse', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM ledger_entries WHERE transaction_id = (SELECT transaction_id FROM ledger_entries WHERE id = $1)`,
      [req.params.id],
    );
    if (rows.length === 0) throw new HttpError(404, 'not_found');
    const original = rows.filter((r) => r.deleted_at === null && r.reversal_of_id === null);
    if (original.length === 0) throw new HttpError(400, 'cannot_reverse', 'No active rows to reverse in this transaction.');

    // Block reversal if a reversal already exists for this txn
    const hasReversal = rows.some((r) => r.reversal_of_id !== null);
    if (hasReversal) throw new HttpError(400, 'already_reversed');

    const newTxn = crypto.randomUUID();
    const reversed = await withTx(async (client) => {
      const out: unknown[] = [];
      const today = new Date().toISOString().slice(0, 10);
      for (const r of original) {
        const { rows: ins } = await client.query(
          `INSERT INTO ledger_entries
             (transaction_id, entry_date, head_id, dr_amount, cr_amount,
              narration, loan_id, referrer_id, is_commission, created_by, reversal_of_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           RETURNING *`,
          [
            newTxn, today, r.head_id,
            r.cr_amount, // swap
            r.dr_amount,
            `Reversal of ${r.narration ?? ''}`.trim(),
            r.loan_id, r.referrer_id, r.is_commission, req.user!.userId, r.id,
          ],
        );
        out.push(ins[0]);
      }
      return out;
    }, 'SERIALIZABLE');
    await audit(null, req.user!.userId, 'reverse', 'ledger_entries', req.params.id, original, reversed);
    res.status(201).json({ transaction_id: newTxn, lines: reversed });
  } catch (e) { next(e); }
});

// Delete rules:
//   Admin only.
//   FY closed -> blocked.
//   Same calendar day as created_at -> hard delete the WHOLE transaction row set.
//   Otherwise -> soft delete (deleted_at, deleted_by) the entire transaction.
ledgerRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM ledger_entries WHERE id = $1', [req.params.id]);
    const r = rows[0];
    if (!r) throw new HttpError(404, 'not_found');
    if (r.deleted_at) throw new HttpError(400, 'already_deleted');
    if (await isFyClosed(r.fy_label)) throw new HttpError(403, 'fy_closed');

    const createdAt = new Date(r.created_at);
    const today = new Date();
    const sameDay = createdAt.toISOString().slice(0, 10) === today.toISOString().slice(0, 10);

    if (sameDay) {
      const { rows: txnRows } = await pool.query(
        'SELECT * FROM ledger_entries WHERE transaction_id = $1',
        [r.transaction_id],
      );
      await pool.query('DELETE FROM ledger_entries WHERE transaction_id = $1', [r.transaction_id]);
      await audit(null, req.user!.userId, 'hard_delete', 'ledger_entries', r.transaction_id, txnRows, null);
      return res.json({ ok: true, mode: 'hard' });
    }
    await pool.query(
      `UPDATE ledger_entries SET deleted_at = now(), deleted_by = $1 WHERE transaction_id = $2 AND deleted_at IS NULL`,
      [req.user!.userId, r.transaction_id],
    );
    await audit(null, req.user!.userId, 'soft_delete', 'ledger_entries', r.transaction_id, r, null);
    res.json({ ok: true, mode: 'soft' });
  } catch (e) { next(e); }
});
