// Stand-ins that look and are nested roughly as Steam's own parts are. The patch helpers are Decky's real ones.
import './react-global';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
export { afterPatch } from '../../node_modules/@decky/ui/dist/utils/patcher.js';
export { findInReactTree } from '../../node_modules/@decky/ui/dist/utils/react/react.js';
export { createReactTreePatcher } from '../../node_modules/@decky/ui/dist/utils/react/treepatcher.js';
export const appDetailsClasses = { InnerContainer: '_inner_1x' };
export const staticClasses = { Title: 'title' };
const w = window as any;
w.steamModules ??= [];
export const findModuleExport = (f: any) => w.steamModules.flatMap((m: any) => Object.values(m)).find((e: any) => { try { return f(e); } catch { return false; } });
export const findModuleDetailsByExport = (f: any) => { for (const m of w.steamModules) for (const e of Object.values(m)) if (f(e)) return [m, e]; return []; };
export const fakeRenderComponent = (f: any) => f({});
export const moduleScopes = new Map();

let modal: ReactNode = null, path = '/';
const heard = new Set<() => void>(); const tell = () => heard.forEach((f) => f());
const sub = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
export const usePath = () => useSyncExternalStore(sub, () => path);
export const useModal = () => useSyncExternalStore(sub, () => modal);
export const Navigation = { Navigate: (p: string) => { path = p; tell(); }, CloseSideMenus: () => { w.shut = true; }, NavigateToExternalWeb: (u: string) => { w.web = u; } };
w.go = (p: string) => { modal = null; Navigation.Navigate(p); };
export const showModal = (m: ReactNode) => { modal = m; tell(); return { Close: () => { modal = null; tell(); }, Update: () => {} }; };

export const Focusable = ({ children, onActivate, noFocusRing, focusClassName, onOKActionDescription, 'flow-children': _f, ...p }: any) => <div tabIndex={onActivate ? 0 : undefined} onClick={onActivate} {...p}>{children}</div>;
export const DialogButton = ({ children, onClick, style, disabled, focusable, noFocusRing, ...p }: any) => <button className="btn" disabled={disabled} onClick={onClick} style={style} {...p}>{children}</button>;
export const Field = ({ label, description, children, childrenLayout, focusable, indentLevel = 0, bottomSeparator, disabled }: any) => (
  <div className="field" tabIndex={focusable ? 0 : undefined} style={{ paddingLeft: 16 + indentLevel * 18, borderBottom: bottomSeparator === 'none' ? 0 : undefined, opacity: disabled ? .45 : 1, flexDirection: childrenLayout === 'below' ? 'column' : 'row', alignItems: childrenLayout === 'below' ? 'stretch' : 'center' }}>
    {(label || description) && <div style={{ flex: 1, minWidth: 0 }}><div className="label">{label}</div>{description && <div className="desc">{description}</div>}</div>}
    <div style={{ flex: childrenLayout === 'below' ? undefined : 'none' }}>{children}</div></div>);
export const ToggleField = ({ checked, onChange, disabled, ...p }: any) => <Field {...p} disabled={disabled}><button role="switch" aria-label={p.label} aria-checked={checked} disabled={disabled} className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><i /></button></Field>;
export const SliderField = ({ value, min, max, step, onChange, ...p }: any) => <Field {...p}><input type="range" aria-label={p.label} style={{ width: 220 }} {...{ value, min, max, step }} onChange={(e) => onChange(Number(e.target.value))} /></Field>;
export const DropdownItem = ({ rgOptions, selectedOption, onChange, ...p }: any) => <Field {...p}><select value={selectedOption} onChange={(e) => onChange({ data: e.target.value })}>{rgOptions.map((o: any) => <option key={o.data} value={o.data}>{o.label}</option>)}</select></Field>;
export const TextField = ({ label, description, bIsPassword, bShowClearAction, ...p }: any) => <label className="text"><span>{label}</span><input type={bIsPassword ? 'password' : 'text'} {...p} />{description && <div className="desc">{description}</div>}</label>;
export const ButtonItem = ({ children, onClick }: any) => <button className="btn" style={{ width: '100%' }} onClick={onClick}>{children}</button>;
export const PanelSection = ({ title, children }: any) => <section className="panel">{title && <h3>{title}</h3>}{children}</section>;
export const PanelSectionRow = ({ children }: any) => <div className="prow">{children}</div>;
export const MenuItem = ({ children, onSelected }: any) => <div className="mitem" onClick={onSelected}>{children}</div>;
export const ModalRoot = ({ children }: any) => <div className="modal">{children}</div>;
export const ConfirmModal = ({ strTitle, strDescription, strOKButtonText, onOK }: any) => <div className="modal small"><h2>{strTitle}</h2><p>{strDescription}</p><div style={{ display: 'flex', gap: 8 }}><button className="btn" onClick={() => { modal = null; tell(); onOK(); }}>{strOKButtonText}</button><button className="btn" onClick={() => { modal = null; tell(); }}>Cancel</button></div></div>;
export const SidebarNavigation = ({ title, pages }: any) => {
  const at = usePath(); const now = pages.find((p: any) => p.route === at) ?? pages[0]; useState(0);
  return <div className="side"><nav><h1>{title}</h1>{pages.map((p: any, i: number) => p === 'separator' ? <hr key={i} /> : <div key={p.route} className={`tab ${p === now ? 'now' : ''}`} onClick={() => Navigation.Navigate(p.route)}>{p.icon}<span>{p.title}</span></div>)}</nav><main><h2>{now.title}</h2><div key={now.route}>{now.content}</div></main></div>;
};
