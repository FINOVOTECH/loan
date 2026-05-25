import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export interface Shortcut {
  /** Single character key in lowercase, or special: 'Escape', 'F1', 'Enter', '?' */
  key: string;
  alt?: boolean;
  ctrl?: boolean;
  shift?: boolean;
  description: string;
  /** Group label for the help overlay. */
  group?: string;
  showInBar?: boolean;
  handler: () => void;
}

interface Ctx {
  register: (s: Shortcut) => () => void;
  list: Shortcut[];
  openHelp: () => void;
  closeHelp: () => void;
  helpOpen: boolean;
}

const ShortcutsCtx = createContext<Ctx | null>(null);

function matchesEvent(e: KeyboardEvent, s: Shortcut): boolean {
  if (!!s.alt !== e.altKey) return false;
  if (!!s.ctrl !== (e.ctrlKey || e.metaKey)) return false;
  if (!!s.shift !== e.shiftKey) return false;
  if (s.key.length === 1) return e.key.toLowerCase() === s.key.toLowerCase();
  return e.key === s.key;
}

function isEditableTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (t.isContentEditable) return true;
  return false;
}

export function ShortcutsProvider({ children }: { children: ReactNode }) {
  // Live registry — mutated synchronously by register/unregister.
  // Not held in state, to avoid render storms when many shortcuts register.
  const registry = useRef<Shortcut[]>([]);
  // A separate state for the help overlay's snapshot of the registry.
  const [snapshot, setSnapshot] = useState<Shortcut[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpOpenRef = useRef(helpOpen);
  useEffect(() => { helpOpenRef.current = helpOpen; }, [helpOpen]);

  const register = useCallback((s: Shortcut) => {
    registry.current.push(s);
    return () => {
      const i = registry.current.indexOf(s);
      if (i >= 0) registry.current.splice(i, 1);
    };
  }, []);

  const openHelp = useCallback(() => {
    setSnapshot([...registry.current]);
    setHelpOpen(true);
  }, []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const editable = isEditableTarget(e.target);

      // Built-in: '?' or F1 toggles help
      if (!editable && (e.key === '?' || e.key === 'F1')) {
        e.preventDefault();
        if (helpOpenRef.current) {
          setHelpOpen(false);
        } else {
          setSnapshot([...registry.current]);
          setHelpOpen(true);
        }
        return;
      }
      // Esc closes help if open
      if (e.key === 'Escape' && helpOpenRef.current) {
        e.preventDefault();
        setHelpOpen(false);
        return;
      }

      for (const s of registry.current) {
        if (!matchesEvent(e, s)) continue;
        const hasModifier = !!(s.alt || s.ctrl);
        if (!hasModifier && s.key !== 'Escape' && editable) continue;
        e.preventDefault();
        s.handler();
        return;
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <ShortcutsCtx.Provider value={{ register, list: snapshot, openHelp, closeHelp, helpOpen }}>
      {children}
    </ShortcutsCtx.Provider>
  );
}

export function useShortcuts() {
  const ctx = useContext(ShortcutsCtx);
  if (!ctx) throw new Error('useShortcuts requires ShortcutsProvider');
  return ctx;
}

/** Register a single shortcut for the lifetime of the calling component. */
export function useShortcut(s: Shortcut, deps: unknown[] = []) {
  const { register } = useShortcuts();
  // Stash the latest handler in a ref so the registered closure doesn't go stale.
  const ref = useRef(s);
  ref.current = s;
  useEffect(() => {
    return register({
      ...s,
      handler: () => ref.current.handler(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function formatCombo(s: Shortcut): string {
  const parts: string[] = [];
  if (s.ctrl) parts.push('Ctrl');
  if (s.alt) parts.push('Alt');
  if (s.shift) parts.push('Shift');
  parts.push(s.key.length === 1 ? s.key.toUpperCase() : s.key);
  return parts.join('+');
}
