import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, go, newProject, derive, APP_VERSION, makeThumb } from './store';
import { Btn, Header, IconBtn, Seg, Toggle, Badge, Empty, BraceletPreview, Sheet } from './components';
import { Icon } from './icons';
import { LIBRARY, type LibraryItem } from '../core/library';
import { defaultBracelet } from '../core/compose';
import { exportProjectsJSON, parseProjectsJSON } from '../core/exports';
import { downloadBlob } from '../core/render';
import { getKV, uid } from '../core/storage';
import type { Project } from '../core/types';
import { deriveProjectStage, projectStageLabel } from '../core/project-stage';
import { CalibrationSheet } from './Project';
import { LESSONS } from '../learn/lessons';

// ---------------- Home ----------------
export function Home() {
  const { t, n, projects, settings, lang } = useStore();
  const fa = lang === 'fa';
  const active = projects.filter((p) => !p.progress.done && (p.progress.knot > 0 || p.status === 'design' || p.status === 'weaving')).sort((a, b) => (b.progress.updatedAt || b.updatedAt) - (a.progress.updatedAt || a.updatedAt))[0];
  const activeTotal = useMemo(() => {
    if (!active) return 1;
    try { return derive(active, settings.calibration).plan.knots.length; } catch { return 1; }
  }, [active, settings.calibration]);
  const activePct = active ? (active.progress.done ? 100 : Math.min(100, Math.round(100 * active.progress.knot / Math.max(1, activeTotal)))) : 0;
  const hero = useMemo(() => {
    const item = LIBRARY.find((l) => l.id === 'crescent-moon')!;
    const p = newProject('hero', item.motif, {}, { layout: 'repeat', repeatGap: 2 });
    return derive(p, settings.calibration);
  }, [settings.calibration]);
  const activeStage = active ? deriveProjectStage(active) : null;
  const activeIsWeave = activeStage === 'weave';
  const activeHref = active ? (activeIsWeave ? `weave/${active.id}` : `project/${active.id}`) : '';
  const activeAction = activeIsWeave
    ? (active.progress.knot > 0 ? (fa ? 'ادامه بافت' : 'Continue weaving') : (fa ? 'شروع بافت' : 'Start weaving'))
    : activeStage === 'prepare'
      ? (fa ? 'دیدن نخ‌ها' : 'View threads')
      : (fa ? 'مرور طرح' : 'Review design');
  const activeHint = active
    ? active.progress.knot > 0
      ? (fa ? `رج بعدی آماده است · ${n(activePct)}٪ بافته شده` : `Next row is ready · ${n(activePct)}% woven`)
      : activeIsWeave
        ? (fa ? 'همه‌چیز آماده است — اولین گره را بزن' : 'Everything is ready — tie your first knot')
        : activeStage === 'prepare'
          ? (fa ? 'طرح تأیید شد — نوبت آماده‌سازی نخ‌هاست' : 'Design ready — gather your threads next')
          : (fa ? 'طرح ذخیره شد — قبل از بافت یک نگاه بینداز' : 'Design saved — review it before you start')
    : '';
  return (
    <div className="page home home-clean">
      <header className="home-head">
        <div className="brand">
          <Logo />
          <div><h1>Knotly Mono</h1></div>
        </div>
        <IconBtn icon="settings" label={t('settings')} onClick={() => go('settings')} />
      </header>

      {active && (
        <section className="home-continue home-continue-hero" data-testid="home-continue">
          <div className="home-continue-art" dir="ltr">{active.thumb ? <img src={active.thumb} alt="" /> : <Icon name="spool" size={34} />}</div>
          <div className="home-continue-copy grow">
            <span className="studio-eyebrow">{fa ? 'قدم بعدی تو' : 'YOUR NEXT STEP'}</span>
            <h2>{active.progress.knot > 0 ? (fa ? 'همان‌جا که رها کردی ادامه بده' : 'Pick up where you left off') : activeIsWeave ? (fa ? 'آماده اولین گره‌ای' : 'Ready for your first knot') : (fa ? 'دستبندت منتظر توست' : 'Your bracelet is waiting')}</h2>
            <b className="home-continue-name">{active.name}</b>
            <span className={`p-stage home-stage p-stage-${activeStage}`}>{projectStageLabel(activeStage!, fa)}</span>
            {active.progress.knot > 0 && <div className="bar"><i style={{ width: activePct + '%' }} /></div>}
            <small className="muted">{activeHint}</small>
          </div>
          <div className="home-continue-actions">
            <Btn kind="primary" onClick={() => go(activeHref)} data-testid="home-continue-action">{activeAction}</Btn>
            {activeIsWeave && <button className="home-pattern-link" onClick={() => go(`project/${active.id}`)}>{fa ? 'دیدن نخ‌ها و آماده‌سازی' : 'Materials & setup'} <span aria-hidden="true">→</span></button>}
          </div>
        </section>
      )}

      <section className={'home-create' + (active ? ' compact' : '')}>
        <div className="home-create-copy">
          <span className="studio-eyebrow">{active ? (fa ? 'شروع تازه' : 'NEW PROJECT') : (fa ? 'دستبند آلفا از تصویر خودت' : 'ALPHA BRACELETS FROM YOUR PICTURE')}</span>
          <h2>{active ? (fa ? 'دستبند جدیدی بساز.' : 'Start a new bracelet.') : (fa ? 'یک تصویر را به دستبند تبدیل کن.' : 'Turn a picture into a bracelet.')}</h2>
          <p>{fa ? 'تصویر را اضافه کن، اندازه را انتخاب کن و گره‌به‌گره با راهنمای گام‌به‌گام بباف.' : 'Add a picture, choose the size, and weave it knot by knot with a step-by-step coach.'}</p>
          <Btn kind={active ? 'soft' : 'primary'} icon="image" block onClick={() => go('create')} data-testid="cta-create">{fa ? 'ساخت دستبند' : 'Create a bracelet'}</Btn>
          <button className="home-pattern-link" onClick={() => go('library')}>{fa ? 'یا از یک طرح آماده شروع کن' : 'Or start from a ready-made pattern'} <span aria-hidden="true">→</span></button>
        </div>
        <div className="home-create-art" dir="ltr"><BraceletPreview grid={hero.comp.grid} plan={hero.plan} aspect={hero.aspect} closure="braids" baseColor={hero.plan.palette[0]} name="hero" compact /></div>
      </section>

      <section className="home-learn card" data-testid="home-learn">
        <div className="home-learn-mark" aria-hidden="true"><Icon name="learn" size={28} /></div>
        <div className="grow">
          <span className="studio-eyebrow">{fa ? 'تازه شروع کرده‌ای؟' : 'NEW TO WEAVING?'}</span>
          <h2>{fa ? 'با یک درس کوتاه شروع کن.' : 'Learn with your hands, one small step at a time.'}</h2>
          <p>{fa ? 'آلفا را از صفر یاد بگیر: هفت قدم کوتاه تصویری با انیمیشن واقعی گره و تمرین‌های سریع. بدون نیاز به دوره Normal.' : 'Alpha from zero: seven short visual steps with real knot animations and quick checks. No Normal course needed.'}</p>
        </div>
        <Btn kind="soft" onClick={() => go('learn')} data-testid="cta-learn">{fa ? 'شروع یادگیری' : 'Start learning'}</Btn>
      </section>
      <p className="muted small center home-version">{t('offlineNote')} · v{APP_VERSION}</p>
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
      <div className="libcard-body">
        <b>{item.name[lang]}</b>
        <span className="libcard-meta"><Badge level={item.difficulty} /><span className="libcard-meta-dot" aria-hidden="true">·</span><span className="muted">{t('nStrings', { n: item.motif.h })}</span></span>
      </div>
    </button>
  );
}

export function Library({ itemId }: { itemId?: string }) {
  const { t, settings, lang } = useStore();
  const fa = lang === 'fa';
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'builtin' | 'mine'>('builtin');
  const [diff, setDiff] = useState<'all' | 'beginner' | 'intermediate' | 'advanced'>('all');
  const [fav, setFav] = useState(false);
  const item = itemId ? LIBRARY.find((l) => l.id === itemId) : undefined;
  if (item) return <LibraryDetail item={item} />;
  const ql = q.trim().toLowerCase();
  const builtins = LIBRARY.filter((l) => (diff === 'all' || l.difficulty === diff) && (!ql || l.name.en.toLowerCase().includes(ql) || l.name.fa.includes(ql)));
  return (
    <div className="page library-page">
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
        builtins.length ? <div className="grid-cards">{builtins.map((it) => <LibCard key={it.id} item={it} />)}</div>
          : <Empty icon="search" title={fa ? 'طرحی پیدا نشد' : 'No patterns found'}>
              <p className="muted empty-copy">{fa ? 'جست‌وجو یا فیلتر را عوض کن.':'Try another search or clear the filters.'}</p>
              <Btn small onClick={() => { setQ(''); setDiff('all'); }}>{fa ? 'پاک کردن فیلترها' : 'Clear filters'}</Btn>
            </Empty>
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
export const projectStage = deriveProjectStage;

export function ProjectList({ filter, sort = 'recent' }: { filter: (p: Project) => boolean; sort?: 'recent' | 'name' | 'progress' }) {
  const { lang, t, n, settings } = useStore();
  const fa = lang === 'fa';
  const list = projectsSort(useStore().projects.filter(filter), sort);
  if (!list.length) return <Empty icon="spool" title={t('noProjects')}><Btn kind="primary" icon="image" onClick={() => go('create')}>{t('createFromImage')}</Btn></Empty>;
  return (
    <div className="plist">
      {list.map((p) => {
        let total = 1, dims = '';
        try {
          const d = derive(p, settings.calibration);
          total = d.plan.knots.length;
          dims = `${n(d.meas.widthCm, 1)} × ${n(d.spec.wovenLengthCm, 1)} cm · ${n(d.plan.cols)} ${t('baseStrings')}`;
        } catch { /* */ }
        const st = deriveProjectStage(p);
        const pct = st === 'complete' ? 100 : Math.round((100 * p.progress.knot) / Math.max(1, total));
        const action = st === 'weave' ? (fa ? 'ادامه' : 'Continue') : st === 'complete' ? (fa ? 'مرور' : 'Review') : st === 'prepare' ? (fa ? 'آماده‌سازی' : 'Prepare') : (fa ? 'باز کردن' : 'Open');
        return (
          <button key={p.id} className={`pitem pitem-${st}`} data-stage={st} onClick={() => go(st === 'weave' ? `weave/${p.id}` : `project/${p.id}`)}>
            <div className="pthumb" dir="ltr">{p.thumb ? <img src={p.thumb} alt="" /> : <Icon name="image" />}</div>
            <div className="grow pitem-body">
              <span className={`p-stage p-stage-${st}`}><i />{projectStageLabel(st, fa)}</span>
              <b>{p.favorite ? '★ ' : ''}{p.name}</b>
              <small className="muted pitem-dims" dir="ltr">{dims}</small>
              {st === 'weave'
                ? <><div className="bar"><i style={{ width: pct + '%' }} /></div><small className="muted">{n(pct)}% · {n(p.progress.knot)} / {n(total)} {fa ? 'گره' : 'knots'}</small></>
                : <small className="muted">{st === 'complete' ? (fa ? `${n(total)} گره کامل شده` : `${n(total)} knots complete`) : st === 'prepare' ? (fa ? 'طرح تأیید شد — نخ‌ها آماده شوند' : 'Design confirmed — threads are next') : (fa ? 'در انتظار تأیید طرح' : 'Waiting for design approval')}</small>}
            </div>
            <span className={`p-action ${st === 'weave' || st === 'prepare' ? 'primary' : ''}`}>{action} <Icon name="fwd" className="flipx" size={16} /></span>
          </button>
        );
      })}
    </div>
  );
}

function projectsSort(list: Project[], sort: 'recent' | 'name' | 'progress') {
  return list.slice().sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'progress' ? b.progress.knot - a.progress.knot : b.updatedAt - a.updatedAt));
}

export function Projects() {
  const { t, projects, saveProject, toast, lang } = useStore();
  const fa = lang === 'fa';
  const [tab, setTab] = useState<'all' | 'design' | 'prepare' | 'weave' | 'complete'>('all');
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => {
    let live = true;
    getKV('create-draft').then((v) => { if (live) setHasDraft(!!v); }).catch(() => {});
    return () => { live = false; };
  }, [projects.length]);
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
  const stageFilter = (p: Project) => tab === 'all' || deriveProjectStage(p) === tab;
  const draftVisible = (tab === 'all' || tab === 'design') && hasDraft;
  const list = projects.filter(stageFilter);
  const visible = list.length + (draftVisible ? 1 : 0);
  const hasAny = projects.length > 0 || hasDraft;
  const counts = { all: projects.length + (hasDraft ? 1 : 0), design: projects.filter((p) => deriveProjectStage(p) === 'design').length + (hasDraft ? 1 : 0), prepare: projects.filter((p) => deriveProjectStage(p) === 'prepare').length, weave: projects.filter((p) => deriveProjectStage(p) === 'weave').length, complete: projects.filter((p) => deriveProjectStage(p) === 'complete').length };
  return (
    <div className="page projects-page">
      <Header title={fa ? 'پروژه‌های من' : 'My projects'} right={<>
        <IconBtn icon="upload" label={t('importJson')} onClick={() => fileRef.current?.click()} />
        <IconBtn icon="download" label={t('exportAll')} onClick={() => downloadBlob(exportProjectsJSON(projects), 'knotly-projects.json')} />
      </>} />
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => importJson(e.target.files?.[0])} data-testid="json-input" />
      {hasAny && <>
        <div className="projects-intro">
          <span className="studio-eyebrow">{fa ? 'کارهای تو' : 'YOUR WORK'}</span>
          <p>{fa ? 'همه‌چیز خودکار ذخیره می‌شود. هر دستبند در یکی از چهار مرحله روشن است.' : 'Everything saves automatically. Every bracelet lives in one of four clear stages.'}</p>
        </div>
        <div className="project-tabs" role="tablist" aria-label={fa ? 'وضعیت پروژه‌ها' : 'Project status'}>
          {([
            ['all', fa ? 'همه' : 'All'],
            ['design', fa ? 'طرح' : 'Design'],
            ['prepare', fa ? 'آماده‌سازی' : 'Prepare'],
            ['weave', fa ? 'بافت' : 'Weave'],
            ['complete', fa ? 'تمام' : 'Complete'],
          ] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} data-testid={'project-tab-' + id} onClick={() => setTab(id)}>{label}<span>{counts[id]}</span></button>)}
        </div>
      </>}
      {!hasAny ? (
        <div className="projects-empty">
          <Empty icon="spool" title={fa ? 'هنوز دستبندی نداری' : 'No bracelets yet'}>
            <p className="muted empty-copy">{fa ? 'یک تصویر را به الگو تبدیل کن یا از یک طرح آماده شروع کن؛ پیشرفتت خودکار ذخیره می‌شود.' : 'Turn a picture into a pattern or start from a ready-made design. Your progress saves automatically.'}</p>
            <div className="empty-actions">
              <Btn kind="primary" icon="image" onClick={() => go('create')}>{t('createFromImage')}</Btn>
              <Btn icon="library" onClick={() => go('library')}>{fa ? 'دیدن طرح‌های آماده' : 'Browse patterns'}</Btn>
            </div>
          </Empty>
        </div>
      ) : <>
        {draftVisible && (
          <button className="pitem pitem-draft" data-stage="design" onClick={() => go('create')}>
            <div className="pthumb" dir="ltr"><Icon name="create" /></div>
            <div className="grow pitem-body"><span className="p-stage p-stage-design"><i />{fa ? 'طرح' : 'Design'}</span><b>{fa ? 'پیش‌نویس ناتمام' : 'Unfinished draft'}</b><small className="muted">{fa ? 'از همان مرحله‌ای که رها کردی ادامه بده.' : 'Pick up from your last Create step.'}</small></div>
            <span className="p-action primary">{fa ? 'ادامه' : 'Continue'} <Icon name="fwd" className="flipx" size={16} /></span>
          </button>
        )}
        {list.length > 0 && <ProjectList filter={stageFilter} />}
        {visible === 0 && (
          <div className="stage-empty">
            <p className="muted small">{fa ? 'پروژه‌ای در این بخش نیست.' : 'Nothing in this stage yet.'}</p>
            <Btn small kind="ghost" onClick={() => setTab('all')}>{fa ? 'نمایش همه پروژه‌ها' : 'Show all projects'}</Btn>
          </div>
        )}
        <div className="projects-new-row"><Btn kind="primary" icon="plus" onClick={() => go('create')}>{fa ? 'دستبند جدید' : 'New bracelet'}</Btn></div>
      </>}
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
