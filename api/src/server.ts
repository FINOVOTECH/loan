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
const port = Number(process.env.API_PORT ?? 4000);
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';

app.use(helmet());
app.use(cors({ origin: corsOrigin, credentials: false }));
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
