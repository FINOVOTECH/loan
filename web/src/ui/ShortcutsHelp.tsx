import { useShortcuts, formatCombo, type Shortcut } from '../lib/shortcuts';

export function ShortcutsHelp() {
  const { helpOpen, closeHelp, list } = useShortcuts();
  if (!helpOpen) return null;

  // Group by .group, default 'General'
  const groups = new Map<string, Shortcut[]>();
  for (const s of list) {
    const g = s.group ?? 'General';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(s);
  }
  // Always include built-ins
  if (!groups.has('Help')) groups.set('Help', []);
  groups.get('Help')!.push({ key: '?', description: 'Show/hide this help', handler: () => {} } as Shortcut);
  groups.get('Help')!.push({ key: 'F1', description: 'Show/hide this help', handler: () => {} } as Shortcut);
  groups.get('Help')!.push({ key: 'Escape', description: 'Close overlay / cancel', handler: () => {} } as Shortcut);

  const groupOrder = ['Navigate', 'Actions', 'Form', 'Help', 'General'];
  const ordered = [...groups.entries()].sort((a, b) => {
    const ai = groupOrder.indexOf(a[0]); const bi = groupOrder.indexOf(b[0]);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" onClick={closeHelp}>
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h2 className="font-semibold text-slate-800">Keyboard shortcuts</h2>
          <button onClick={closeHelp} className="btn-secondary" autoFocus>Close (Esc)</button>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {ordered.map(([group, items]) => (
            <div key={group}>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{group}</h3>
              <ul className="space-y-1.5">
                {items.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-700">{s.description}</span>
                    <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-xs font-mono text-slate-700 whitespace-nowrap">
                      {formatCombo(s)}
                    </kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
          Single-letter shortcuts (like <kbd className="px-1 bg-white border rounded">N</kbd>) work outside input fields. <kbd className="px-1 bg-white border rounded">Alt</kbd> combos work anywhere.
        </div>
      </div>
    </div>
  );
}
