import { useShortcuts } from '../lib/shortcuts';
import { useAuth } from '../lib/auth';
import { currentFyLabel } from '../lib/fy';

export function StatusBar() {
  const { openHelp } = useShortcuts();
  const { user } = useAuth();

  return (
    <div className="hidden md:flex fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-slate-50/95 backdrop-blur text-xs items-center px-3 py-1.5 gap-4">
      <button onClick={openHelp} className="font-medium text-slate-700 hover:text-brand-700 whitespace-nowrap">
        <kbd className="px-1 bg-white border border-slate-300 rounded font-mono">?</kbd> Shortcuts
      </button>
      <span className="text-slate-300">·</span>
      <span className="text-slate-600 whitespace-nowrap">
        <kbd className="px-1 bg-white border border-slate-300 rounded font-mono">Alt+letter</kbd> to switch screens
      </span>
      <span className="text-slate-300">·</span>
      <span className="text-slate-600 whitespace-nowrap">
        <kbd className="px-1 bg-white border border-slate-300 rounded font-mono">N</kbd> new
      </span>
      <span className="text-slate-300">·</span>
      <span className="text-slate-600 whitespace-nowrap">
        <kbd className="px-1 bg-white border border-slate-300 rounded font-mono">Esc</kbd> back
      </span>
      <span className="ml-auto text-slate-500 whitespace-nowrap">
        FY <span className="font-medium text-slate-700">{currentFyLabel()}</span> · {user?.email} ({user?.role})
      </span>
    </div>
  );
}
