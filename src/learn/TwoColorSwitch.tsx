import React, { useEffect, useState } from 'react';
import { Header, Btn, Seg } from '../ui/components';
import { useStore, go, newProject } from '../ui/store';
import { fromAscii } from '../core/gridops';
import { getKV, setKV } from '../core/storage';
import { SwitchLab } from './SwitchLab';

/** Hands-on two-colour Alpha sampler with a real edge switch and interior
 * switches. Standard Alpha and Flat Alpha produce different coach steps from
 * the same pattern, so the learner can compare them on real threads. */
export function TwoColorSwitch() {
  const { lang, n, saveProject } = useStore();
  const fa = lang === 'fa';
  const [step, setStep] = useState(0);
  useEffect(() => {
    let alive = true;
    getKV<number>('two-color-switch-v1').then((v) => { if (alive) setStep(Math.max(0, Math.min(6, v ?? 0))); });
    return () => { alive = false; };
  }, []);
  const move = (v: number) => { setStep(v); window.scrollTo(0, 0); void setKV('two-color-switch-v1', v); };
  const [technique, setTechnique] = useState<'standard' | 'flat'>('standard');
  const [creating, setCreating] = useState(false);
  const total = 6;
  const steps = [
    {
      title: fa ? 'شش نخ پایه و دو نخ گره‌زن' : 'Six base strings, two working threads',
      body: fa ? 'شش نخ پایه حدود ۳۵ سانتی‌متری و دو نخ گره‌زن ۹۰ سانتی‌متری با رنگ‌های A و B بردار. سرها را بچسبان و پایه‌ها را با فاصله یکنواخت پهن کن. نخ پایه ۱ چپ‌ترین است.' : 'Cut six base strings about 35 cm and two working threads about 90 cm in colours A and B. Tape the tops and spread the base strings evenly. Base 1 is leftmost.',
    },
    {
      title: fa ? 'ردیف ۱: معرفی نخ A' : 'Row 1: introduce A',
      body: fa ? 'نخ A را با ۶ سانتی‌متر دنباله پشت کار، بین پایه ۱ و ۲ بگیر. با گره رو به جلو (F) از پایه ۱ تا ۶ برو. این اولین استفاده از A است؛ دنباله را نگه دار و قیچی نکن.' : 'Hold A with a 6 cm tail behind the work between bases 1 and 2. Work forward knots (F) from base 1 to 6. This is A’s first use; keep the tail, do not cut it.',
    },
    {
      title: fa ? 'ردیف ۲ و ۳: تعویض در لبه' : 'Rows 2–3: switch at the edge',
      body: fa ? 'ردیف ۲ را با A برگرد. در شروع ردیف ۳، در لبه چپ، A را پشت کار و به سمت چپ ببر تا از مسیر گره خارج شود؛ سپس B را بردار. این تعویض لبه است: در آلفای تخت هم در لبه‌ها «تاک» نمی‌زنیم. با B تمام ردیف را بباف.' : 'Work row 2 back with A. At the start of row 3, at the left edge, move A behind the work and to the left so it is out of the knot path, then pick up B. This is an edge switch: even in Flat Alpha we do not tuck at the edges. Weave the whole row with B.',
    },
    {
      title: fa ? 'ردیف ۴ و ۵: تعویض داخل رج' : 'Rows 4–5: switch inside the row',
      body: fa ? 'ردیف ۴ را با B برگرد. در ردیف ۵، بعد از دو گره B، رنگ به A برمی‌گردد. A قبلاً معرفی شده و از دسته نخ‌ها بیرون کشیده می‌شود؛ لازم نیست دنباله جدید بگذاری. B را کنار پایه بگذار تا در گره پنهان شود. در آلفای تخت، B بین دو نیم‌گره A گیر می‌کند.' : 'Work row 4 back with B. In row 5, after two B knots, the colour returns to A. A was introduced earlier; pull it from the bundle rather than adding a new tail. Lay B alongside the base so it hides in the knot. In Flat Alpha, B is trapped between A’s two half-hitches.',
    },
    {
      title: fa ? 'ردیف ۶: برگشت به A' : 'Row 6: return to A',
      body: fa ? 'ردیف ۵ را کامل کن و ردیف ۶ را با A برگرد. اگر B دیگر در طرح نیست، دنباله‌اش را پشت کار نگه دار. تا وقتی مربی نگفته قیچی نکن؛ ممکن است در ردیف بعد لازم شود.' : 'Finish row 5 and work row 6 back with A. If B is no longer in the pattern, keep its tail at the back. Do not cut until the coach says so; it may be needed again.',
    },
    {
      title: fa ? 'مقایسه دو روش' : 'Compare the two techniques',
      body: fa ? 'همین طرح را یک بار با آلفای معمولی (حمل داخل گره، تعویض ساده) و یک بار با آلفای تخت (حمل شناور، گیر انداختن نخ قبلی بین دو نیم‌گره در تعویض داخلی) بباف. تفاوت را در پشت کار و ضخامت گره ببین. این یک تمرین آموزشی است، نه تأیید فیزیکی نهایی.' : 'Weave the same pattern once with Standard Alpha (carry inside, ordinary switch) and once with Flat Alpha (float carry, old thread trapped between the new thread’s half-hitches on interior switches). Compare the back and the knot thickness. This is a teaching sample, not a physical validation.',
    },
  ];

  const practice = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const motif = fromAscii(
        ['111111', '111111', '222222', '222222', '112211', '112211', '111111', '111111'],
        { '1': 1, '2': 2 },
        ['#f3ead8', '#e8673c', '#2f7fc1'],
        0,
      );
      const p = newProject(
        fa ? `تمرین تعویض رنگ ${technique === 'flat' ? 'آلفای تخت' : 'آلفای معمولی'}` : `${technique === 'flat' ? 'Flat' : 'Standard'} Alpha colour-switch practice`,
        motif,
        {},
        {
          orientation: 'vertical', lengthMode: 'manual', wovenLengthCm: 2.2, layout: 'single',
          straightEdges: true,
          carry: technique === 'flat' ? 'float' : 'inside',
          colorSwitch: technique === 'flat' ? 'flat' : 'regular',
          introduceWhenNeeded: true, baseColor: 0,
        },
      );
      const saved = await saveProject(p);
      go('project/' + saved.id);
    } finally { setCreating(false); }
  };

  return <div className="page lesson two-color-switch">
    <Header title={fa ? 'تمرین تعویض رنگ دو رنگ' : 'Two-colour switch practice'} back="learn" sub={fa ? 'شش نخ پایه، تعویض لبه و داخل رج' : 'Six base strings, edge and interior switches'} />
    <div className="bar" role="progressbar" aria-valuenow={step} aria-valuemin={0} aria-valuemax={total}><i style={{ width: (step / total) * 100 + '%' }} /></div>
    <section className="card mono-lesson-action">
      {step >= total ? <>
        <h2>{fa ? 'با مربی بباف' : 'Weave it with the coach'}</h2>
        <p className="lead">{fa ? 'روش را انتخاب کن؛ پروژه تمرینی با همان تنظیمات ساخته می‌شود و مربی هر تعویض را از روی وضعیت واقعی نخ‌ها توضیح می‌دهد.' : 'Choose a technique; the practice project uses those settings and the coach explains each switch from the actual thread state.'}</p>
        <Seg value={technique} onChange={(v) => setTechnique(v as 'standard' | 'flat')} options={[{ v: 'standard', l: fa ? 'آلفای معمولی' : 'Standard Alpha' }, { v: 'flat', l: fa ? 'آلفای تخت' : 'Flat Alpha' }]} label={fa ? 'روش' : 'Technique'} />
        <div className="studio-tip">{technique === 'flat' ? (fa ? 'آلفای تخت: در تعویض داخلی، نخ قبلی بین دو نیم‌گره گیر می‌کند؛ در لبه‌ها تعویض ساده است.' : 'Flat Alpha: on an interior switch the old thread is trapped between the two half-hitches; edge switches stay ordinary.') : (fa ? 'آلفای معمولی: نخ قبلی کنار پایه گذاشته می‌شود یا پشت کار می‌رود؛ نخ جدید هر دو نیم‌گره را می‌زند.' : 'Standard Alpha: the old thread is laid beside the base or dropped behind; the new thread ties both half-hitches.')}</div>
        <Btn block kind="primary" data-testid="two-color-sampler" disabled={creating} onClick={practice}>{fa ? 'ساخت پروژه تمرینی دو رنگ' : 'Create the two-colour practice project'}</Btn>
        <Btn data-testid="two-color-review" onClick={() => move(0)}>{fa ? 'مرور مراحل' : 'Review the setup'}</Btn>
      </> : <>
        <small className="muted">{fa ? 'مرحله' : 'Step'} {n(step + 1)} / {n(total)}</small>
        <h2>{steps[step].title}</h2>
        {(step === 2 || step === 3) && <SwitchLab key={'step-' + step} initialTechnique={technique} onTechniqueChange={setTechnique} initialMode={step === 2 ? 'edge' : 'interior'} showTechnique={false} showPhasePlayer={step === 3} className="two-color-lab" />}
        <p className="lead" data-testid="two-color-step">{steps[step].body}</p>
        {step === 2 && <div className="studio-tip">{fa ? 'در تعویض لبه، نخ قبلی را پشت کار و به کنار ببر تا از مسیر گره خارج شود؛ «تاک» مخصوص تعویض داخلی آلفای تخت است.' : 'At an edge switch, move the old thread behind the work and to the side, out of the knot path; the tuck belongs only to interior Flat Alpha switches.'}</div>}
        {step === 3 && <div className="studio-tip">{fa ? 'اگر رنگ قدیمی روی نمای رو دیده شد، آن گره با نخ قدیمی زده شده؛ همان گره را باز کن.' : 'If the old colour shows on the front, that knot was tied with the old thread; undo that knot.'}</div>}
        <div className="mono-lesson-nav">
          <Btn disabled={step === 0} onClick={() => move(step - 1)}>{fa ? 'قبلی' : 'Back'}</Btn>
          <Btn kind="primary" data-testid="two-color-next" onClick={() => move(Math.min(total, step + 1))}>{step >= total - 1 ? (fa ? 'پایان مراحل' : 'Finish setup') : (fa ? 'انجام دادم' : 'I did it')}</Btn>
        </div>
      </>}
    </section>
    <Btn block kind="ghost" onClick={() => go('learn/first-alpha-row')}>{fa ? 'مرور اولین ردیف آلفا' : 'Review the first Alpha row'}</Btn>
  </div>;
}
