import { useSyncExternalStore } from 'react';
const w = window as any;
export const call = async (name: string, args: unknown[]) => (await fetch(w.BACKEND, { method: 'POST', body: JSON.stringify({ name, args }) })).json();
export const callable = (name: string) => (...args: unknown[]) => call(name, args);
const on = new Map<string, Set<any>>();
export const addEventListener = (n: string, f: any) => { on.set(n, (on.get(n) ?? new Set()).add(f)); return f; };
export const removeEventListener = (n: string, f: any) => { on.get(n)?.delete(f); };
let at = 0;
w.pump = async () => { for (const [n, ...a] of await call('_events', [at])) { at++; on.get(n)?.forEach((f) => f(...a)); } };
setInterval(w.pump, 200);
w.patches = new Map(); w.routes = new Map(); w.toasts = [];
export const routerHook = {
  addPatch: (r: string, f: any) => { w.patches.set(r, f); return f; }, removePatch: (r: string) => w.patches.delete(r),
  addRoute: (r: string, c: any) => w.routes.set(r, c), removeRoute: (r: string) => w.routes.delete(r),
};
const heard = new Set<() => void>();
export const toaster = { toast: (t: any) => { w.toasts = [...w.toasts, t]; heard.forEach((f) => f()); } };
export const useToasts = () => useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, () => w.toasts);
export const useQuickAccessVisible = () => true;
export const definePlugin = (f: any) => f;
