// Learning centre content (English + Persian). Physical directions are always the weaver's own.
type L = { en: string; fa: string };
export interface Lesson {
  id: string;
  group: 'basics' | 'knots' | 'styles' | 'alpha' | 'advanced' | 'finish';
  title: L;
  intro: L;
  steps: { text: L; diagram?: string }[];
  practice?: string[]; // library ids
}

export const GROUPS: Record<Lesson['group'], L> = {
  basics: { en: 'Getting started', fa: 'شروع کار' },
  knots: { en: 'The four knots', fa: 'چهار گره اصلی' },
  styles: { en: 'Normal bracelets — moving strands', fa: 'بافت معمولی (Normal) — نخ‌های متحرک' },
  alpha: { en: 'Alpha bracelets — fixed base strings', fa: 'بافت تصویری (Alpha) — نخ‌های پایه ثابت' },
  advanced: { en: 'Advanced Alpha — switches & edges', fa: 'آلفای پیشرفته — تعویض رنگ و لبه' },
  finish: { en: 'Finishing & fixing', fa: 'تمام کردن و رفع اشکال' },
};

export const LESSONS: Lesson[] = [
  {
    id: 'technique', group: 'basics',
    title: { en: 'Choose your technique', fa: 'تکنیک خود را انتخاب کنید' },
    intro: { en: 'These are different physical methods, not different names for the same bracelet. Pick one before you start.', fa: 'این‌ها روش‌های فیزیکی متفاوتی هستند، نه اسم‌های مختلف یک دستبند. قبل از شروع یکی را انتخاب کنید.' },
    steps: [
      { text: { en: 'Normal (Candy Stripe, Chevron): all strands move. The working strand ties onto the next strand, then becomes that position. There are no fixed base strings.', fa: 'معمولی (Candy Stripe، Chevron): همه نخ‌ها جابه‌جا می‌شوند. نخ گره‌زن روی نخ بعدی گره می‌زند و جای آن را می‌گیرد. نخ پایه ثابت وجود ندارد.' } },
      { text: { en: 'Alpha: base strings hang straight and never move. Separate working threads travel across the row and tie one knot on each base string. Each knot is one picture pixel.', fa: 'آلفا: نخ‌های پایه صاف آویزان‌اند و هرگز جابه‌جا نمی‌شوند. نخ‌های گره‌زن جداگانه در عرض ردیف حرکت می‌کنند و روی هر نخ پایه یک گره می‌زنند. هر گره یک پیکسل تصویر است.' } },
      { text: { en: 'Flat Alpha is only a colour-switch trick inside an Alpha row: the old working thread is trapped between the two halves of a new knot. It is not a separate bracelet style and it is not the same as straight edges.', fa: 'آلفای تخت فقط یک ترفند تعویض رنگ داخل ردیف آلفاست: نخ گره‌زن قبلی بین دو نیم‌گره جدید گرفتار می‌شود. سبک جداگانه‌ای نیست و با لبه صاف یکی نیست.' } },
      { text: { en: 'Straight edges are edge knots: BF on the left edge and FB on the right edge turn the working thread back for the next row. They can be used with ordinary or Flat Alpha switches.', fa: 'لبه صاف مربوط به گره‌های لبه است: BF روی لبه چپ و FB روی لبه راست، نخ گره‌زن را برای ردیف بعد برمی‌گردانند. می‌توان آن را با تعویض رنگ معمولی یا آلفای تخت استفاده کرد.' } },
      { text: { en: 'Knotly keeps these settings separate in the project. If you are not sure, start with ordinary Alpha, inside carry, and straight edges.', fa: 'Knotly این تنظیمات را در پروژه جدا نگه می‌دارد. اگر مطمئن نیستید، با آلفای معمولی، حمل داخل گره و لبه صاف شروع کنید.' } },
    ],
  },
  {
    id: 'materials', group: 'basics',
    title: { en: 'Threads & materials', fa: 'نخ‌ها و وسایل' },
    intro: { en: 'Friendship bracelets are usually knotted with 6-strand cotton embroidery floss. All strings in one bracelet should be the same type so the knots are the same size.', fa: 'دستبند دوستی معمولاً با نخ گلدوزی پنبه‌ای ۶ لا بافته می‌شود. همه نخ‌های یک دستبند باید از یک نوع باشند تا گره‌ها هم‌اندازه شوند.' },
    steps: [
      { diagram: 'threads', text: { en: 'Embroidery floss (6 strands twisted loosely) gives the classic look. Use all 6 strands together — don\'t separate them.', fa: 'نخ گلدوزی (۶ رشته که شل به هم پیچیده‌اند) ظاهر کلاسیک را می‌دهد. هر ۶ رشته را با هم استفاده کنید و از هم جدا نکنید.' } },
      { text: { en: 'Perle cotton or thicker craft cotton makes bigger, chunkier knots. Choose "thick" in the bracelet settings so lengths and sizes are estimated correctly.', fa: 'نخ پرله یا نخ‌های کاموایی ضخیم‌تر گره‌های بزرگ‌تری می‌سازند. در تنظیمات دستبند «ضخیم» را انتخاب کنید تا طول و اندازه درست تخمین زده شود.' } },
      { text: { en: 'You also need: scissors, a tape measure, and something to hold the work — masking tape on a table, a clipboard, or a safety pin into a cushion.', fa: 'همچنین لازم دارید: قیچی، متر، و چیزی برای ثابت نگه داشتن کار — چسب کاغذی روی میز، تخته‌شاسی یا سنجاق قفلی روی بالش.' } },
      { text: { en: 'A blunt tapestry needle or pin is handy to undo knots (see "Common mistakes").', fa: 'یک سوزن ته‌گرد یا سنجاق برای باز کردن گره‌ها بسیار کمک می‌کند (بخش «اشتباهات رایج» را ببینید).' } },
    ],
  },
  {
    id: 'prep', group: 'basics',
    title: { en: 'Preparing the threads', fa: 'آماده کردن نخ‌ها' },
    intro: { en: 'Knotly calculates every length for you in the project\'s Materials list. Cut a little extra if unsure — running out mid-row is the most annoying mistake.', fa: 'Knotly همه طول‌ها را در فهرست «مواد لازم» پروژه حساب می‌کند. اگر مطمئن نیستید کمی بیشتر ببرید — تمام شدن نخ وسط ردیف آزاردهنده‌ترین اشتباه است.' },
    steps: [
      { diagram: 'prep', text: { en: 'Cut the base strings and the leading (working) strings to the lengths in the Materials list. Leading strings are much longer because they make every knot.', fa: 'نخ‌های پایه و نخ‌های گره‌زن را به طولی که در فهرست مواد آمده ببرید. نخ‌های گره‌زن خیلی بلندترند چون همه گره‌ها را آن‌ها می‌زنند.' } },
      { text: { en: 'Line up the ends and tie one overhand knot about 8–15 cm from the top (the closure allowance). For a loop closure, braid that part first, fold it and tie.', fa: 'سر نخ‌ها را مرتب کنید و حدود ۸ تا ۱۵ سانتی‌متر پایین‌تر از سر نخ‌ها یک گره ساده بزنید (اضافه برای بستن). برای بستن حلقه‌ای، اول این قسمت را ببافید، تا کنید و گره بزنید.' } },
      { text: { en: 'Tape or pin the knot so the strings hang towards you. Spread the base strings side by side in order: base string 1 is the leftmost.', fa: 'گره را با چسب یا سنجاق ثابت کنید تا نخ‌ها به سمت شما آویزان باشند. نخ‌های پایه را به ترتیب کنار هم پهن کنید: نخ پایه ۱ چپ‌ترین نخ است.' } },
      { text: { en: 'Wind long leading strings into small bobbins or butterflies so they don\'t tangle.', fa: 'نخ‌های گره‌زن بلند را دور یک قرقره کوچک یا به شکل پروانه جمع کنید تا گره نخورند.' } },
    ],
  },
  {
    id: 'forward', group: 'knots',
    title: { en: 'Forward knot (F)', fa: 'گره رو به جلو (F)' },
    intro: { en: 'The knotting string starts on the LEFT of the string it ties around, and ends on the RIGHT. It is made of two forward half-hitches.', fa: 'نخ گره‌زن از سمت چپِ نخی که دورش گره می‌زند شروع می‌کند و در سمت راست تمام می‌شود. این گره از دو نیم‌گره رو به جلو ساخته شده است.' },
    steps: [
      { diagram: 'F', text: { en: 'Hold the base string straight and taut. Cross the knotting string OVER it to the right so it looks like the number "4".', fa: 'نخ پایه را صاف و کشیده نگه دارید. نخ گره‌زن را از روی آن به سمت راست رد کنید تا شبیه عدد «۴» انگلیسی شود.' } },
      { text: { en: 'Take the end UNDER the base string and up through the loop of the "4".', fa: 'سر نخ را از زیر نخ پایه رد کنید و از داخل حلقه «۴» بالا بیاورید.' } },
      { text: { en: 'Pull up and to the right, keeping the base string tight, until the half-hitch slides to the top. Repeat once more — two half-hitches make one knot.', fa: 'نخ پایه را کشیده نگه دارید و نخ گره‌زن را به سمت بالا و راست بکشید تا نیم‌گره به بالا برسد. یک بار دیگر تکرار کنید — دو نیم‌گره یک گره کامل است.' } },
      { text: { en: 'The knot shows the colour of the knotting string. That is how every alpha pixel gets its colour.', fa: 'رنگ گره همان رنگ نخ گره‌زن است. هر پیکسل آلفا دقیقاً این‌طوری رنگش را می‌گیرد.' } },
    ],
  },
  {
    id: 'backward', group: 'knots',
    title: { en: 'Backward knot (B)', fa: 'گره رو به عقب (B)' },
    intro: { en: 'The mirror image of the forward knot: the knotting string starts on the RIGHT and ends on the LEFT.', fa: 'تصویر آینه‌ای گره رو به جلو: نخ گره‌زن از سمت راست شروع می‌کند و در سمت چپ تمام می‌شود.' },
    steps: [
      { diagram: 'B', text: { en: 'Cross the knotting string OVER the base string to the left, making a mirrored "4".', fa: 'نخ گره‌زن را از روی نخ پایه به سمت چپ رد کنید تا یک «۴» برعکس بسازد.' } },
      { text: { en: 'Bring the end UNDER the base string and up through the loop. Pull up and to the LEFT. Repeat once.', fa: 'سر نخ را از زیر نخ پایه رد کنید و از داخل حلقه بالا بیاورید. به سمت بالا و چپ بکشید. یک بار دیگر تکرار کنید.' } },
    ],
  },
  {
    id: 'fb', group: 'knots',
    title: { en: 'Forward-backward knot (FB)', fa: 'گره جلو-عقب (FB)' },
    intro: { en: 'One forward half-hitch followed by one backward half-hitch. The knotting string starts on the LEFT and comes back to the LEFT.', fa: 'یک نیم‌گره رو به جلو و بعد یک نیم‌گره رو به عقب. نخ گره‌زن از سمت چپ شروع می‌کند و دوباره به سمت چپ برمی‌گردد.' },
    steps: [
      { diagram: 'FB', text: { en: 'Tie one forward half-hitch (over to the right, under, through the loop, pull up-right).', fa: 'یک نیم‌گره رو به جلو بزنید (از رو به راست، از زیر، از داخل حلقه، به بالا و راست بکشید).' } },
      { text: { en: 'Then tie one backward half-hitch with the same string (over to the left, under, through, pull up-left).', fa: 'بعد با همان نخ یک نیم‌گره رو به عقب بزنید (از رو به چپ، از زیر، از داخل حلقه، به بالا و چپ بکشید).' } },
      { text: { en: 'In Flat Alpha, FB is used on the rightmost base string so the right edge stays straight.', fa: 'در آلفای تخت، FB روی راست‌ترین نخ پایه زده می‌شود تا لبه راست صاف بماند.' } },
    ],
  },
  {
    id: 'bf', group: 'knots',
    title: { en: 'Backward-forward knot (BF)', fa: 'گره عقب-جلو (BF)' },
    intro: { en: 'One backward half-hitch followed by one forward half-hitch. The knotting string starts on the RIGHT and comes back to the RIGHT.', fa: 'یک نیم‌گره رو به عقب و بعد یک نیم‌گره رو به جلو. نخ گره‌زن از سمت راست شروع می‌کند و دوباره به سمت راست برمی‌گردد.' },
    steps: [
      { diagram: 'BF', text: { en: 'Backward half-hitch first, then a forward half-hitch.', fa: 'اول نیم‌گره رو به عقب، بعد نیم‌گره رو به جلو.' } },
      { text: { en: 'In Flat Alpha, BF is used on the leftmost base string (base string 1).', fa: 'در آلفای تخت، BF روی چپ‌ترین نخ پایه (نخ پایه ۱) زده می‌شود.' } },
    ],
  },
  {
    id: 'symbols', group: 'knots',
    title: { en: 'Reading knot symbols', fa: 'خواندن نماد گره‌ها' },
    intro: { en: 'A letter on an Alpha grid is a full knot, not a half-knot. Two half-hitches make one full knot.', fa: 'هر حرف در جدول آلفا یک گره کامل است، نه نیم‌گره. دو نیم‌گره یک گره کامل می‌سازند.' },
    steps: [
      { text: { en: 'F = forward knot: two forward half-hitches. The working thread starts left of the base and ends right. The knot shows the working colour.', fa: 'F = گره رو به جلو: دو نیم‌گره رو به جلو. نخ گره‌زن از چپ نخ پایه شروع و در راست تمام می‌شود. گره رنگ نخ گره‌زن را نشان می‌دهد.' } },
      { text: { en: 'B = backward knot: two backward half-hitches. Mirror image: starts right of the base and ends left.', fa: 'B = گره رو به عقب: دو نیم‌گره رو به عقب. تصویر آینه‌ای: از راست نخ پایه شروع و در چپ تمام می‌شود.' } },
      { text: { en: 'FB = forward then backward half-hitch. The working thread returns to the left. BF = backward then forward; it returns to the right. These return knots are used at straight edges.', fa: 'FB = نیم‌گره جلو و بعد عقب. نخ گره‌زن به چپ برمی‌گردد. BF = نیم‌گره عقب و بعد جلو؛ به راست برمی‌گردد. این گره‌های برگشتی در لبه صاف استفاده می‌شوند.' } },
      { text: { en: 'On the grid, the colour of the square is the colour thread that ties that knot. Base strings are hidden under the knots, so the base colour is not the pixel colour.', fa: 'در جدول، رنگ هر خانه رنگ نخی است که آن گره را می‌زند. نخ‌های پایه زیر گره‌ها پنهان‌اند، پس رنگ نخ پایه رنگ پیکسل نیست.' } },
    ],
  },
  {
    id: 'knot-school', group: 'knots',
    title: { en: 'Hands-on knot school', fa: 'مدرسه عملی گره‌ها' },
    intro: { en: 'Practise F, B, FB and BF one physical motion at a time with two real threads, then check the result yourself.', fa: 'F، B، FB و BF را با دو نخ واقعی و یکی‌یکی حرکت‌ها تمرین کنید، بعد نتیجه را خودتان بررسی کنید.' },
    steps: [
      { text: { en: 'Two contrasting threads, about 30 cm each. Tape the top. One thread is the base; the other is the working thread.', fa: 'دو نخ با رنگ متفاوت، هر کدام حدود ۳۰ سانتی‌متر. بالای آن‌ها را بچسبانید. یک نخ پایه است و دیگری نخ گره‌زن.' } },
      { text: { en: 'Open the hands-on lesson. It shows one half-hitch at a time and never advances your physical progress automatically.', fa: 'درس عملی را باز کنید. هر بار یک نیم‌گره نشان می‌دهد و هرگز پیشرفت فیزیکی شما را خودکار جلو نمی‌برد.' } },
    ],
  },
  {
    id: 'candy', group: 'styles',
    title: { en: 'Candy Stripe — diagonal stripes', fa: 'Candy Stripe — راه‌راه مورب' },
    intro: { en: 'The classic first bracelet: diagonal stripes made only with forward knots. Great for practising even tension.', fa: 'دستبند کلاسیک اول: راه‌های مورب که فقط با گره رو به جلو ساخته می‌شوند. برای تمرین کشش یکنواخت عالی است.' },
    steps: [
      { diagram: 'candy', text: { en: 'Arrange 4–8 strings in colour order (e.g. A A B B C C D D, or one of each).', fa: '۴ تا ۸ نخ را به ترتیب رنگ بچینید (مثلاً A A B B C C D D یا از هر رنگ یکی).' } },
      { text: { en: 'Take the leftmost string and tie a forward knot on each string to its right, one after another, until it reaches the right edge.', fa: 'چپ‌ترین نخ را بردارید و روی تک‌تک نخ‌های سمت راستش یکی‌یکی گره رو به جلو بزنید تا به لبه راست برسد.' } },
      { text: { en: 'Repeat with the new leftmost string. The stripes appear diagonally.', fa: 'با نخ جدیدِ چپ‌ترین تکرار کنید. راه‌ها به صورت مورب ظاهر می‌شوند.' } },
    ],
  },
  {
    id: 'chevron', group: 'styles',
    title: { en: 'Chevron — V-shaped stripes', fa: 'Chevron — هفتی' },
    intro: { en: 'A V-shaped pattern made from two mirrored halves that meet in the middle. The centre join and double knots follow the standard Normal chevron method described by Friendship-Bracelets.net.', fa: 'نقش هفتی که از دو نیمه آینه‌ای ساخته می‌شود که وسط به هم می‌رسند.' },
    steps: [
      { diagram: 'chevron', text: { en: 'Arrange the strings symmetrically, e.g. A B C D D C B A.', fa: 'نخ‌ها را قرینه بچینید، مثلاً A B C D D C B A.' } },
      { text: { en: 'Left half: the leftmost string ties forward knots towards the middle. Right half: the rightmost string ties backward knots towards the middle.', fa: 'نیمه چپ: چپ‌ترین نخ تا وسط گره رو به جلو می‌زند. نیمه راست: راست‌ترین نخ تا وسط گره رو به عقب می‌زند.' } },
      { text: { en: 'Join the two strings in the middle with a forward knot (or a backward knot — keep it consistent). Repeat.', fa: 'دو نخ وسط را با یک گره رو به جلو به هم وصل کنید (یا رو به عقب — فقط همیشه یکسان باشد). تکرار کنید.' } },
    ],
  },
  {
    id: 'alpha', group: 'alpha',
    title: { en: 'Alpha bracelets', fa: 'دستبندهای آلفا' },
    intro: { en: 'Alpha bracelets work like pixel art. Base strings hang straight and never move. Leading strings travel across in rows and tie a knot on every base string. Each knot is one pixel.', fa: 'دستبندهای آلفا مثل پیکسل‌آرت هستند. نخ‌های پایه صاف آویزان‌اند و هیچ‌وقت جابه‌جا نمی‌شوند. نخ‌های گره‌زن ردیف‌به‌ردیف از عرض کار رد می‌شوند و روی هر نخ پایه یک گره می‌زنند. هر گره یک پیکسل است.' },
    steps: [
      { diagram: 'alpha', text: { en: 'Odd rows go LEFT → RIGHT with forward knots. Even rows come back RIGHT → LEFT with backward knots.', fa: 'ردیف‌های فرد از چپ به راست با گره رو به جلو. ردیف‌های زوج از راست به چپ با گره رو به عقب برمی‌گردند.' } },
      { text: { en: 'The knot shows the colour of the string that ties it. To make a pixel a different colour, tie that knot with a leading string of that colour.', fa: 'گره رنگ نخی را نشان می‌دهد که آن را می‌زند. برای تغییر رنگ یک پیکسل، آن گره را با نخ گره‌زنِ همان رنگ بزنید.' } },
      { text: { en: 'The base strings are hidden inside the knots, so choose their colour to match the background — that hides any gaps.', fa: 'نخ‌های پایه داخل گره‌ها پنهان می‌شوند؛ پس رنگشان را هم‌رنگ زمینه انتخاب کنید تا فاصله‌ها دیده نشوند.' } },
      { text: { en: 'Knotly reads the grid for you: on the pattern, row 1 is at the top and base string 1 is on the left, exactly as you see the work.', fa: 'Knotly الگو را برای شما می‌خواند: در جدول، ردیف ۱ بالا و نخ پایه ۱ سمت چپ است؛ دقیقاً همان‌طور که کار را می‌بینید.' } },
    ],
    practice: ['practice-stripes'],
  },
  {
    id: 'firstalpha', group: 'alpha',
    title: { en: 'Your first Alpha row', fa: 'اولین ردیف آلفای شما' },
    intro: { en: 'Five base strings, two working colours, one short row. This is the smallest real Alpha practice that includes a row turn.', fa: 'پنج نخ پایه، دو رنگ گره‌زن و یک ردیف کوتاه. این کوچک‌ترین تمرین واقعی آلفاست که برگشت ردیف هم دارد.' },
    steps: [
      { text: { en: 'Cut five base strings about 35 cm long. Cut two working threads about 90 cm long in contrasting colours. Tape all tops together, with base 1 on your left.', fa: 'پنج نخ پایه حدود ۳۵ سانتی‌متری ببرید. دو نخ گره‌زن حدود ۹۰ سانتی‌متری با رنگ متفاوت ببرید. سر همه را با چسب ثابت کنید؛ نخ پایه ۱ سمت چپ شما باشد.' } },
      { text: { en: 'Hold base 1 taut. With the first working colour, tie a forward knot on base 1, then base 2, and so on to the right edge. Each knot is two forward half-hitches.', fa: 'نخ پایه ۱ را کشیده نگه دارید. با رنگ گره‌زن اول روی نخ پایه ۱، بعد ۲ و به همین ترتیب تا لبه راست گره رو به جلو بزنید. هر گره دو نیم‌گره رو به جلوست.' } },
      { text: { en: 'At the right edge, tie the edge knot twice on the same base string before turning. This is the straight-edge turn and is separate from a colour switch.', fa: 'در لبه راست، گره لبه را دو بار روی همان نخ پایه بزنید و بعد برگردید. این برگشت لبه صاف است و با تعویض رنگ تفاوت دارد.' } },
      { text: { en: 'Row 2 works back RIGHT → LEFT with backward knots. The working thread should now be on the right and travel left.', fa: 'ردیف ۲ از راست به چپ با گره رو به عقب برمی‌گردد. نخ گره‌زن حالا باید سمت راست باشد و به چپ حرکت کند.' } },
      { text: { en: 'Open the hands-on route to make a tiny 5-base-string sampler and follow the coach for each knot.', fa: 'مسیر عملی را باز کنید تا یک نمونه کوچک با ۵ نخ پایه بسازید و هر گره را با مربی دنبال کنید.' } },
    ],
  },
  {
    id: 'flatalpha', group: 'advanced',
    title: { en: 'Flat Alpha technique', fa: 'تکنیک آلفای تخت (Flat Alpha)' },
    intro: { en: 'Flat Alpha is a way to make colour changes smoother. It is separate from the straight-edge technique. The physical steps below follow BraceletBook\'s Flat Alpha colour-switch tutorial; Knotly has not physically validated them on a woven sample. Practise on a few rows before using it on a full bracelet.', fa: 'آلفای تخت روشی برای هموارتر شدن محل تعویض رنگ است و با تکنیک لبه صاف تفاوت دارد. ابتدا روی چند رج تمرین کنید.' },
    steps: [
      { text: { en: 'Prepare at least five base strings and two contrasting working threads. Practise regular alpha rows first. Choose float carry in the project settings for this experimental method.', fa: 'حداقل پنج نخ پایه و دو نخ گره‌زن با رنگ متفاوت آماده کنید. ابتدا چند رج آلفای معمولی تمرین کنید. برای این روش آزمایشی در تنظیمات پروژه حمل شناور را انتخاب کنید.' } },
      { text: { en: 'Choose a colour change on an interior base string. Set the previous working thread toward the top temporarily; keep it available.', fa: 'یک محل تعویض رنگ روی نخ پایه‌ای در وسط رج انتخاب کنید. نخ گره‌زن قبلی را موقتاً رو به بالا کنار بگذارید؛ هنوز به آن نیاز دارید.' } },
      { text: { en: 'Use only the new working thread to tie the first half-hitch on the target base string.', fa: 'با نخ گره‌زن جدید، فقط نیم‌گره اول را روی نخ پایه مورد نظر بزنید.' } },
      { text: { en: 'Bring the old working thread across the half-knot in the direction of the row. Keep the new thread separate.', fa: 'نخ گره‌زن قبلی را روی نیم‌گره و در جهت رج عبور دهید. نخ جدید را جدا نگه دارید.' } },
      { text: { en: 'Finish the knot with the new thread, trapping the old thread inside the second half. Guide the old thread behind the work without pulling the row out of shape.', fa: 'گره را با نخ جدید کامل کنید تا نخ قبلی بین دو نیم‌گره محکم شود. نخ قبلی را بدون کشیدن بیش از حد رج به پشت کار هدایت کنید.' } },
      { text: { en: 'At either edge, switch colours normally instead: move the old thread behind the work and to the side, out of the knot path, while the new thread ties both half-hitches over the base. Otherwise the tucked thread may protrude. Straight edges are a separate option. Compare a sample of each method before committing to a bracelet.', fa: 'روی نخ‌های پایه دو لبه، رنگ را به روش معمولی عوض کنید: نخ قبلی را پشت کار و به کنار ببرید تا از مسیر گره خارج شود و نخ جدید هر دو نیم‌گره را روی پایه بزند؛ وگرنه نخ قبلی ممکن است از کناره بیرون بزند. لبه صاف تنظیم جداگانه‌ای است. ابتدا یک نمونه از هر روش ببافید و مقایسه کنید.' } },
    ],
    practice: ['practice-stripes', 'practice-checker'],
  },
  {
    id: 'straightedge', group: 'advanced',
    title: { en: 'Straight-edge technique', fa: 'تکنیک لبه صاف' },
    intro: { en: 'At each turn the leading string ties two edge knots in a row on the same edge base string: the last knot of one row and the first knot of the next. This is an edge technique, not a colour switch.', fa: 'در هر برگشت، نخ گره‌زن دو گره لبه پشت سر هم روی همان نخ پایه لبه می‌زند: آخرین گره یک ردیف و اولین گره ردیف بعد.' },
    steps: [
      { diagram: 'edge', text: { en: 'Right edge: FB (end of the → row), then FB again (start of the ← row). Left edge: BF, then BF again.', fa: 'لبه راست: FB (پایان ردیف →)، بعد دوباره FB (شروع ردیف ←). لبه چپ: BF و بعد دوباره BF.' } },
      { text: { en: 'FB and BF bring the leading string back to the side it came from, which is exactly where the next row needs it.', fa: 'گره‌های FB و BF نخ گره‌زن را به همان سمتی برمی‌گردانند که از آن آمده — دقیقاً جایی که ردیف بعد لازمش دارد.' } },
      { text: { en: 'Don\'t skip the second edge knot — the rows will curve. The weaving assistant reminds you every time.', fa: 'دومین گره لبه را جا نیندازید؛ وگرنه ردیف‌ها کج می‌شوند. دستیار بافت هر بار یادآوری می‌کند.' } },
    ],
  },
  {
    id: 'newthread', group: 'alpha',
    title: { en: 'Adding a new working thread', fa: 'اضافه کردن نخ گره‌زن جدید' },
    intro: { en: 'A new colour can start at the top with the others, or be added right where it is first needed.', fa: 'رنگ جدید می‌تواند از همان بالا با بقیه شروع شود یا درست همان جایی که اولین بار لازم است اضافه شود.' },
    steps: [
      { diagram: 'newthread', text: { en: 'Place the new thread in the gap where the knot starts, leaving a 5–6 cm tail at the back, lying along the base string.', fa: 'نخ جدید را در فاصله‌ای که گره از آن شروع می‌شود بگذارید و ۵ تا ۶ سانتی‌متر دنباله پشت کار، در امتداد نخ پایه، باقی بگذارید.' } },
      { text: { en: 'Tie the knot with it. The next knots cover the tail. Trim the tail at the end.', fa: 'گره را با آن بزنید. گره‌های بعدی دنباله را می‌پوشانند. در پایان دنباله را قیچی کنید.' } },
    ],
  },
  {
    id: 'switching', group: 'alpha',
    title: { en: 'Switching colours', fa: 'تعویض رنگ' },
    intro: { en: 'When the next pixel is a different colour, the other leading string ties that knot. The instructions below describe the optional inside-carry method; float carry and Flat Alpha use different switches.', fa: 'وقتی پیکسل بعدی رنگ دیگری دارد، نخ گره‌زن دیگر آن گره را می‌زند. مراحل زیر روش حمل داخل گره را توضیح می‌دهند؛ در حمل شناور و آلفای تخت تعویض متفاوت است.' },
    steps: [
      { diagram: 'switch', text: { en: 'An ordinary colour switch moves the old colour behind the work and out of the knot path, whether inside the row or at an edge; the new colour ties both half-hitches. Do not lay the old thread inside the new knot. Flat Alpha is a separate technique that only traps the old thread between half-hitches on interior switches.', fa: 'تعویض رنگ معمولی نخ قبلی را پشت کار و از مسیر گره بیرون می‌برد، چه داخل رج و چه در لبه؛ نخ جدید هر دو نیم‌گره را می‌زند. نخ قبلی را داخل گره جدید نپیچ. آلفای تخت تکنیکی جداست که فقط در تعویض داخلی نخ قبلی را بین دو نیم‌گره گیر می‌اندازد.' } },
      { text: { en: 'Pick the new colour out of the bundle and tie the knot. Inside the row it wraps the base string and the old colour together; at an edge it wraps only the base string while the old thread stays behind.', fa: 'رنگ جدید را از دسته بیرون بکشید و گره را بزنید. داخل رج گره دور نخ پایه و رنگ قبلی با هم می‌پیچد؛ در لبه فقط دور نخ پایه می‌پیچد و نخ قبلی پشت کار می‌ماند.' } },
      { text: { en: 'Pull the old colour slightly so no loop peeks out between the knots.', fa: 'رنگ قبلی را کمی بکشید تا هیچ حلقه‌ای بین گره‌ها بیرون نزند.' } },
    ],
  },
  {
    id: 'carrying', group: 'alpha',
    title: { en: 'Carrying inactive threads', fa: 'حمل نخ‌های غیرفعال' },
    intro: { en: 'Leading strings that are not tying travel with the row. Knotly supports two methods; choose one in the project settings.', fa: 'نخ‌های گره‌زنی که گره نمی‌زنند همراه ردیف حرکت می‌کنند. Knotly دو روش را پشتیبانی می‌کند؛ در تنظیمات پروژه یکی را انتخاب کنید.' },
    steps: [
      { diagram: 'carry', text: { en: 'Inside carry: hold inactive strings against the base string so every knot encloses them. Neat back; knots are a bit thicker. Best with up to 3–4 colours.', fa: 'حمل داخل گره: نخ‌های غیرفعال را کنار نخ پایه نگه دارید تا هر گره آن‌ها را بپوشاند. پشت کار مرتب است؛ گره‌ها کمی ضخیم‌تر می‌شوند. برای حداکثر ۳ تا ۴ رنگ بهترین است.' } },
      { text: { en: 'Float behind: inactive strings hang at the back and are brought across the back when needed. Thinner, but long floats can snag. Knotly warns about long floats.', fa: 'شناور پشت کار: نخ‌های غیرفعال پشت کار آویزان می‌مانند و هر وقت لازم شد از پشت آورده می‌شوند. نازک‌تر است ولی نخ‌های شناور بلند ممکن است گیر کنند. Knotly درباره شناورهای بلند هشدار می‌دهد.' } },
    ],
  },
  {
    id: 'tension', group: 'finish',
    title: { en: 'Correct knot tension', fa: 'کشش درست گره' },
    intro: { en: 'Even tension is what makes a pattern look crisp.', fa: 'کشش یکنواخت همان چیزی است که نقش را واضح و تمیز نشان می‌دهد.' },
    steps: [
      { diagram: 'tension', text: { en: 'Keep the base string taut with one hand while you pull the knot up with the other.', fa: 'نخ پایه را با یک دست کشیده نگه دارید و با دست دیگر گره را بالا بکشید.' } },
      { text: { en: 'Too loose: gaps and base strings showing. Too tight: the bracelet narrows and curls. Pull every knot the same amount.', fa: 'خیلی شل: فاصله و دیده شدن نخ پایه. خیلی سفت: دستبند باریک می‌شود و جمع می‌شود. همه گره‌ها را به یک اندازه بکشید.' } },
      { text: { en: 'After 2 cm, measure your sample and use Calibrate so Knotly\'s size and thread estimates match your hands.', fa: 'بعد از ۲ سانتی‌متر نمونه‌تان را اندازه بگیرید و از «کالیبره کردن» استفاده کنید تا تخمین اندازه و نخ Knotly با دست شما هماهنگ شود.' } },
    ],
  },
  {
    id: 'finishing', group: 'finish',
    title: { en: 'Finishing & adjustable closures', fa: 'تمام کردن و بستن قابل تنظیم' },
    intro: { en: 'The last knot finishes the woven pattern, not the wearable. Secure the last knots, hide the working tails, make the closure, then trim safely.', fa: 'آخرین گره فقط بافت الگو را تمام می‌کند، نه دستبند قابل پوشیدن را. آخرین گره‌ها را محکم کن، دنباله‌های رنگ را پشت کار پنهان کن، بستن را بساز و بعد با احتیاط کوتاه کن.' },
    steps: [
      { diagram: 'closures', text: { en: 'The woven band and the finished wearable are two different stages. After the final knot, snug the two edge knots and bring every working tail to the back. Do not cut any base string.', fa: 'بافت و دستبند تمام‌شده دو مرحله جدا هستند. بعد از آخرین گره، دو گره لبه را محکم کن و همه دنباله‌های رنگ را به پشت کار بیاور. هیچ نخ پایه‌ای را قیچی نکن.' } },
      { text: { en: 'Two braids: split the base-string ends at each side into two equal groups and braid each about 3 cm. Tie one simple overhand knot at each braid end, leaving about 3 cm of loose tail.', fa: 'دو بند بافته: سر نخ‌های پایه در هر طرف را به دو دسته مساوی تقسیم کن و هر دسته را حدود ۳ سانتی‌متر بباف. انتهای هر بند یک گره ساده بزن و حدود ۳ سانتی‌متر دنباله آزاد بگذار.' } },
      { text: { en: 'Loop and braid: braid the right-hand ends about 3 cm and tie an overhand knot. Fold the left-hand ends into a loop and secure it with an overhand knot; check it fits around your wrist.', fa: 'حلقه و بند: سر سمت راست را حدود ۳ سانتی‌متر بباف و گره ساده بزن. سر سمت چپ را به شکل حلقه تا کن و با گره ساده محکم کن؛ دور مچت امتحانش کن.' } },
      { text: { en: 'Sliding knot (adjustable): braid both ends about 2.5 cm. Take a separate 35 cm thread, wrap it around both ties and tie two square knots so the barrel slides to open and close the bracelet.', fa: 'گره کشویی (قابل تنظیم): هر دو سر را حدود ۲٫۵ سانتی‌متر بباف. نخ جداگانه ۳۵ سانتی‌متری را دور هر دو بند بگیر و دو گره مربعی پشت‌سرهم بزن تا گره روی بندها بلغزد و دستبند باز و بسته شود.' } },
      { text: { en: 'Trim safely: trim the hidden working tails at the back to about 4 cm, and keep about 1.5 cm beyond the braid knots. Never cut a base string or a braided section. Gently tug the last knots and closure before wearing it.', fa: 'کوتاه کردن ایمن: دنباله‌های پنهان‌شده پشت کار را حدود ۴ سانتی‌متر کوتاه کن و بعد از گره بندها حدود ۱٫۵ سانتی‌متر نگه دار. هرگز نخ پایه یا بخش بافته‌شده را قطع نکن. قبل از پوشیدن، گره‌های آخر و بستن را آرام بکش.' } },
    ],
  },
  {
    id: 'mistakes', group: 'finish',
    title: { en: 'Common mistakes & fixes', fa: 'اشتباهات رایج و رفع آن‌ها' },
    intro: { en: 'Everyone makes knotting mistakes. Most are easy to fix if you catch them within a row or two.', fa: 'همه موقع گره‌زدن اشتباه می‌کنند. بیشتر اشتباه‌ها اگر تا یکی دو ردیف بعد پیدا شوند، راحت رفع می‌شوند.' },
    steps: [
      { diagram: 'mistakes', text: { en: 'Wrong colour or knot: push a pin into the loop of the last half-hitch, loosen it, and pull the knotting string back out. Undo one half-hitch at a time.', fa: 'رنگ یا گره اشتباه: سنجاق را داخل حلقه آخرین نیم‌گره کنید، شلش کنید و نخ گره‌زن را بیرون بکشید. هر بار فقط یک نیم‌گره را باز کنید.' } },
      { text: { en: 'Knot slid onto the wrong string: this happens when the base string is not taut. The knot shows the base colour instead — undo and retie holding the base string tighter.', fa: 'گره روی نخ اشتباه سُر خورده: وقتی نخ پایه کشیده نباشد پیش می‌آید و گره رنگ نخ پایه را نشان می‌دهد — باز کنید و دوباره با کشیدن بیشتر نخ پایه بزنید.' } },
      { text: { en: 'Curving rows: usually a missing second edge knot or uneven tension. Check the edge knots with the assistant\'s row view.', fa: 'ردیف‌های کج: معمولاً به خاطر جا افتادن دومین گره لبه یا کشش نایکنواخت است. گره‌های لبه را با نمای ردیف دستیار بررسی کنید.' } },
      { text: { en: 'Running out of thread: tie a new thread on at the back with a small knot and hide both tails inside the next knots.', fa: 'تمام شدن نخ: نخ جدید را پشت کار با یک گره کوچک وصل کنید و هر دو دنباله را داخل گره‌های بعدی پنهان کنید.' } },
    ],
  },
  {
    id: 'practice', group: 'basics',
    title: { en: 'Practice projects', fa: 'پروژه‌های تمرینی' },
    intro: { en: 'Small projects that build skills one at a time, before you weave your own images.', fa: 'پروژه‌های کوچکی که مهارت‌ها را یکی‌یکی می‌سازند، قبل از اینکه تصویر خودتان را ببافید.' },
    steps: [
      { text: { en: '1. Colour blocks — only F/B rows and edge knots, one colour per row.', fa: '۱. بلوک‌های رنگی — فقط ردیف‌های F/B و گره‌های لبه، در هر ردیف یک رنگ.' } },
      { text: { en: '2. Checkerboard — regular colour switches inside a row.', fa: '۲. شطرنجی — تعویض رنگ منظم داخل ردیف.' } },
      { text: { en: '3. Mini hearts — your first real motif.', fa: '۳. قلب‌های کوچک — اولین نقش واقعی شما.' } },
      { text: { en: '4. Zigzag — practise diagonal lines in alpha.', fa: '۴. زیگزاگ — تمرین خطوط مورب در آلفا.' } },
    ],
    practice: ['practice-stripes', 'practice-checker', 'mini-heart', 'zigzag'],
  },
];
