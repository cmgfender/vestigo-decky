/**
 * The nearest part of what Steam drew that fits, level by level. Decky's own search goes through everything
 * even after it found it; this runs for every cover, so it stops at the first and never goes far.
 */
export function nearest(root: any, fits: (x: any) => boolean, most = 400): any {
  const line: any[] = [root];
  for (let i = 0; i < line.length && i < most; i++) {
    const x = line[i];
    if (!x || typeof x !== 'object') continue;
    if (Array.isArray(x)) { for (const c of x) if (c && typeof c === 'object') line.push(c); continue; }
    if (fits(x)) return x;
    const kids = x.props?.children;
    if (kids && typeof kids === 'object') line.push(kids);
  }
  return null;
}
