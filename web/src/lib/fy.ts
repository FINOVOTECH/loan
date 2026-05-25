export function currentFyLabel(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (m >= 4) return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  return `${y - 1}-${String(y % 100).padStart(2, '0')}`;
}

export function nearbyFyLabels(): string[] {
  const cur = currentFyLabel();
  const [a] = cur.split('-').map(Number);
  return [-1, 0, 1, 2].map((d) => {
    const y = a + d;
    return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  });
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
