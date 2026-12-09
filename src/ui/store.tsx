import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppSettings, Calibration, Motif, Project, ThreadSize } from '../core/types';
import * as db from '../core/storage';
import { DEFAULT_CALIBRATION, composeBracelet, defaultBracelet, effectiveCal, baseStringsFor } from '../core/compose';
import { buildPlan, validatePlan } from '../core/engine';
import { measure } from '../core/calc';
import { analyzeDetail } from '../core/gridops';
import { DICT, type DictKey } from './i18n';
import { renderBracelet } from '../core/render';

export const APP_VERSION = '1.0.0';

export const defaultSettings = (): AppSettings => ({
  lang: (navigator.language || '').startsWith('fa') ? 'fa' : 'en',
  theme: 'system',
  voice: false,
  wakeLock: true,
  animSpeed: 1,
  calibration: structuredClone(DEFAULT_CALIBRATION),
  onboarded: false,
});

export function derive(p: Project, calibration: Record<ThreadSize, Calibration>) {
  const cal = effectiveCal(calibration[p.bracelet.thread], p.bracelet.tension);
  const comp = composeBracelet(p.motif, p.bracelet, cal);
  const plan = buildPlan(comp.grid, {
    straightEdges: p.bracelet.straightEdges,
    carry: p.bracelet.carry,
    colorSwitch: p.bracelet.colorSwitch,
    introduceWhenNeeded: p.bracelet.introduceWhenNeeded,
    baseColor: Math.min(p.bracelet.baseColor, p.motif.palette.length - 1),
  });
  const issues = validatePlan(plan, comp.grid);
  const meas = measure(plan, p.bracelet, cal);
  const detail = analyzeDetail(p.motif, p.bracelet.orientation);
  return { cal, comp, plan, meas, issues, detail, aspect: cal.rowH / cal.knotW };
}
export type Derived = ReturnType<typeof derive>;

export function makeThumb(p: Project, calibration: Record<ThreadSize, Calibration>): string {
  try {
    const d = derive(p, calibration);
    const c = renderBracelet(d.comp.grid, d.plan, { px: 5, aspect: d.aspect, view: 'front', shape: 'flat', closure: p.bracelet.closure, ends: false, baseColor: d.plan.palette[d.plan.baseColor], simple: false });
    // crop to a 3:1 window around the first motif copy
    const out = document.createElement('canvas');
    const h = c.height;
    const w = Math.min(c.width, h * 3);
    const start = Math.max(0, Math.min(c.width - w, (d.comp.motifOffsets[0] ?? 0) * 5 * d.aspect - h * 0.2));
    out.width = w;
    out.height = h;
    out.getContext('2d')!.drawImage(c, start, 0, w, h, 0, 0, w, h);
    return out.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function newProject(name: string, motif: Motif, extra: Partial<Project> = {}, brOver: Partial<Project['bracelet']> = {}): Project {
  const now = Date.now();
  return {
    schema: 1,
    id: db.uid(),
    name,
    createdAt: now,
    updatedAt: now,
    favorite: false,
    status: 'design',
    motif,
    bracelet: { ...defaultBracelet(), baseColor: motif.bg, ...brOver },
    progress: { knot: 0, done: false, seconds: 0, updatedAt: now },
    ...extra,
  };
}

interface Store {
  ready: boolean;
  settings: AppSettings;
  setSettings: (s: Partial<AppSettings>) => void;
  projects: Project[];
  saveProject: (p: Project, opts?: { thumb?: boolean }) => Promise<Project>;
  removeProject: (id: string) => Promise<void>;
  t: (k: DictKey, vars?: Record<string, string | number>) => string;
  lang: 'en' | 'fa';
  n: (v: number, digits?: number) => string;
  toast: (msg: string) => void;
  toastMsg: string | null;
  draft: React.MutableRefObject<any>;
}

const Ctx = createContext<Store>(null as any);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setS] = useState<AppSettings>(defaultSettings());
  const [projects, setProjects] = useState<Project[]>([]);
  const [toastMsg, setToast] = useState<string | null>(null);
  const draft = useRef<any>({});
  const tt = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const s = await db.getKV<AppSettings>(db.SETTINGS_KEY);
      if (s) setS({ ...defaultSettings(), ...s, calibration: { ...DEFAULT_CALIBRATION, ...(s.calibration || {}) } });
      const ps = await db.listProjects();
      setProjects(ps.sort((a, b) => b.updatedAt - a.updatedAt));
      setReady(true);
      db.requestPersistence();
    })();
  }, []);

  const setSettings = useCallback((patch: Partial<AppSettings>) => {
    setS((prev) => {
      const next = { ...prev, ...patch };
      db.setKV(db.SETTINGS_KEY, next);
      return next;
    });
  }, []);

  const lang = settings.lang;
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#1b1512' : '#f6efe4');
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [settings.theme]);

  const t = useCallback(
    (k: DictKey, vars?: Record<string, string | number>) => {
      let s: string = (DICT[lang] as any)[k] ?? (DICT.en as any)[k] ?? k;
      if (vars) for (const [key, v] of Object.entries(vars)) s = s.split('{' + key + '}').join(typeof v === 'number' ? fmtNum(v, lang) : v);
      return s;
    },
    [lang],
  );
  const n = useCallback((v: number, digits = 0) => fmtNum(v, lang, digits), [lang]);

  const saveProject = useCallback(
    async (p: Project, opts: { thumb?: boolean } = {}) => {
      const np = { ...p, updatedAt: Date.now() };
      if (opts.thumb !== false) np.thumb = makeThumb(np, settings.calibration);
      await db.saveProject(np);
      setProjects((ps) => [np, ...ps.filter((x) => x.id !== np.id)]);
      return np;
    },
    [settings.calibration],
  );
  const removeProject = useCallback(async (id: string) => {
    await db.deleteProject(id);
    setProjects((ps) => ps.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(tt.current);
    tt.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const value = useMemo(
    () => ({ ready, settings, setSettings, projects, saveProject, removeProject, t, lang, n, toast, toastMsg, draft }),
    [ready, settings, setSettings, projects, saveProject, removeProject, t, lang, n, toast, toastMsg],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function fmtNum(v: number, lang: 'en' | 'fa', digits = 0): string {
  return new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(v);
}

// ---------- tiny hash router ----------
export function useRoute(): string[] {
  const [h, setH] = useState(location.hash);
  useEffect(() => {
    const on = () => setH(location.hash);
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return h.replace(/^#\/?/, '').split('/').filter(Boolean);
}
export const go = (path: string) => {
  location.hash = '#/' + path.replace(/^\//, '');
};

export { baseStringsFor };
