import React, { useEffect, useState } from 'react';
import { Header, Btn } from '../ui/components';
import { KnotAnim } from '../ui/KnotAnim';
import { useStore, go, newProject } from '../ui/store';
import { fromAscii } from '../core/gridops';
import { getKV, setKV } from '../core/storage';

export function FirstAlphaRow() {
  const { lang, t, n, saveProject } = useStore();
  const fa = lang === 'fa';
  const [step, setStep] = useState(0);
  useEffect(() => {
    let alive = true;
    getKV<number>('first-alpha-row-v1').then((v) => { if (alive) setStep(Math.max(0, Math.min(5, v ?? 0))); });
    return () => { alive = false; };
  }, []);
  const move = (v: number) => {
    setPlaying(false);
    setReplay((r) => r + 1);
    setStep(v);
    void setKV('first-alpha-row-v1', v);
  };
  const [playing, setPlaying] = useState(false);
  const [replay, setReplay] = useState(0);
  const [creating, setCreating] = useState(false);
  const total = 5;
  const steps = [
    {
      title: fa ? 'پنج نخ پایه' : 'Five base strings',
      body: fa ? 'پنج نخ پایه حدود ۳۵ سانتی‌متری ببر. دو نخ گره‌زن حدود ۹۰ سانتی‌متری با رنگ متفاوت بردار. نخ‌های پایه در تمام ردیف‌ها ثابت می‌مانند.' : 'Cut five base strings about 35 cm long. Cut two working threads about 90 cm long in contrasting colours. The base strings stay fixed for every row.',
    },
    {
      title: fa ? 'ترتیب و ثابت کردن' : 'Order and tape down',
      body: fa ? 'سر همه نخ‌ها را یک‌جا با چسب به میز بچسبان. نخ پایه ۱ باید چپ‌ترین باشد. نخ‌های پایه را با فاصله یکنواخت پهن کن. رنگ نخ پایه را نزدیک رنگ زمینه انتخاب کن.' : 'Tape all the tops together to a table. Base string 1 must be on your left. Spread the base strings evenly. Choose a base colour close to the background.',
    },
    {
      title: fa ? 'ردیف ۱: از چپ به راست' : 'Row 1: left to right',
      body: fa ? 'نخ پایه ۱ را کشیده نگه دار. با نخ گره‌زن اول، یک گره کامل رو به جلو (دو نیم‌گره) روی نخ پایه ۱ بزن. بعد پایه ۲ و تا پایه ۵ ادامه بده. هر گره رنگ نخ گره‌زن را نشان می‌دهد.' : 'Hold base 1 taut. With the first working thread, tie one full forward knot (two half-hitches) on base 1. Continue on base 2, then 3, 4 and 5. Every knot shows the working-thread colour.',
    },
    {
      title: fa ? 'برگشت لبه صاف' : 'The straight-edge turn',
      body: fa ? 'در لبه راست، گره لبه را دو بار روی همان نخ پایه ۵ بزن (FB). حالا نخ گره‌زن برای ردیف برگشت سمت راست است. این برگشت لبه است، نه تعویض رنگ.' : 'At the right edge, tie the edge knot twice on the same base string 5 (FB). The working thread is now on the right for the return row. This is an edge turn, not a colour switch.',
    },
    {
      title: fa ? 'ردیف ۲: از راست به چپ' : 'Row 2: right to left',
      body: fa ? 'با گره رو به عقب (B) از پایه ۵ به سمت پایه ۱ برگرد. در لبه چپ دوباره گره لبه را دو بار بزن (BF). ردیف باید صاف و بدون قوس باشد.' : 'Work back from base 5 to base 1 with backward knots (B). At the left edge, tie the edge knot twice again (BF). The rows should stay straight, not curve.',
    },
  ];

  const practice = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const motif = fromAscii(['00000', '01110', '00100', '01110', '00000'], { '1': 1 }, ['#f3ead8', '#e8673c'], 0);
      const p = newProject(fa ? 'اولین ردیف آلفا' : 'First Alpha rows', motif, {}, { orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2, layout: 'single', straightEdges: true, carry: 'inside', colorSwitch: 'regular', baseColor: 0 });
      const saved = await saveProject(p);
      go('project/' + saved.id);
    } finally { setCreating(false); }
  };

  return (
    <div className="page lesson first-alpha-row">
      <Header title={fa ? 'اولین ردیف آلفا' : 'Your first Alpha rows'} back="learn" sub={fa ? 'پنج نخ پایه، دو رنگ' : 'Five base strings, two colours'} />
      <div className="bar" role="progressbar" aria-valuenow={step} aria-valuemin={0} aria-valuemax={total}><i style={{ width: (step / total) * 100 + '%' }} /></div>
      <section className="card mono-lesson-action">
        {step >= total ? <>
          <h2>{fa ? 'حالا با مربی بباف' : 'Now weave it with the coach'}</h2>
          <p className="lead">{fa ? 'نمونه پنج نخ پایه بساز. مربی هر نیم‌گره، جهت حرکت و جای نخ را نشان می‌دهد و پیشرفت را ذخیره می‌کند.' : 'Create the five-base-string sampler. The coach shows each half-hitch, the direction and where the thread ends, and saves your progress.'}</p>
          <Btn block kind="primary" data-testid="alpha-first-sampler" disabled={creating} onClick={practice}>{fa ? 'ساخت پروژه تمرینی ۵ نخ پایه' : 'Create a 5-base-string practice project'}</Btn>
          <Btn onClick={() => move(0)}>{fa ? 'مرور مراحل' : 'Review the setup'}</Btn>
        </> : <>
        <small className="muted">{fa ? 'مرحله' : 'Step'} {n(step + 1)} / {n(total)}</small>
        <h2>{steps[step].title}</h2>
        <p className="lead" data-testid="alpha-first-action">{steps[step].body}</p>
        {step >= 2 && <KnotAnim hitches={step === 4 ? ['b', 'b'] : ['f', 'f']} active={0} color="#e8673c" baseColor="#2f7fc1" playing={playing} manualProgress={playing ? undefined : .71} speed={.6} view="front" replayKey={replay} labels={{ over: t('over'), under: t('under'), through: t('throughLoop'), pull: t('pull'), base: t('baseString'), carried: t('carriedShort') }} onDone={() => setPlaying(false)} />}
        {step >= 2 && <Btn small onClick={() => { setReplay((r) => r + 1); setPlaying(true); }}>{fa ? 'نمایش حرکت نیم‌گره' : 'Watch the half-hitch path'}</Btn>}
        {step === 2 && <div className="studio-tip">{fa ? 'دو نیم‌گره = یک گره کامل. بعد از نیم‌گره اول، هنوز گره کامل نشده است.' : 'Two half-hitches = one full knot. After the first half-hitch, the knot is not complete yet.'}</div>}
        <div className="mono-lesson-nav">
          <Btn disabled={step === 0} onClick={() => move(step - 1)}>{t('back')}</Btn>
          <Btn kind="primary" data-testid="alpha-first-row-next" onClick={() => move(Math.min(total, step + 1))}>{step >= total - 1 ? (fa ? 'پایان مراحل' : 'Finish setup') : (fa ? 'انجام دادم' : 'I did it')}</Btn>
        </div>
        </>}
      </section>
      <Btn block kind="ghost" onClick={() => go('learn/knot-school')}>{fa ? 'تمرین گره‌ها در مدرسه گره' : 'Practise knots in Knot school'}</Btn>
    </div>
  );
}
