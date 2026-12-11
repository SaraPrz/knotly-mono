import React, { useMemo, useRef, useState } from 'react';
import { useStore, go, newProject, derive, APP_VERSION, makeThumb } from './store';
import { Btn, Header, IconBtn, Seg, Toggle, Badge, Empty, BraceletPreview, Sheet } from './components';
import { Icon } from './icons';
import { LIBRARY, type LibraryItem } from '../core/library';
import { defaultBracelet } from '../core/compose';
import { exportProjectsJSON, parseProjectsJSON } from '../core/exports';
import { downloadBlob } from '../core/render';
import { uid } from '../core/storage';
import type { Project } from '../core/types';
import { CalibrationSheet } from './Project';
import { LESSONS } from '../learn/lessons';

// ---------------- Home ----------------
export function Home() {
  const { t, n, projects, settings, lang } = useStore();
  const active = projects.filter((p) => p.status === 'weaving' && !p.progress.done).sort((a, b) => b.progress.updatedAt - a.progress.updatedAt)[0];
  const hero = useMemo(() => {
    const item = LIBRARY.find((l) => l.id === 'crescent-moon')!;
    const p = newProject('hero', item.motif, {}, { layout: 'repeat', repeatGap: 2 });
    return derive(p, settings.calibration);
  }, [settings.calibration]);
  return (
    <div className="page home">
      <header className="home-head">
        <div className="brand">
          <Logo />
          <div>
            <h1>Knotly Mono</h1>
            <p className="muted">{t('tagline')}</p>
          </div>
        </div>
        <IconBtn icon="settings" label={t('settings')} onClick={() => go('settings')} />
      </header>

      <section className="studio-hero">
        <div className="studio-hero-copy"><span className="studio-eyebrow">{lang==='fa'?'استودیوی کوچک بافت تو':'YOUR LITTLE WEAVING STUDIO'}</span>
          <h2>{lang==='fa'?'از یک تصویر،\nتا یک دستبند.':'A picture.\nA thousand tiny knots.'}</h2>
          <p>{lang==='fa'?'طرح دلخواهت را انتخاب کن، به الگوی واقعی تبدیلش کن و گره به گره بباف.':'Turn something you love into a bracelet you make yourself.'}</p>
          <Btn kind="primary" icon="image" block onClick={()=>go('create')} data-testid="cta-create">{lang==='fa'?'ساخت از روی تصویر':'Design from a picture'}</Btn>
        </div>
        <div className="studio-hero-art" dir="ltr"><div className="studio-thread thread-a"/><div className="studio-thread thread-b"/><div className="studio-thread thread-c"/><BraceletPreview grid={hero.comp.grid} plan={hero.plan} aspect={hero.aspect} closure="braids" baseColor={hero.plan.palette[0]} name="hero" compact/><span>{lang==='fa'?'یک گره در هر پیکسل':'ONE KNOT PER PIXEL'}</span></div>
      </section>
      <button className="studio-learn-card" data-testid="cta-learn" onClick={()=>go('learn/first-knot')}>
        <svg viewBox="0 0 96 96" aria-hidden="true"><path d="M56 8v80" stroke="#688b9b" strokeWidth="9" strokeLinecap="round"/><path d="M16 12C16 50 80 20 80 48S24 79 25 48Q26 26 56 52L80 85" fill="none" stroke="#c47b58" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/><path d="M56 38v18" stroke="#688b9b" strokeWidth="9" strokeLinecap="round"/><path d="M27 48q10-12 29 4" fill="none" stroke="#c47b58" strokeWidth="9" strokeLinecap="round"/></svg>
        <span><small>{lang==='fa'?'برای شروع از صفر':'NEW TO WEAVING?'}</small><b>{lang==='fa'?'اولین گره‌ات را بباف':'Make your first knot'}</b><span>{lang==='fa'?'دو نخ، چند دقیقه، آموزش عملی.':'Two threads. A few minutes. Real practice.'}</span></span><Icon name="fwd" className="flipx"/>
      </button>

      {active && (
        <section className="card continue" onClick={() => go(`weave/${active.id}`)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go(`weave/${active.id}`);}}} role="button" tabIndex={0}>
          {active.thumb && <img src={active.thumb} alt="" />}
          <div className="grow">
            <div className="muted small">{t('continueWhere')}</div>
            <b>{active.name}</b>
            <div className="bar"><i style={{ width: Math.round(100 * active.progress.knot / Math.max(1, derive(active, settings.calibration).plan.knots.length)) + '%' }} /></div>
          </div>
          <Icon name="fwd" className="flipx" />
        </section>
      )}

      <section>
        <div className="section-head"><h3 className="section-title">{t('quickStart')}</h3></div>
        <div className="quick">
          <button className="quick-item" onClick={() => go('learn/forward')}><Icon name="learn" /><span>{t('learnKnots')}</span></button>
          <button className="quick-item" onClick={() => go('library')}><Icon name="library" /><span>{t('browsePatterns')}</span></button>
          <button className="quick-item" onClick={() => go('learn/practice')}><Icon name="star" /><span>{t('practiceProjects')}</span></button>
          <button className="quick-item" onClick={() => go('projects')}><Icon name="spool" /><span>{t('myProjects')}</span></button>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h3 className="section-title">{t('featured')}</h3>
          <button className="link" onClick={() => go('library')}>{t('seeAll')}</button>
        </div>
        <div className="hscroll">
          {LIBRARY.slice(2, 9).map((it) => <LibCard key={it.id} item={it} />)}
        </div>
      </section>
      <p className="muted small center">{t('offlineNote')} · v{APP_VERSION} · {lang === 'fa' ? n(projects.length) + ' پروژه' : projects.length + ' projects'}</p>
    </div>
  );
}

export function Logo({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <rect x="2" y="2" width="60" height="60" rx="16" fill="var(--accent)" />
      {[0, 1, 2, 3].map((r) =>
        [0, 1, 2].map((c) => (
          <ellipse key={`${r}${c}`} cx={20 + c * 12} cy={16 + r * 11} rx="5.4" ry="4.6" transform={`rotate(${r % 2 ? 18 : -18} ${20 + c * 12} ${16 + r * 11})`} fill={(r + c) % 3 === 0 ? '#fff3d6' : (r + c) % 3 === 1 ? '#f6d13a' : '#2b2118'} opacity={0.95} />
        )),
      )}
    </svg>
  );
}

// ---------------- Library ----------------
function useLibThumb(item: LibraryItem) {
  const { settings } = useStore();
  return useMemo(() => {
    const p = newProject(item.name.en, item.motif, {}, { layout: item.layout, repeatGap: item.repeatGap });
    return makeThumb(p, settings.calibration);
  }, [item, settings.calibration]);
}

export function LibCard({ item }: { item: LibraryItem }) {
  const { lang, t, n } = useStore();
  const thumb = useLibThumb(item);
  return (
    <button className="libcard" onClick={() => go(`library/${item.id}`)}>
      <div className="libthumb" dir="ltr"><img src={thumb} alt="" /></div>
      <b>{item.name[lang]}</b>
      <span className="row-gap small"><Badge level={item.difficulty} /> <span className="muted">{t('nStrings', { n: item.motif.h })}</span></span>
    </button>
  );
}

export function Library({ itemId }: { itemId?: string }) {
  const { t, settings } = useStore();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'builtin' | 'mine'>('builtin');
  const [diff, setDiff] = useState<'all' | 'beginner' | 'intermediate' | 'advanced'>('all');
  const [fav, setFav] = useState(false);
  const item = itemId ? LIBRARY.find((l) => l.id === itemId) : undefined;
  if (item) return <LibraryDetail item={item} />;
  const ql = q.trim().toLowerCase();
  const builtins = LIBRARY.filter((l) => (diff === 'all' || l.difficulty === diff) && (!ql || l.name.en.toLowerCase().includes(ql) || l.name.fa.includes(ql)));
  return (
    <div className="page">
      <Header title={t('library')} />
      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
      </div>
      <Seg value={tab} onChange={setTab} options={[{ v: 'builtin', l: t('builtIn') }, { v: 'mine', l: t('myDesigns') }]} />
      <div className="filters">
        <Seg value={diff} onChange={setDiff} options={[{ v: 'all', l: t('all') }, { v: 'beginner', l: t('beginner') }, { v: 'intermediate', l: t('intermediate') }, { v: 'advanced', l: t('advanced') }]} />
        {tab === 'mine' && <IconBtn icon="star" fill={fav} active={fav} label={t('favorites')} onClick={() => setFav(!fav)} />}
      </div>
      {tab === 'builtin' ? (
        <div className="grid-cards">{builtins.map((it) => <LibCard key={it.id} item={it} />)}</div>
      ) : (
        <ProjectList filter={(p) => (!fav || p.favorite) && (!ql || p.name.toLowerCase().includes(ql)) && (diff === 'all' || projectDifficulty(p) === diff)} />
      )}
    </div>
  );

  function projectDifficulty(p: Project) {
    try { return derive(p, settings.calibration).meas.difficulty; } catch { return 'beginner'; }
  }
}

function LibraryDetail({ item }: { item: LibraryItem }) {
  const { t, lang, n, saveProject, settings } = useStore();
  const p = useMemo(() => newProject(item.name[lang], item.motif, { builtinId: item.id }, { layout: item.layout, repeatGap: item.repeatGap }), [item, lang]);
  const d = useMemo(() => derive(p, settings.calibration), [p, settings.calibration]);
  const use = async (edit: boolean) => {
    const s = await saveProject({ ...p, id: uid(), motif: structuredClone(item.motif) });
    go(edit ? `edit/${s.id}` : `project/${s.id}`);
  };
  return (
    <div className="page">
      <Header title={item.name[lang]} back="library" sub={t(item.difficulty)} />
      <BraceletPreview grid={d.comp.grid} plan={d.plan} aspect={d.aspect} closure="braids" baseColor={d.plan.palette[d.plan.baseColor]} name={item.name.en} />
      <p>{item.desc[lang]}</p>
      <div className="chips static">
        <span className="chip">{t('nStrings', { n: d.plan.cols })}</span>
        <span className="chip">{t('nColors', { n: d.plan.threads.length })}</span>
        <span className="chip">{t('nRows', { n: d.plan.rows })}</span>
      </div>
      <div className="sticky-actions">
        <Btn kind="ghost" icon="pencil" onClick={() => use(true)}>{t('customizeDesign')}</Btn>
        <Btn kind="primary" icon="spool" onClick={() => use(false)} data-testid="use-pattern">{t('usePattern')}</Btn>
      </div>
    </div>
  );
}

// ---------------- Projects ----------------
export function ProjectList({ filter, sort = 'recent' }: { filter: (p: Project) => boolean; sort?: 'recent' | 'name' | 'progress' }) {
  const { projects, t, n, settings } = useStore();
  const list = projects.filter(filter).sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'progress' ? b.progress.knot - a.progress.knot : b.updatedAt - a.updatedAt));
  if (!list.length) return <Empty icon="spool" title={t('noProjects')}><Btn kind="primary" icon="image" onClick={() => go('create')}>{t('createFromImage')}</Btn></Empty>;
  return (
    <div className="plist">
      {list.map((p) => {
        let total = 1;
        try { total = derive(p, settings.calibration).plan.knots.length; } catch { /* */ }
        const pct = p.progress.done ? 100 : Math.round((100 * p.progress.knot) / total);
        return (
          <button key={p.id} className="pitem" onClick={() => go(`project/${p.id}`)}>
            <div className="pthumb" dir="ltr">{p.thumb ? <img src={p.thumb} alt="" /> : <Icon name="image" />}</div>
            <div className="grow">
              <b>{p.favorite ? '★ ' : ''}{p.name}</b>
              <span className="muted small">{t('status_' + p.status)} · {n(pct)}%</span>
              <div className="bar"><i style={{ width: pct + '%' }} /></div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function Projects() {
  const { t, projects, saveProject, toast } = useStore();
  const [tab, setTab] = useState<'active' | 'all' | 'done'>('active');
  const [sort, setSort] = useState<'recent' | 'name' | 'progress'>('recent');
  const fileRef = useRef<HTMLInputElement>(null);
  const importJson = async (f?: File) => {
    if (!f) return;
    try {
      const list = parseProjectsJSON(await f.text());
      for (const p of list) await saveProject({ ...newProject(p.name || 'Imported', p.motif), ...p, id: uid(), bracelet: { ...defaultBracelet(), ...(p.bracelet || {}) }, progress: p.progress || { knot: 0, done: false, seconds: 0, updatedAt: Date.now() } });
      toast(t('imported', { n: list.length }));
    } catch (e) {
      toast(t('importFailed'));
    }
  };
  return (
    <div className="page">
      <Header title={t('projects')} right={<>
        <IconBtn icon="upload" label={t('importJson')} onClick={() => fileRef.current?.click()} />
        <IconBtn icon="download" label={t('exportAll')} onClick={() => downloadBlob(exportProjectsJSON(projects), 'knotly-projects.json')} />
      </>} />
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => importJson(e.target.files?.[0])} data-testid="json-input" />
      <Seg value={tab} onChange={setTab} options={[{ v: 'active', l: t('activeTab') }, { v: 'all', l: t('all') }, { v: 'done', l: t('doneTab') }]} />
      <div className="filters"><Seg value={sort} onChange={setSort} options={[{ v: 'recent', l: t('sortRecent') }, { v: 'name', l: t('sortName') }, { v: 'progress', l: t('sortProgress') }]} /></div>
      <ProjectList sort={sort} filter={(p) => (tab === 'all' ? true : tab === 'done' ? p.progress.done : !p.progress.done && (p.status === 'weaving' || p.status === 'design'))} />
    </div>
  );
}

// ---------------- Settings ----------------
export function Settings() {
  const { t, settings, setSettings, projects, lang } = useStore();
  const [cal, setCal] = useState<null | 'fine' | 'standard' | 'thick'>(null);
  const [upd, setUpd] = useState('');
  return (
    <div className="page">
      <Header title={t('settings')} back="" />
      <section className="card">
        <label className="field-label">{t('language')}</label>
        <Seg value={settings.lang} onChange={(v) => setSettings({ lang: v })} options={[{ v: 'fa', l: 'فارسی' }, { v: 'en', l: 'English' }]} />
        <label className="field-label">{t('theme')}</label>
        <Seg value={settings.theme} onChange={(v) => setSettings({ theme: v })} options={[{ v: 'light', l: t('light') }, { v: 'dark', l: t('dark') }, { v: 'system', l: t('system') }]} />
      </section>
      <section className="card">
        <h3>{t('weavingMode')}</h3>
        <Toggle label={t('voice')} hint={t('voiceHint')} value={settings.voice} onChange={(v) => setSettings({ voice: v })} />
        <Toggle label={t('keepAwake')} hint={'wakeLock' in navigator ? t('keepAwakeHint') : t('notSupported')} value={settings.wakeLock} onChange={(v) => setSettings({ wakeLock: v })} />
      </section>
      <section className="card">
        <h3>{t('calibration')}</h3>
        <p className="muted small">{t('calibrateIntro')}</p>
        <div className="row-gap">
          {(['fine', 'standard', 'thick'] as const).map((k) => <Btn key={k} small icon="ruler" onClick={() => setCal(k)}>{t(k)}</Btn>)}
        </div>
      </section>
      <section className="card">
        <h3>{t('data')}</h3>
        <p className="muted small">{t('dataNote')}</p>
        <Btn icon="download" onClick={() => downloadBlob(exportProjectsJSON(projects), 'knotly-backup.json')}>{t('exportAll')}</Btn>
      </section>
      <section className="card">
        <h3>{t('about')}</h3>
        <p className="small">Knotly v{APP_VERSION}</p>
        <p className="muted small">{t('aboutText')}</p>
        <Btn small icon="replay" onClick={async () => {
          const reg = await navigator.serviceWorker?.getRegistration();
          if (!reg) return setUpd(t('noSw'));
          await reg.update();
          setUpd(reg.waiting ? t('updateReady') : t('upToDate'));
        }}>{t('checkUpdate')}</Btn>
        {upd && <p className="small">{upd}</p>}
      </section>
      {cal && <CalibrationSheet open onClose={() => setCal(null)} thread={cal} />}
    </div>
  );
}

export const _x = [Toggle, Sheet, LESSONS];
