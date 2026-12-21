import React, { useEffect, useState } from 'react';
import { getKV, setKV } from '../core/storage';
import { FirstKnot } from './FirstKnot';
import { NormalPractice } from './NormalPractice';
import { KnotSchool } from './KnotSchool';
import { FirstAlphaRow } from './FirstAlphaRow';
import { TwoColorSwitch } from './TwoColorSwitch';
import { AlphaCourse } from './AlphaCourse';
import { useStore, go } from '../ui/store';
import { Header, Btn } from '../ui/components';
import { Icon } from '../ui/icons';
import { LESSONS } from './lessons';
import { DIAGRAMS } from './diagrams';
import { LibCard } from '../ui/Pages';
import { LIBRARY } from '../core/library';

type Difficulty = 'beginner' | 'intermediate' | 'advanced';
interface Entry {
  id: string;
  route: string;
  testId?: string;
  title: { en: string; fa: string };
  desc: { en: string; fa: string };
  difficulty: Difficulty;
  prereq: { en: string; fa: string };
  progressKey: string;
  max: number;
}
interface Category {
  id: string;
  title: { en: string; fa: string };
  desc: { en: string; fa: string };
  entries: Entry[];
}

const DIFF_LABEL: Record<Difficulty, { en: string; fa: string }> = {
  beginner: { en: 'Beginner', fa: 'مبتدی' },
  intermediate: { en: 'Intermediate', fa: 'متوسط' },
  advanced: { en: 'Advanced', fa: 'پیشرفته' },
};

const PREREQ_FA: Record<string, string> = {
  'None': 'ندارد',
  'Forward and backward knots': 'گره‌های جلو و عقب',
  'Standard Alpha colour switches': 'تعویض رنگ آلفای معمولی',
  'Technique chosen': 'انتخاب تکنیک',
  'First Alpha row': 'اولین ردیف آلفا',
};

function lessonEntry(id: string, difficulty: Difficulty, prereq: string): Entry {
  const l = LESSONS.find((x) => x.id === id)!;
  return {
    id, route: id, title: l.title,
    desc: { en: l.intro.en.split('.')[0] + '.', fa: l.intro.fa.split('.')[0] + '.' },
    difficulty,
    prereq: { en: prereq, fa: PREREQ_FA[prereq] ?? prereq },
    progressKey: id, max: l.steps.length,
  };
}

const courseEntry: Entry = {
  id: 'alpha-course', route: 'alpha-course',
  title: { en: 'Alpha beginner course — 7 modules', fa: 'دوره مقدماتی آلفا — ۷ ماژول' },
  desc: { en: 'Understand Alpha, prepare a real project, first row, turns, colour switches, Flat Alpha and finish a real beginner bracelet with saved coach progress.', fa: 'آلفا را بفهم، پروژه واقعی را آماده کن، ردیف اول، برگشت، تعویض رنگ، آلفای تخت و تمام کردن یک دستبند واقعی با پیشرفت ذخیره‌شده.' },
  difficulty: 'beginner',
  prereq: { en: 'None — no Normal course needed', fa: 'ندارد — به دوره Normal نیازی نیست' },
  progressKey: 'course', max: 7,
};

const CATEGORIES: Category[] = [
  {
    id: 'start', title: { en: 'Getting Started', fa: 'شروع کار' },
    desc: { en: 'Choose a technique and prepare threads. These lessons do not lock Alpha behind Normal.', fa: 'تکنیک را انتخاب کن و نخ‌ها را آماده کن. این درس‌ها آلفا را پشت دوره Normal قفل نمی‌کنند.' },
    entries: [
      { id: 'first-knot', route: 'first-knot', title: { en: 'My first knot', fa: 'اولین گره من' }, desc: { en: 'One half-hitch at a time with two real threads.', fa: 'هر بار یک نیم‌گره با دو نخ واقعی.' }, difficulty: 'beginner', prereq: { en: 'None', fa: 'ندارد' }, progressKey: 'first-knot-step', max: 9 },
      lessonEntry('technique', 'beginner', 'None'),
      lessonEntry('materials', 'beginner', 'None'),
      lessonEntry('prep', 'beginner', 'Technique chosen'),
    ],
  },
  {
    id: 'knots', title: { en: 'Knot School', fa: 'مدرسه گره' },
    desc: { en: 'F, B, FB and BF with slow replay, phase controls and manual self-checks.', fa: 'F، B، FB و BF با پخش آهسته، نمایش هر فاز و بررسی دستی خودت.' },
    entries: [
      { id: 'knot-school', route: 'knot-school', title: { en: 'Hands-on knot school', fa: 'مدرسه عملی گره‌ها' }, desc: { en: 'Practise one half-hitch at a time and check the finished knot yourself.', fa: 'هر بار یک نیم‌گره تمرین کن و گره تمام‌شده را خودت بررسی کن.' }, difficulty: 'beginner', prereq: { en: 'None', fa: 'ندارد' }, progressKey: 'knot-school', max: 4 },
      lessonEntry('forward', 'beginner', 'None'),
      lessonEntry('backward', 'beginner', 'None'),
      lessonEntry('fb', 'beginner', 'Forward and backward knots'),
      lessonEntry('bf', 'beginner', 'Forward and backward knots'),
      lessonEntry('symbols', 'beginner', 'None'),
    ],
  },
  {
    id: 'normal', title: { en: 'Normal Bracelets', fa: 'بافت معمولی (Normal)' },
    desc: { en: 'Strands move and swap places. Useful for classic stripes, but not required before Alpha.', fa: 'نخ‌ها جابه‌جا می‌شوند. برای راه‌راه کلاسیک مفید است، اما پیش‌نیاز آلفا نیست.' },
    entries: [
      { id: 'normal-candy', testId: 'normal-candy', route: 'normal-candy', title: { en: 'Candy Stripe practice', fa: 'تمرین راه‌راه مورب' }, desc: { en: 'Interactive physical strand order for diagonal stripes.', fa: 'تمرین تعاملی ترتیب نخ‌ها برای راه‌راه مورب.' }, difficulty: 'beginner', prereq: { en: 'Forward and backward knots', fa: 'گره‌های جلو و عقب' }, progressKey: 'normal-candy', max: 18 },
      { id: 'normal-chevron', testId: 'normal-chevron', route: 'normal-chevron', title: { en: 'Chevron practice', fa: 'تمرین هفتی' }, desc: { en: 'Mirrored halves meeting in the middle.', fa: 'دو نیمه قرینه که در وسط به هم می‌رسند.' }, difficulty: 'beginner', prereq: { en: 'Forward and backward knots', fa: 'گره‌های جلو و عقب' }, progressKey: 'normal-chevron', max: 16 },
      lessonEntry('candy', 'beginner', 'Forward and backward knots'),
      lessonEntry('chevron', 'beginner', 'Forward and backward knots'),
    ],
  },
  {
    id: 'alpha', title: { en: 'Alpha Bracelets', fa: 'دستبندهای آلفا' },
    desc: { en: 'Fixed base strings make a pixel image. Start with the independent 7-module beginner course.', fa: 'نخ‌های پایه ثابت تصویر پیکسلی می‌سازند. با دوره مستقل ۷ ماژول شروع کن.' },
    entries: [
      courseEntry,
      { id: 'first-alpha-row', route: 'first-alpha-row', title: { en: 'Your first Alpha row', fa: 'اولین ردیف آلفا' }, desc: { en: 'Five base strings, first row and straight-edge turn.', fa: 'پنج نخ پایه، ردیف اول و برگشت لبه صاف.' }, difficulty: 'beginner', prereq: { en: 'None — course modules 1–3 help', fa: 'ندارد — ماژول‌های ۱ تا ۳ دوره کمک می‌کنند' }, progressKey: 'first-alpha-row-v1', max: 5 },
      lessonEntry('alpha', 'beginner', 'None'),
      lessonEntry('firstalpha', 'beginner', 'None'),
      lessonEntry('practice', 'beginner', 'None'),
    ],
  },
  {
    id: 'flat', title: { en: 'Flat Alpha', fa: 'آلفای تخت' },
    desc: { en: 'After standard switches: trap the old thread inside an interior colour switch. Edge switches stay simple.', fa: 'بعد از تعویض‌های معمولی: نخ قبلی را داخل تعویض رنگ میانی مهار کن. تعویض لبه ساده می‌ماند.' },
    entries: [
      { id: 'two-color-switch', route: 'two-color-switch', title: { en: 'Two-colour switch practice', fa: 'تمرین تعویض رنگ دو رنگ' }, desc: { en: 'Compare Standard and Flat Alpha on the same real pattern.', fa: 'آلفای معمولی و تخت را روی یک طرح واقعی مقایسه کن.' }, difficulty: 'intermediate', prereq: { en: 'First Alpha row', fa: 'اولین ردیف آلفا' }, progressKey: 'two-color-switch-v1', max: 6 },
      lessonEntry('flatalpha', 'intermediate', 'Standard Alpha colour switches'),
    ],
  },
  {
    id: 'extra', title: { en: 'Additional Techniques', fa: 'تکنیک‌های بیشتر' },
    desc: { en: 'Edges, carrying threads, introducing colours and starting new working threads.', fa: 'لبه‌ها، حمل نخ‌ها، معرفی رنگ و اضافه کردن نخ گره‌زن جدید.' },
    entries: [
      lessonEntry('straightedge', 'beginner', 'None'),
      lessonEntry('switching', 'beginner', 'None'),
      lessonEntry('carrying', 'beginner', 'None'),
      lessonEntry('newthread', 'beginner', 'None'),
    ],
  },
  {
    id: 'finish', title: { en: 'Finishing', fa: 'تمام کردن' },
    desc: { en: 'Even tension, closures and fixing common mistakes without starting over.', fa: 'کشش یکنواخت، بستن و رفع اشتباه‌های رایج بدون شروع از اول.' },
    entries: [
      lessonEntry('tension', 'beginner', 'None'),
      lessonEntry('finishing', 'beginner', 'None'),
      lessonEntry('mistakes', 'beginner', 'None'),
    ],
  },
];

const ALL_ENTRIES = CATEGORIES.flatMap((c) => c.entries);
const SPECIAL_KEYS = ['first-knot-step', 'course', 'first-alpha-row-v1', 'two-color-switch-v1', 'knot-school', 'normal-candy', 'normal-chevron'];

export function Learn({ lessonId }: { lessonId?: string }) {
  const { t, lang, n } = useStore();
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [special, setSpecial] = useState<Record<string, number>>({});
  useEffect(() => {
    let active = true;
    Promise.all([
      getKV<Record<string, number>>('learning-progress'),
      getKV<number>('first-knot-step'),
      getKV<{ completed?: number[]; projectId?: string }>('alpha-course-v1'),
      getKV<number>('first-alpha-row-v1'),
      getKV<number>('two-color-switch-v1'),
      Promise.all(['F', 'B', 'FB', 'BF'].map((k) => getKV<number>('knot-school-v1:' + k))),
      getKV<number>('normal-practice-v1:candy-stripe'),
      getKV<number>('normal-practice-v1:chevron'),
    ]).then(([lp, fk, ac, far, tcs, ks, nc, nv]) => {
      if (!active) return;
      setProgress(lp ?? {});
      setSpecial({
        'first-knot-step': fk ?? 0,
        course: Array.isArray(ac?.completed) ? ac!.completed!.length : 0,
        'first-alpha-row-v1': far ?? 0,
        'two-color-switch-v1': tcs ?? 0,
        'knot-school': (ks as number[]).filter((v) => (v ?? 0) >= 7).length,
        'normal-candy': Math.min(18, nc ?? 0),
        'normal-chevron': Math.min(16, nv ?? 0),
      });
    });
    return () => { active = false; };
  }, [lessonId]);
  if (lessonId === 'alpha-course') return <AlphaCourse />;
  if (lessonId === 'first-knot') return <FirstKnot />;
  if (lessonId === 'knot-school') return <KnotSchool />;
  if (lessonId === 'first-alpha-row') return <FirstAlphaRow />;
  if (lessonId === 'two-color-switch') return <TwoColorSwitch />;
  if (lessonId === 'normal-candy' || lessonId === 'normal-chevron') return <NormalPractice key={lessonId} kind={lessonId === 'normal-candy' ? 'candy-stripe' : 'chevron'} />;
  if (lessonId) {
    const i = LESSONS.findIndex((l) => l.id === lessonId);
    const L = LESSONS[i];
    if (!L) return <div className="page"><Header title={t('notFound')} back="learn" /></div>;
    const next = LESSONS[i + 1];
    return (
      <div className="page lesson">
        <Header title={L.title[lang]} back="learn" sub={L.group} />
        <GuidedLesson key={L.id} lesson={L} next={next} />
      </div>
    );
  }

  const fa = lang === 'fa';
  const entryProgress = (e: Entry): number => {
    if (SPECIAL_KEYS.includes(e.progressKey)) {
      if (e.progressKey === 'knot-school') return (special['knot-school'] ?? 0) / 4;
      return Math.min(1, (special[e.progressKey] ?? 0) / Math.max(1, e.max));
    }
    return Math.min(1, (progress[e.progressKey] ?? 0) / Math.max(1, e.max));
  };
  const courseDone = (special.course ?? 0) >= 7;
  const nextEntry = !courseDone ? courseEntry : ALL_ENTRIES.find((e) => entryProgress(e) < 1) ?? courseEntry;
  const isDone = (e: Entry) => entryProgress(e) >= 0.999;

  return (
    <div className="page academy">
      <Header title={t('learn')} />
      <section className="card academy-hero" data-testid="academy-recommended">
        <span className="studio-eyebrow">{fa ? 'از اینجا شروع کن' : 'RECOMMENDED NEXT'}</span>
        <h2>{fa ? 'دوره مقدماتی آلفا — ۷ ماژول' : 'Alpha beginner course — 7 modules'}</h2>
        <p>{fa ? 'بدون نیاز به دوره Normal. در پایان یک دستبند واقعی می‌بافی و پیشرفتت ذخیره می‌شود.' : 'No Normal course needed. Finish with a real executable bracelet and saved weaving progress.'}</p>
        <div className="bar"><i style={{ width: (Math.min(7, special.course ?? 0) / 7) * 100 + '%' }} /></div>
        <Btn block kind="primary" data-testid="alpha-course-start" onClick={() => go('learn/alpha-course')}>{courseDone ? (fa ? 'مرور دوره آلفا' : 'Review Alpha course') : (special.course ? (fa ? 'ادامه دوره آلفا' : 'Continue Alpha course') : (fa ? 'شروع دوره آلفا' : 'Start Alpha course'))}</Btn>
        <div className="row-gap"><Btn kind="ghost" onClick={() => go('learn/first-knot')}>{fa ? 'اولین گره با نخ واقعی' : 'First knot with real thread'}</Btn><Btn kind="ghost" onClick={() => go('learn/knot-school')}>{fa ? 'مدرسه گره' : 'Knot School'}</Btn></div>
      </section>
      <div className="studio-tip">{fa ? 'می‌توانی مستقیم از آلفا شروع کنی. دروس Normal فقط وقتی پیشنهاد می‌شوند که واقعاً برای یادگیری راه‌راه معمولی لازم باشند.' : 'You can start directly with Alpha. Normal lessons are recommended only when you actually want classic Normal stripes.'}</div>
      <nav className="academy-paths" aria-label={fa ? 'مسیرهای یادگیری' : 'Learning paths'}>
        {CATEGORIES.map((cat) => <a key={cat.id} href={'#academy-' + cat.id} onClick={(e)=>{e.preventDefault();document.getElementById('academy-'+cat.id)?.scrollIntoView({behavior:'smooth',block:'start'});}}>{fa ? cat.title.fa : cat.title.en}</a>)}
      </nav>
      {CATEGORIES.map((cat) => {
        const done = cat.entries.filter(isDone).length;
        return <section key={cat.id} id={'academy-' + cat.id} className="academy-category" data-testid={'category-' + cat.id}>
          <div className="academy-cat-head"><div><h3 className="section-title">{fa ? cat.title.fa : cat.title.en}</h3><p className="muted small">{fa ? cat.desc.fa : cat.desc.en}</p></div><span className="academy-count">{n(done)} / {n(cat.entries.length)}</span></div>
          <div className="academy-list">
            {cat.entries.map((e, idx) => {
              const pct = Math.round(entryProgress(e) * 100);
              const doneEntry = pct >= 100;
              const rec = e.id === nextEntry.id;
              return <button key={cat.id + ':' + e.id} type="button" className={'academy-item ' + (doneEntry ? 'done ' : '') + (rec ? 'recommended' : '')} data-testid={e.testId ?? ('learn-item-' + e.id)} onClick={() => go('learn/' + e.route)}>
                <span className="academy-art">{doneEntry ? '✓' : rec ? '▶' : n(idx + 1)}</span>
                <span className="academy-body">
                  <span className="academy-title"><b>{fa ? e.title.fa : e.title.en}</b><em className={'diff ' + e.difficulty}>{fa ? DIFF_LABEL[e.difficulty].fa : DIFF_LABEL[e.difficulty].en}</em>{rec && !doneEntry && <em className="rec-badge">{fa ? 'پیشنهاد بعدی' : 'Recommended next'}</em>}</span>
                  <small className="muted">{fa ? e.desc.fa : e.desc.en}</small>
                  <span className="academy-meta"><small>{fa ? 'پیش‌نیاز' : 'Prerequisite'}: {fa ? e.prereq.fa : e.prereq.en}</small><span className="academy-progress"><i style={{ width: pct + '%' }} /><small>{doneEntry ? (fa ? 'کامل' : 'Complete') : pct > 0 ? `${n(pct)}٪` : (fa ? 'شروع‌نشده' : 'Not started')}</small></span></span>
                </span>
                <Icon name="fwd" />
              </button>;
            })}
          </div>
        </section>;
      })}
    </div>
  );
}

function GuidedLesson({ lesson: L, next }: { lesson: typeof LESSONS[number]; next?: typeof LESSONS[number] }) {
  const { t, lang, n } = useStore();
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    getKV<Record<string, number>>('learning-progress').then((p) => {
      if (active) { setStep(Math.max(0, Math.min(L.steps.length, p?.[L.id] ?? 0))); setLoaded(true); }
    });
    return () => { active = false; };
  }, [L.id]);
  const move = (v: number) => { setStep(v); void getKV<Record<string, number>>('learning-progress').then((p) => setKV('learning-progress', { ...p, [L.id]: v })); };
  const done = step >= L.steps.length;
  const s = L.steps[Math.min(step, L.steps.length - 1)];
  const D = s.diagram ? DIAGRAMS[s.diagram] : null;
  if (!loaded) return <p role="status">{lang === 'fa' ? 'در حال باز کردن درس…' : 'Opening lesson…'}</p>;
  return <>
    <p className="lead">{step === 0 ? L.intro[lang] : lang === 'fa' ? 'نخ‌ها را آماده نگه دارید؛ با سرعت خودتان پیش بروید.' : 'Keep your threads in place and go at your own pace.'}</p>
    <div className="bar" role="progressbar" aria-valuenow={Math.min(step, L.steps.length)} aria-valuemin={0} aria-valuemax={L.steps.length}><i style={{ width: 100 * Math.min(step, L.steps.length) / L.steps.length + '%' }} /></div>
    {!done ? <section className="card mono-lesson-action">
      <small className="muted">{n(step + 1)} / {n(L.steps.length)}</small>
      {D && <div className="diagram-wrap"><D /></div>}
      <p className="lead">{s.text[lang]}</p>
      {L.id === 'knot-school' && <Btn block kind="primary" onClick={() => go('learn/knot-school')}>{lang === 'fa' ? 'باز کردن مدرسه گره' : 'Open Knot school'}</Btn>}
      {L.id === 'firstalpha' && <Btn block kind="primary" onClick={() => go('learn/first-alpha-row')}>{lang === 'fa' ? 'شروع ردیف اول با راهنما' : 'Start the guided first row'}</Btn>}
      <div className="mono-lesson-nav"><Btn disabled={step === 0} onClick={() => move(step - 1)}>{t('back')}</Btn><Btn kind="primary" data-testid="lesson-next" onClick={() => move(step + 1)}>{lang === 'fa' ? 'آماده‌ام، مرحله بعد' : 'Ready, next step'}</Btn></div>
    </section> : <section className="card mono-lesson-action">
      <h2>{lang === 'fa' ? 'این درس تمام شد' : 'Lesson complete'}</h2>
      <p>{lang === 'fa' ? 'اگر حرکت را با نخ واقعی انجام نداده‌اید، قبل از درس بعد تمرین کنید.' : 'If you have not tried this with real threads, practise before the next lesson.'}</p>
      {(L.id === 'candy' || L.id === 'chevron') && <Btn block kind="primary" onClick={() => go(L.id === 'candy' ? 'learn/normal-candy' : 'learn/normal-chevron')}>{lang === 'fa' ? 'شروع تمرین تعاملی با نخ واقعی' : 'Start interactive physical practice'}</Btn>}
      {L.practice && L.id !== 'candy' && L.id !== 'chevron' && <div className="hscroll">{L.practice.map((id) => { const item = LIBRARY.find((x) => x.id === id); return item ? <LibCard key={id} item={item} /> : null; })}</div>}
      <Btn onClick={() => move(0)}>{lang === 'fa' ? 'مرور درس' : 'Repeat lesson'}</Btn>
      <Btn kind="primary" block onClick={() => go(next ? 'learn/' + next.id : 'learn')}>{next ? t('nextLesson') + ': ' + next.title[lang] : t('learn')}</Btn>
    </section>}
  </>;
}
