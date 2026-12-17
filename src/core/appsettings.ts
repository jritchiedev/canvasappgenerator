// App details that Studio keeps under Settings > General and on the Apps list: description, tile
// colour, language, a global error handler and the "leave without saving?" prompt.

import { formula } from './yaml';

export interface AppSettings {
  /** Shown under the app's name on the Apps list and in Settings > General. */
  description?: string;
  /** Tile colour on the Apps list and in Teams, as #RRGGBB. */
  color?: string;
  /** Language and region of the app, e.g. en-US or de-DE. */
  locale?: string;
  /** 'report': App.OnError records each unhandled error with Trace (seen in Monitor and Application
   *  Insights) and shows a plain message instead of Studio's default banner. */
  errors?: 'default' | 'report';
  /** Ask before the user leaves the app (App.ConfirmExit). */
  confirmExit?: boolean;
}

export const defaultAppSettings: Required<Pick<AppSettings, 'errors' | 'confirmExit'>> = { errors: 'default', confirmExit: false };

/** #RRGGBB (or #RGB) as the RGBA(r,g,b,1) text Studio stores; null when it is not a colour. */
export function hexToRgba(hex: string | undefined): string | null {
  const m = (hex ?? '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return `RGBA(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},1)`;
}

/** A locale tag Studio accepts (en-US, fr-CA, zh-Hans-CN); null otherwise. */
export function cleanLocale(s: string | undefined): string | null {
  const t = (s ?? '').trim();
  return /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/.test(t) ? t : null;
}

export const ON_ERROR_REPORT =
  'Trace(\n    "Unhandled error: " & FirstError.Message,\n    TraceSeverity.Error,\n    {Source: FirstError.Source, Observed: FirstError.Observed}\n);\n' +
  'Notify(\n    "Something went wrong. " & FirstError.Message,\n    NotificationType.Error\n)';

/** App properties (formulas without the leading =) for these settings. */
export function appSettingsProps(s: AppSettings | undefined): Record<string, string> {
  const p: Record<string, string> = {};
  if (s?.errors === 'report') p.OnError = ON_ERROR_REPORT;
  if (s?.confirmExit) p.ConfirmExit = 'true';
  return p;
}

/** App properties as pa.yaml lines under App > Properties. */
export function appPropsYaml(p: Record<string, string>): string {
  return Object.keys(p)
    .sort((a, b) => a.localeCompare(b))
    .map((k) => formula(k, p[k].replace(/^=/, ''), 4))
    .join('');
}

/** Steps for an app the user already has (pasting instead of the app file). */
export function appSettingsSteps(s: AppSettings | undefined): string[] {
  const out: string[] = [];
  if (s?.description) out.push(`Settings > General > Description: ${s.description}`);
  if (s?.errors === 'report') out.push('Select App in the Tree view and set OnError to the formula in App.pa.yaml (it reports unhandled errors).');
  if (s?.confirmExit) out.push('Select App and set ConfirmExit to true.');
  return out;
}
