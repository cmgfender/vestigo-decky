import type { Said as Parts } from '../lib/api';
import { day } from '../lib/words';

/** A sentence from Vestigo, with its numbers, games and days standing out. */
export const Said = ({ parts }: { parts: Parts }) => <>{parts.map((x, i) => typeof x === 'string' ? x
  : <b key={i} style={{ color: '#fff' }}>{'b' in x ? x.b : 't' in x ? x.t : 'd' in x ? day(x.d, x.p) : ''}</b>)}</>;

/** Some lines lean on the ones before them ("15% of it"): not for showing one at a time. */
export const standsAlone = (f: { id: string }) => f.id !== 'known' && f.id !== 'concentration';
