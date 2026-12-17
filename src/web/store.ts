import type { WebOptions } from './pipeline';
import { defaultAppLayout, normalizeLayout, type AppLayout } from '../core/applayout';

const P = 'figma2pa.';

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(P + key);
    return v == null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(P + key);
    else localStorage.setItem(P + key, JSON.stringify(value));
  } catch {
    return;
  }
}

export interface Recent { source: 'figma' | 'penpot'; key: string; name: string; thumbnail?: string; opened: number }
export interface Team { id: string; name: string }
export interface Settings extends WebOptions { app: boolean; layout: AppLayout }

export const defaultSettings: Settings = {
  output: 'screen',
  app: false,
  imageMode: 'inline',
  responsive: 'smart',
  mergeBreakpoints: true,
  preserveAutoLayout: true,
  detectComponents: true,
  detectGalleries: true,
  includeHidden: false,
  fontScale: 0.75,
  useVariables: true,
  controlSet: 'classic',
  builtinIcons: false,
  layout: { ...defaultAppLayout },
};

export const store = {
  figmaToken: () => {
    const raw = localStorage.getItem(P + 'token');
    if (!raw) return '';
    try {
      const v = JSON.parse(raw);
      return typeof v === 'string' ? v : raw;
    } catch {
      return raw;
    }
  },
  setFigmaToken: (t: string | null) => write('token', t),
  penpot: () => read<{ base: string; token: string } | null>('penpot', null),
  setPenpot: (v: { base: string; token: string } | null) => write('penpot', v),
  teams: () => read<Team[]>('teams', []),
  setTeams: (t: Team[]) => write('teams', t),
  recent: () => read<Recent[]>('recent', []),
  addRecent(r: Recent) {
    const list = [r, ...store.recent().filter((x) => !(x.source === r.source && x.key === r.key))].slice(0, 8);
    write('recent', list);
  },
  forgetRecent(source: string, key: string) {
    write('recent', store.recent().filter((x) => !(x.source === source && x.key === key)));
  },
  settings: (): Settings => {
    const s = { ...defaultSettings, ...read<Partial<Settings>>('settings', {}) };
    // Older settings kept a fixed app as Sizing: off.
    s.layout = normalizeLayout(s.layout ?? (s.responsive === 'off' ? { fit: 'fixed' } : null));
    if (s.responsive === 'off') s.responsive = 'smart';
    return s;
  },
  setSettings: (s: Settings) => write('settings', s),
};
