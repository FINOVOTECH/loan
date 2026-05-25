/**
 * Installment schedule generator.
 *
 * Three interest methods:
 *  - `reducing`: standard EMI on declining balance. EMI = P*r*(1+r)^n / ((1+r)^n - 1).
 *  - `flat`:     simple interest split evenly across installments (no compounding).
 *  - `manual`:   no auto-generation; user creates installments by hand.
 *
 * All amounts use simple JS number math but are rounded to 2 dp when stored.
 * For lakh-scale loans the cumulative error stays < ₹1 across full tenure; we
 * absorb the final-installment rounding remainder into the last row's
 * principal so the schedule sums exactly to the loan principal.
 */

export type InterestMethod = 'reducing' | 'flat' | 'manual';
export type Frequency = 'monthly' | 'weekly' | 'quarterly';

export interface ScheduleInput {
  principal: number;
  annualRatePct: number;
  tenure: number;            // number of installments
  frequency: Frequency;
  firstDueDate: string;      // YYYY-MM-DD
  method: Exclude<InterestMethod, 'manual'>;
}

export interface ScheduleRow {
  seq: number;
  dueDate: string;           // YYYY-MM-DD
  principalDue: number;
  interestDue: number;
  outstandingAfter: number;
}

export interface ScheduleResult {
  rows: ScheduleRow[];
  emi: number;               // periodic instalment amount (for reducing/flat)
  totalInterest: number;
  totalRepayment: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Period rate from annual %. r_period = (annualPct/100) * periodsPerYear^-1 */
function periodRate(annualRatePct: number, frequency: Frequency): number {
  const periodsPerYear =
    frequency === 'monthly' ? 12 :
    frequency === 'weekly'  ? 52 :
    /* quarterly */            4;
  return (annualRatePct / 100) / periodsPerYear;
}

/** Add one period to a YYYY-MM-DD date (no timezone drift). */
function addPeriod(dateStr: string, frequency: Frequency, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (frequency === 'monthly') {
    const dt = new Date(Date.UTC(y, m - 1 + n, d));
    return dt.toISOString().slice(0, 10);
  }
  if (frequency === 'quarterly') {
    const dt = new Date(Date.UTC(y, m - 1 + n * 3, d));
    return dt.toISOString().slice(0, 10);
  }
  // weekly
  const dt = new Date(Date.UTC(y, m - 1, d + n * 7));
  return dt.toISOString().slice(0, 10);
}

export function generateSchedule(input: ScheduleInput): ScheduleResult {
  if (input.principal <= 0)             throw new Error('principal must be > 0');
  if (input.tenure < 1)                 throw new Error('tenure must be >= 1');
  if (input.annualRatePct < 0)          throw new Error('annualRatePct must be >= 0');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate))
                                        throw new Error('firstDueDate must be YYYY-MM-DD');

  const r = periodRate(input.annualRatePct, input.frequency);

  let emi: number;
  if (input.method === 'reducing') {
    emi = r === 0
      ? input.principal / input.tenure
      : input.principal * r * Math.pow(1 + r, input.tenure) / (Math.pow(1 + r, input.tenure) - 1);
  } else {
    // flat: total interest is P * r * tenure, split evenly
    const totalInterest = input.principal * r * input.tenure;
    emi = (input.principal + totalInterest) / input.tenure;
  }

  const rows: ScheduleRow[] = [];
  let outstanding = input.principal;
  let totalInterest = 0;

  for (let i = 1; i <= input.tenure; i++) {
    const isLast = i === input.tenure;
    let interest: number;
    let principal: number;

    if (input.method === 'reducing') {
      interest = outstanding * r;
      principal = emi - interest;
    } else {
      // flat: same principal each period, same interest each period
      principal = input.principal / input.tenure;
      interest = (input.principal * r * input.tenure) / input.tenure;
    }

    // Last-row rounding adjustment: make the schedule sum exactly.
    if (isLast) {
      principal = outstanding;
      // No further interest adjustment needed for reducing (it's already the
      // declining-balance interest on the last outstanding). For flat the
      // interest stays as computed above.
    }

    interest = round2(interest);
    principal = round2(principal);
    outstanding = round2(outstanding - principal);
    totalInterest = round2(totalInterest + interest);

    rows.push({
      seq: i,
      dueDate: addPeriod(input.firstDueDate, input.frequency, i - 1),
      principalDue: principal,
      interestDue: interest,
      outstandingAfter: outstanding,
    });
  }

  const totalRepayment = round2(rows.reduce((s, r) => s + r.principalDue + r.interestDue, 0));
  return { rows, emi: round2(emi), totalInterest, totalRepayment };
}
