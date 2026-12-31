import { DialogButton } from '@decky/ui';
import { Component, type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { GRADIENT, STATUS } from '../lib/words';
import type { Status } from '../lib/api';
import { portrait } from '../lib/art';
import { coverApp } from '../lib/steam';

/** Whatever goes wrong inside stays inside: Steam's own page is never taken down by ours. */
export class Safe extends Component<{ children: ReactNode; name: string; instead?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(`[Vestigo] ${this.props.name}`, error); }
  render() { return this.state.failed ? this.props.instead ?? null : this.props.children; }
}

export const Mark = ({ size = 18 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M4.06 4.16 5.53 7.01" opacity="0.6" /><path d="M7.96 11.72 9.43 14.56" opacity="0.85" />
    <path d="M14.57 14.56 16.04 11.72M18.47 7.01 19.94 4.16" /><circle cx="12" cy="19.54" r="2.2" fill="currentColor" stroke="none" />
  </svg>
);

export const Bar = ({ percent, height = 4, style }: { percent: number; height?: number; style?: CSSProperties }) => (
  <div style={{ height, borderRadius: height, background: 'rgba(255,255,255,.16)', overflow: 'hidden', ...style }}>
    <div style={{ width: `${Math.max(0, Math.min(100, percent))}%`, height: '100%', background: GRADIENT, borderRadius: height }} />
  </div>
);

export const StatusPill = ({ status }: { status: Status }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 99, background: STATUS[status].color, color: '#fff', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: '18px' }}>
    {STATUS[status].icon && <span style={{ fontSize: 10, display: 'inline-flex' }}>{STATUS[status].icon}</span>}{STATUS[status].label.replace(' (100%)', '')}
  </span>
);

export const Muted = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <div style={{ color: '#a5adbd', fontSize: 13, lineHeight: 1.4, ...style }}>{children}</div>;

/** A cover over whatever stands behind it: the one Vestigo has, then Steam's, then what is behind. */
export const Picture = ({ url }: { url: string | null }) => (url && /^https?:/.test(url) ? <img src={url} alt="" loading="lazy" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
  onError={(e) => { const app = coverApp(url), el = e.currentTarget; if (app && el.src !== portrait(app)) el.src = portrait(app); else el.style.display = 'none'; }} /> : null);

/** Says that something is on its way, but only when it takes a moment: a flash of words is worse than none. */
export function Wait({ loading, error, again }: { loading: boolean; error: string | null; again?: () => void }) {
  const [late, set] = useState(false);
  useEffect(() => { if (!loading) { set(false); return; } const t = setTimeout(() => set(true), 350); return () => clearTimeout(t); }, [loading]);
  return error ? <><Muted style={{ margin: '4px 0 12px', color: '#ffd9a8' }}>{error}</Muted>{again && <DialogButton style={{ width: 'auto', minWidth: 0, padding: '8px 16px', fontSize: 14, marginBottom: 14 }} onClick={again}>Try again</DialogButton>}</> : loading && late ? <Muted style={{ margin: '4px 0 12px' }}>Loading…</Muted> : null;
}

export const Cover = ({ url, title, width = 40 }: { url: string | null; title: string; width?: number }) => (
  <div style={{ width, height: width * 1.5, borderRadius: 4, overflow: 'hidden', flex: 'none', background: 'linear-gradient(135deg,#2b3145,#1a1f2c)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8c96ab', fontWeight: 700, fontSize: width / 2.4, position: 'relative' }}>
    <span aria-hidden="true">{title.trim().charAt(0).toUpperCase()}</span>
    <Picture url={url} />
  </div>
);
