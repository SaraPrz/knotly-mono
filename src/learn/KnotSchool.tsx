import React, { useEffect, useMemo, useState } from 'react';
import { Header, Btn, Seg } from '../ui/components';
import { KnotAnim } from '../ui/KnotAnim';
import { useStore, go } from '../ui/store';
import { getKV, setKV } from '../core/storage';

type KnotType = 'F' | 'B' | 'FB' | 'BF';
const HITCHES: Record<KnotType, ('f' | 'b')[]> = { F: ['f', 'f'], B: ['b', 'b'], FB: ['f', 'b'], BF: ['b', 'f'] };

export function KnotSchool() {
  const { lang, t, n } = useStore();
  const fa = lang === 'fa';
  const [type, setType] = useState<KnotType>('F');
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [replay, setReplay] = useState(0);
  const [checked, setChecked] = useState(false);
  const key = 'knot-school-v1:' + type;
  const total = 7;
  const hs = HITCHES[type];

  useEffect(() => {
    let alive = true;
    setReady(false);
    getKV<number>(key).then((v) => {
      if (!alive) return;
      setStep(Math.max(0, Math.min(total, v ?? 0)));
      setReady(true);
    });
    return () => { alive = false; };
  }, [key]);

  const move = async (v: number) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(total, v)));
    setReplay((r) => r + 1);
    await setKV(key, Math.max(0, Math.min(total, v)));
  };
  const half = step >= 1 && step <= 3 ? 0 : step >= 4 && step <= 6 ? 1 : step >= 7 ? 2 : -1;
  const phase = step === 1 || step === 4 ? 0.34 : step === 2 || step === 5 ? 0.71 : step === 3 || step === 6 || step >= 7 ? 1 : 0.34;
  const dir = hs[Math.min(1, Math.max(0, half < 0 ? 0 : half))];
  const motion = step === 1 || step === 4 ? 'over' : step === 2 || step === 5 ? 'through' : step === 3 || step === 6 ? 'pull' : 'check';
  const text = useMemo(() => {
    const left = fa ? 'چپ' : 'left';
    const right = fa ? 'راست' : 'right';
    const T = {
      setup: fa ? 'دو نخ ۳۰ سانتی‌متری با رنگ متفاوت بردار. سرشان را به میز بچسبان. نخ پایه را با دست آزاد صاف نگه دار؛ نخ گره‌زن باید آزاد باشد.' : 'Take two 30 cm threads in contrasting colours. Tape the tops to a table. Hold the base thread taut with your free hand; the working thread stays free.',
      over: fa ? `نخ گره‌زن را از روی نخ پایه به سمت ${dir === 'f' ? right : left} رد کن تا شکل ۴ ${dir === 'f' ? '' : 'برعکس'} بسازد. حلقه را باز نگه دار.` : `Cross the working thread OVER the base toward the ${dir === 'f' ? 'right' : 'left'}, making a ${dir === 'f' ? '"4"' : 'mirrored "4"'}. Keep the loop open.`,
      through: fa ? 'سر نخ را از زیر نخ پایه و از داخل حلقه بالا بیاور. هنوز محکم نکن؛ فقط مطمئن شو نخ از حلقه رد شده.' : 'Pass the end UNDER the base and up THROUGH the loop. Do not tighten yet; check that the end really came through.',
      pull: fa ? `نخ پایه را کشیده نگه دار و سر نخ گره‌زن را به سمت بالا و ${dir === 'f' ? right : left} بکش تا نیم‌گره به بالای نخ پایه برسد.` : `Keep the base taut and pull the working end up and to the ${dir === 'f' ? 'right' : 'left'} until the half-hitch sits at the top.`,
      check: fa ? 'حالا گره کامل شده است: دو نیم‌گره پشت سر هم. رنگ گره باید رنگ نخ گره‌زن باشد، نه رنگ نخ پایه.' : 'The full knot is now two half-hitches in a row. The knot must show the working-thread colour, not the base colour.',
    } as Record<string, string>;
    return T[motion];
  }, [motion, dir, fa]);

  if (!ready) return <div className="page"><Header title={fa ? 'مدرسه گره' : 'Knot school'} back="learn" /><p role="status">{fa ? 'در حال باز کردن تمرین…' : 'Opening practice…'}</p></div>;

  return (
    <div className="page lesson knot-school">
      <Header title={fa ? 'مدرسه گره' : 'Knot school'} back="learn" sub={fa ? 'با نخ واقعی، یک حرکت در هر مرحله' : 'Real thread, one physical motion at a time'} />
      <div className="bar" role="progressbar" aria-valuenow={step} aria-valuemin={0} aria-valuemax={total}><i style={{ width: (step / total) * 100 + '%' }} /></div>
      <section className="card mono-lesson-action">
        <Seg value={type} onChange={(v) => { setType(v as KnotType); setStep(0); setChecked(false); }} options={[{ v: 'F', l: 'F' }, { v: 'B', l: 'B' }, { v: 'FB', l: 'FB' }, { v: 'BF', l: 'BF' }]} label={fa ? 'نوع گره' : 'Knot type'} />
        <small className="muted">{fa ? 'مرحله' : 'Motion'} {n(Math.min(step + 1, total))} / {n(total)} · {step === 0 ? (fa ? 'آماده‌سازی' : 'Setup') : step >= 7 ? (fa ? 'بررسی نتیجه' : 'Check the result') : `${fa ? 'نیم‌گره' : 'Half-hitch'} ${n(half + 1)}`}</small>
        {step === 0 ? <>
          <h2>{fa ? 'دو نخ، یک پایه' : 'Two threads, one base'}</h2>
          <p className="lead">{text}</p>
          <div className="studio-tip">{fa ? 'اگر گره را اشتباه زدی، همان نیم‌گره را با سنجاق باز کن. لازم نیست کل کار را از اول شروع کنی.' : 'If a half-hitch is wrong, loosen that half-hitch with a pin. You do not need to restart the whole sample.'}</div>
        </> : <>
          <KnotAnim hitches={hs} active={half} color="#e8673c" baseColor="#2f7fc1" playing={playing} manualProgress={playing ? undefined : phase} speed={.6} view="front" replayKey={replay} labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }} onDone={() => setPlaying(false)} />
          <p className="lead" data-testid="knot-school-action">{text}</p>
          <div className="coach-hitches" aria-label={fa ? 'دو نیم‌گره' : 'Two half-hitches'}>
            {hs.map((h, i) => <div key={i} className={step >= 4 && i === 0 ? 'done' : half === i ? 'active' : ''}><b>{step >= 4 && i === 0 ? '✓' : n(i + 1)}</b><span>{h === 'f' ? (fa ? '۴ معمولی' : 'Forward 4') : (fa ? '۴ برعکس' : 'Mirrored 4')}</span></div>)}
          </div>
          {step >= 7 && <div className="studio-tip">
            <b>{fa ? 'بررسی با چشم و دست' : 'Check it yourself'}</b>
            <label className="check-line"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> {fa ? 'گره رنگ نخ گره‌زن را دارد.' : 'The knot shows the working-thread colour.'}</label>
            <label className="check-line"><input type="checkbox" /> {fa ? 'حلقه شل یا فاصله بین دو نیم‌گره نیست.' : 'There is no loose loop or gap between the two half-hitches.'}</label>
            <label className="check-line"><input type="checkbox" /> {fa ? 'نخ پایه صاف است و گره به بالا رسیده.' : 'The base is straight and the knot sits at the top.'}</label>
          </div>}
          <div className="mono-lesson-nav">
            <Btn disabled={step === 0} onClick={() => move(step - 1)}>{t('back')}</Btn>
            <Btn kind="ghost" onClick={() => { setReplay((r) => r + 1); setPlaying(true); }}>{t('replay')}</Btn>
            {step >= total ? <Btn kind="primary" onClick={() => move(1)}>{fa ? 'تمرین دوباره' : 'Practise again'}</Btn> : <Btn kind="primary" data-testid="knot-school-next" onClick={() => move(step + 1)}>{step >= total - 1 ? (fa ? 'بررسی نتیجه' : 'Check result') : (fa ? 'انجام دادم' : 'I did it')}</Btn>}
          </div>
        </>}
        {step === 0 && <div className="mono-lesson-nav"><Btn kind="primary" data-testid="knot-school-next" onClick={() => move(1)}>{fa ? 'آماده‌ام' : 'I am ready'}</Btn></div>}
      </section>
      <Btn block kind="ghost" onClick={() => go('learn/first-knot')}>{fa ? 'تمرین اولین گره با راهنمای کامل' : 'Full first-knot walkthrough'}</Btn>
    </div>
  );
}
