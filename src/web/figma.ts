import { topFrames, frameNameMap, type VariablesMeta } from '../core';

type J = any;

export interface FileApi {
  key: string;
  get(path: string): Promise<J>;
  download(url: string): Promise<Uint8Array>;
}

export interface Folder { id: string; name: string }
export interface FileEntry { key: string; name: string; thumbnail?: string; modified?: string }
export interface FrameInfo { id: string; name: string; page: string; width: number; height: number }
export interface Outline { key: string; name: string; modified?: string; pages: { name: string; frames: FrameInfo[] }[] }

export function parseFigmaUrl(s: string): { key: string; nodeId: string | null } | null {
  const m = s.match(/figma\.com\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/);
  const key = m ? m[1] : /^[A-Za-z0-9]{15,}$/.test(s.trim()) ? s.trim() : null;
  if (!key) return null;
  const n = s.match(/[?&]node-id=([^&#]+)/);
  return { key, nodeId: n ? decodeURIComponent(n[1]).replace('-', ':') : null };
}

export function parseTeamUrl(s: string): string | null {
  const m = s.match(/team\/(\d+)/) ?? s.trim().match(/^(\d{6,})$/);
  return m ? m[1] : null;
}

export class FigmaError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export class Figma {
  constructor(private token: string) {}

  async get(path: string): Promise<J> {
    let res: Response;
    try {
      res = await fetch(`https://api.figma.com${path}`, { headers: { 'X-Figma-Token': this.token } });
    } catch {
      throw new FigmaError('Figma could not be reached. Check your internet connection and try again.', 0);
    }
    if (res.ok) return res.json();
    let detail = '';
    try {
      const body = await res.json();
      detail = String(body?.message ?? body?.err ?? '');
    } catch {
      detail = '';
    }
    if (res.status === 401) throw new FigmaError('Figma did not accept this token. It may have expired: tokens last up to 90 days. Make a new one in Figma under Settings, Security.', 401);
    if (res.status === 403) throw new FigmaError(detail && /scope/i.test(detail) ? `This token is missing an access setting. ${detail}` : 'This token cannot open that. Check that your Figma account can see it, and that the token has read access.', 403);
    if (res.status === 404) throw new FigmaError('Figma could not find it. Check the link.', 404);
    if (res.status === 429) throw new FigmaError('Figma is limiting requests. Wait a minute, then try again.', 429);
    throw new FigmaError(`Figma answered with an error (${res.status}). ${detail}`.trim(), res.status);
  }

  async download(url: string): Promise<Uint8Array> {
    const res = await fetch(url);
    if (!res.ok) throw new FigmaError(`A picture did not download (${res.status}).`, res.status);
    return new Uint8Array(await res.arrayBuffer());
  }

  forFile(key: string): FileApi {
    return { key, get: (p) => this.get(p), download: (u) => this.download(u) };
  }

  async me(): Promise<{ name: string; email?: string; img?: string }> {
    const r = await this.get('/v1/me');
    return { name: r.handle ?? r.email ?? 'Figma user', email: r.email, img: r.img_url };
  }

  async team(teamId: string): Promise<{ name: string; folders: Folder[] }> {
    try {
      const r = await this.get(`/v2/teams/${teamId}/folders`);
      return { name: r.name, folders: (r.folders ?? []).map((f: J) => ({ id: String(f.id), name: f.name })) };
    } catch (e) {
      if (!(e instanceof FigmaError) || ![400, 403, 404].includes(e.status)) throw e;
      const r = await this.get(`/v1/teams/${teamId}/projects`).catch(() => {
        throw e;
      });
      return { name: r.name, folders: (r.projects ?? []).map((f: J) => ({ id: String(f.id), name: f.name })) };
    }
  }

  async folder(folderId: string): Promise<{ folders: Folder[]; files: FileEntry[] }> {
    const toFiles = (r: J): FileEntry[] => (r.files ?? []).map((f: J) => ({ key: f.key, name: f.name, thumbnail: f.thumbnail_url, modified: f.last_modified }));
    try {
      const [sub, files] = await Promise.all([
        this.get(`/v2/folders/${folderId}/folders`).catch(() => ({ folders: [] })),
        this.get(`/v2/folders/${folderId}/files`),
      ]);
      return { folders: (sub.folders ?? []).map((f: J) => ({ id: String(f.id), name: f.name })), files: toFiles(files) };
    } catch (e) {
      if (!(e instanceof FigmaError) || ![400, 403, 404].includes(e.status)) throw e;
      return { folders: [], files: toFiles(await this.get(`/v1/projects/${folderId}/files`)) };
    }
  }

  async outline(key: string): Promise<Outline> {
    const doc = await this.get(`/v1/files/${key}?depth=3`);
    const pages = new Map<string, FrameInfo[]>();
    for (const p of doc.document?.children ?? []) pages.set(p.name, []);
    for (const f of topFrames(doc)) {
      const bb = f.node.absoluteBoundingBox ?? {};
      pages.get(f.page)?.push({ id: f.id, name: f.name, page: f.page, width: Math.round(bb.width ?? 0), height: Math.round(bb.height ?? 0) });
    }
    return { key, name: doc.name, modified: doc.lastModified, pages: [...pages].map(([name, frames]) => ({ name, frames })) };
  }

  async thumbnails(key: string, frames: FrameInfo[], width = 320): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    const byScale = new Map<number, string[]>();
    for (const f of frames) {
      const s = Math.max(0.05, Math.min(1, Math.round((width / Math.max(1, f.width)) * 20) / 20));
      byScale.set(s, [...(byScale.get(s) ?? []), f.id]);
    }
    for (const [scale, ids] of byScale) {
      for (let i = 0; i < ids.length; i += 40) {
        const part = ids.slice(i, i + 40);
        const r = await this.get(`/v1/images/${key}?ids=${encodeURIComponent(part.join(','))}&format=png&scale=${scale}`);
        Object.assign(out, Object.fromEntries(Object.entries(r.images ?? {}).filter(([, u]) => !!u)));
      }
    }
    return out;
  }

  async frames(outline: Outline, ids: string[], log: (s: string) => void): Promise<J> {
    const pageOf = new Map(outline.pages.flatMap((p) => p.frames.map((f) => [f.id, p.name] as const)));
    const pages = new Map<string, J[]>();
    const file: J = { name: outline.name, document: { children: [] }, components: {}, componentSets: {} };
    for (let i = 0; i < ids.length; i += 8) {
      const part = ids.slice(i, i + 8);
      log(ids.length > 8 ? `Loading frames ${i + 1} to ${Math.min(ids.length, i + 8)} of ${ids.length}` : `Loading ${ids.length === 1 ? 'the frame' : `${ids.length} frames`}`);
      const r = await this.get(`/v1/files/${outline.key}/nodes?ids=${encodeURIComponent(part.join(','))}&geometry=paths`);
      for (const id of part) {
        const e = r.nodes?.[id];
        if (!e?.document) continue;
        const page = pageOf.get(id) ?? 'Page';
        pages.set(page, [...(pages.get(page) ?? []), e.document]);
        Object.assign(file.components, e.components ?? {});
        Object.assign(file.componentSets, e.componentSets ?? {});
      }
    }
    file.document.children = [...pages].map(([name, children]) => ({ name, type: 'CANVAS', children }));
    file.frameNames = Object.fromEntries(outline.pages.flatMap((p) => p.frames.map((f) => [f.id, f.name])));
    if (!Object.keys(file.frameNames).length) file.frameNames = frameNameMap(file);
    return file;
  }

  async variables(key: string): Promise<VariablesMeta | null> {
    try {
      return (await this.get(`/v1/files/${key}/variables/local`)).meta ?? null;
    } catch {
      return null;
    }
  }
}
