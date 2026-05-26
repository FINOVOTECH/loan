import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './routes/auth.js';
import { borrowersRouter } from './routes/borrowers.js';
import { referrersRouter } from './routes/referrers.js';
import { headsRouter } from './routes/heads.js';
import { loansRouter } from './routes/loans.js';
import { ledgerRouter } from './routes/ledger.js';
import { reportsRouter } from './routes/reports.js';
import { fyRouter } from './routes/fy.js';
import { usersRouter } from './routes/users.js';
import { installmentsRouter } from './routes/installments.js';
import { alertsRouter } from './routes/alerts.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();
// Render/Railway inject PORT; fall back to API_PORT then 4000 for local dev.
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);

// CORS_ORIGIN may be a comma-separated list, and Render injects a bare host
// (no scheme) — normalise each to a full origin the browser will send.
function normalizeOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((o) => (/^https?:\/\//.test(o) ? o : `https://${o}`));
}
const corsRaw = (process.env.CORS_ORIGIN ?? 'http://localhost:5173').trim();
// `*` → allow any origin. Safe here because auth is a Bearer JWT in a header
// (no cookies), so there's no CSRF surface. Lock down to your frontend URL in
// production by setting CORS_ORIGIN to e.g. https://loan-web.onrender.com.
const corsOption = corsRaw === '*' ? true : normalizeOrigins(corsRaw);

app.use(helmet());
app.use(cors({ origin: corsOption, credentials: false }));
app.use(express.json({ limit: '256kb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));

app.use('/auth', authRouter);
app.use('/borrowers', borrowersRouter);
app.use('/referrers', referrersRouter);
app.use('/heads', headsRouter);
app.use('/loans', loansRouter);
app.use('/ledger', ledgerRouter);
app.use('/reports', reportsRouter);
app.use('/fy', fyRouter);
app.use('/users', usersRouter);
// Installment schedule + due-date alerts — `installmentsRouter` registers
// its own /loans/:loanId/schedule and /installments/:id/pay paths.
app.use(installmentsRouter);
app.use('/alerts', alertsRouter);

app.use(errorHandler);

app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`[api] listening on http://localhost:${port}`);
});
