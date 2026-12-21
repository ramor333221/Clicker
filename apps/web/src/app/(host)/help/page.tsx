import Link from 'next/link';
import { KEY_COLORS } from '@/lib/config';

/** Short, visual instructions for hosts: the four steps, the question types, and the options. */
export default function HelpPage() {
  return (
    <div className="flex flex-col gap-10">
      <div>
        <h1 className="font-display text-4xl">איך זה עובד</h1>
        <p className="mt-1 text-ink-soft">ארבעה צעדים, ומשחק רץ.</p>
      </div>

      {/* The four steps */}
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="animate-rise-in relative flex flex-col items-center gap-3 rounded-[32px] bg-white p-6 text-center shadow-[0_6px_24px_rgba(75,50,184,0.08)]"
            style={{ animationDelay: `${i * 0.1}s` }}
          >
            <span
              className="font-display absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-full text-sm text-midnight"
              style={{ background: KEY_COLORS[i] }}
            >
              {i + 1}
            </span>
            <span className="text-5xl" aria-hidden="true">
              {s.icon}
            </span>
            <h2 className="font-display text-xl">{s.title}</h2>
            <p className="text-sm text-ink-soft">{s.text}</p>
          </li>
        ))}
      </ol>

      {/* Question types */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl">שלושה סוגי שאלות</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <TypeCard
            tag="חידון"
            tagClass="bg-sun"
            title="שאלה עם תשובה נכונה"
            text="מי שעונה נכון מקבל נקודות; מהר יותר = יותר נקודות."
          >
            <MiniTiles correct={2} />
          </TypeCard>
          <TypeCard
            tag="📊 סקר"
            tagClass="bg-mint"
            title="אין תשובה נכונה"
            text="רק מה שהקהל חושב. בלי נקודות; התוצאות בעמודות."
          >
            <MiniColumns />
          </TypeCard>
          <TypeCard
            tag="ניסיון"
            tagClass="bg-sun/50"
            title="שאלת חימום"
            text="רק כשאלה ראשונה, כדי שכולם יתרגלו. לא נכנסת לניקוד."
          >
            <MiniTiles correct={1} muted />
          </TypeCard>
        </div>
      </section>

      {/* What the caller hears */}
      <section className="grid grid-cols-1 items-center gap-6 rounded-[36px] bg-midnight p-6 sm:p-8 text-white md:grid-cols-[1fr_auto]">
        <div>
          <h2 className="font-display text-2xl">מה שומע המתקשר</h2>
          <p className="mt-1 text-lilac-soft">
            קצר ופשוט: השאלה והתשובות על המסך, בטלפון רק מקישים. לא אומרים בטלפון אם צדקו.
          </p>
        </div>
        <ol className="flex flex-col gap-2">
          {HEARS.map((h, i) => (
            <li
              key={h}
              className="animate-rise-in flex items-center gap-3"
              style={{ animationDelay: `${0.2 + i * 0.15}s` }}
            >
              <span className="text-lg" aria-hidden="true">
                {i === 3 ? '⌨️' : '🔊'}
              </span>
              <span className="rounded-2xl rounded-tr-sm bg-white/12 px-4 py-2">{h}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* The options */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl">כל האפשרויות</h2>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {OPTIONS.map((o) => (
            <li
              key={o.title}
              className="flex items-start gap-4 rounded-[28px] bg-white p-5 shadow-[0_4px_16px_rgba(75,50,184,0.06)]"
            >
              <span
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-mist text-2xl"
                aria-hidden="true"
              >
                {o.icon}
              </span>
              <span>
                <span className="font-medium">{o.title}</span>
                <span className="block text-sm text-ink-soft">{o.text}</span>
                <span className="mt-1 block text-xs text-violet">{o.where}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex justify-center">
        <Link
          href="/quizzes/new"
          className="font-display rounded-full bg-violet px-8 py-4 text-xl text-white shadow-[0_6px_0_#4B32B8] transition hover:bg-violet-deep"
        >
          + ליצירת חידון ראשון
        </Link>
      </div>
    </div>
  );
}

const STEPS = [
  { icon: '✏️', title: 'יוצרים', text: 'חידון או סקר: שאלה, 2–4 תשובות, וזמן לכל שאלה.' },
  { icon: '▶️', title: 'מפעילים', text: '"הפעלה" פותח משחק עם קוד בן 6 ספרות.' },
  { icon: '🖥️', title: 'מקרינים', text: '"הצגת המסך למשתתפים" על המקרן. קליק כפול = מסך מלא.' },
  { icon: '☎️', title: 'מתקשרים', text: 'הקהל מחייג, מקיש את הקוד, ועונה במקשים 1–4.' },
];

const HEARS = [
  'ברוכים הבאים לקליקר',
  'מספר הטלפון והתשובות נשמרים',
  'הקישו את קוד המשחק',
  'הקישו את תשובתכם',
  'תשובתכם התקבלה',
];

const OPTIONS = [
  {
    icon: '🧪',
    title: 'משחק ניסיון',
    text: 'לבדוק את החידון בלי לחכות לאישור: 5 דקות, עד 2 שחקנים. התוצאות נשמרות 24 שעות.',
    where: 'בעריכת החידון, ברשימת החידונים ובמשחק שממתין לאישור',
  },
  {
    icon: '🔀',
    title: 'סדר השאלות',
    text: 'הזזה למעלה/למטה או ערבוב, רק למשחק הזה.',
    where: 'בחדר ההמתנה',
  },
  {
    icon: '👤',
    title: 'הוספת שחקן',
    text: 'שם וטלפון; כשיתקשר הוא כבר בפנים.',
    where: 'במשחק ובדף המתקשרים',
  },
  {
    icon: '📋',
    title: 'רשימת שמות מאקסל',
    text: 'שם + טלפון בכל שורה, והשמות מופיעים על המסך.',
    where: 'בדף המתקשרים',
  },
  {
    icon: '🏆',
    title: 'מובילים על המסך',
    text: '10 המובילים או כל המשתתפים, באמצע המשחק או בסוף.',
    where: 'בניהול המשחק · מתחת לתמונת המסך',
  },
  {
    icon: '🔊',
    title: 'צלילים ומנגינה',
    text: 'דרך הרמקולים של המחשב; נכבים לבד בסוף.',
    where: 'בניהול המשחק',
  },
  {
    icon: '👁️',
    title: 'המסך של המשתתפים',
    text: 'חלון קטן של מסך ההקרנה; אפשר להגדיל.',
    where: 'בניהול המשחק',
  },
  {
    icon: '⏸️',
    title: 'הפסקה, דילוג, ביטול',
    text: 'בהפסקה השעון עוצר ואי אפשר לענות; אחריה ממשיכים מאותה נקודה. אפשר גם לדלג לכל שאלה ברשימה, או לבטל אותה (הניקוד מתעדכן).',
    where: 'בניהול המשחק',
  },
  {
    icon: '✎',
    title: 'שם למספר לא מוכר',
    text: 'מי שלא ברשימה מופיע כמספר; לוחצים ✎ וכותבים שם.',
    where: 'בחדר ההמתנה',
  },
  {
    icon: '🕘',
    title: 'היסטוריה',
    text: 'תוצאות לכל שאלה ולכל משתתף, אחרי כל משחק.',
    where: 'בתפריט · היסטוריה',
  },
];

function TypeCard({
  tag,
  tagClass,
  title,
  text,
  children,
}: {
  tag: string;
  tagClass: string;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[32px] bg-white p-6 shadow-[0_6px_24px_rgba(75,50,184,0.08)]">
      <span className={`self-start rounded-full px-3 py-1 text-sm text-midnight ${tagClass}`}>
        {tag}
      </span>
      <div className="rounded-2xl bg-midnight p-4">{children}</div>
      <h3 className="font-medium">{title}</h3>
      <p className="text-sm text-ink-soft">{text}</p>
    </div>
  );
}

/** A tiny picture of quiz answers, with the right one marked. */
function MiniTiles({ correct, muted = false }: { correct: number; muted?: boolean }) {
  return (
    <div className={`grid grid-cols-2 gap-2 ${muted ? 'opacity-70' : ''}`}>
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={`font-display flex h-9 items-center justify-between rounded-xl px-3 text-midnight ${n === correct ? 'ring-4 ring-mint' : ''}`}
          style={{ background: KEY_COLORS[n - 1] }}
        >
          {n}
          {n === correct && <span className="text-sm">✓</span>}
        </span>
      ))}
    </div>
  );
}

/** A tiny picture of survey results as columns. */
function MiniColumns() {
  const h = [55, 85, 30, 45];
  return (
    <div className="flex h-20 items-end justify-center gap-3">
      {h.map((x, i) => (
        <span
          key={i}
          className="column-grow w-8 rounded-t-lg"
          style={{ height: `${x}%`, background: KEY_COLORS[i], animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </div>
  );
}
