import Link from 'next/link';
import type { ReactNode } from 'react';
import { ExplainedList } from '@/components/Explained';
import { BUTTON_GROUPS, EDITOR_ITEMS } from '@/lib/guide';
import { KEY_COLORS } from '@/lib/config';

const PARTS = [
  { id: 'start', name: 'מתחילים: 5 צעדים' },
  { id: 'flow', name: 'מה קורה במשחק' },
  { id: 'make', name: 'מה אפשר לשים בחידון' },
  { id: 'buttons', name: 'מה עושה כל כפתור' },
  { id: 'problems', name: 'משהו לא עובד?' },
];

/** Instructions for hosts: what the system is, what to do in order, every option, and problems. */
export default function HelpPage() {
  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-4xl">איך זה עובד</h1>
        <p className="max-w-3xl text-lg leading-relaxed">
          אתם כותבים שאלות ומקרינים אותן על מסך. המשתתפים מתקשרים מכל טלפון, עונים במקשים, והתוצאות
          מופיעות על המסך מיד.
        </p>
        <nav aria-label="נושאים בדף" className="flex flex-wrap gap-2">
          {PARTS.map((p) => (
            <a
              key={p.id}
              href={`#${p.id}`}
              className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-violet shadow-[0_3px_12px_rgba(75,50,184,0.08)] transition hover:bg-haze"
            >
              {p.name}
            </a>
          ))}
        </nav>
      </div>

      <Part id="start">
        <ol className="flex flex-col gap-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex items-start gap-4 rounded-3xl bg-white p-5">
              <span
                className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-midnight"
                style={{ background: KEY_COLORS[i % 4] }}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1.5">
                <h3 className="font-display text-xl">{s.title}</h3>
                <ul className="flex list-disc flex-col gap-1 ps-5 leading-relaxed">
                  {s.how.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </Part>

      <Part id="flow" note="בכל שלב יש כפתור אחד גדול שמקדם את המשחק. זה הסדר:">
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {FLOW.map((f, i) => (
            <li key={f.title} className="flex flex-col gap-3 rounded-3xl bg-white p-5">
              <h3 className="font-display text-xl">
                <span className="text-violet">{i + 1}.</span> {f.title}
              </h3>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 leading-snug">
                <dt className="font-bold">אתם</dt>
                <dd>{f.you}</dd>
                <dt className="font-bold">במסך</dt>
                <dd>{f.screen}</dd>
                <dt className="font-bold">בטלפון</dt>
                <dd>{f.phone}</dd>
              </dl>
            </li>
          ))}
        </ol>
        <p className="rounded-2xl bg-haze px-5 py-3 leading-relaxed">
          השאלות והתשובות מופיעות רק על המסך, והטלפון לא מקריא אותן. הטלפון גם לא אומר אם התשובה
          נכונה: את זה רואים במסך.
        </p>
      </Part>

      <Part id="make" note="אלה הכפתורים בדף עריכת החידון.">
        <div className="rounded-3xl bg-white p-6">
          <ExplainedList items={EDITOR_ITEMS} wide />
        </div>
      </Part>

      <Part
        id="buttons"
        note='אלה הכפתורים בדף המשחק. בזמן משחק אפשר לראות את אותם הסברים בכפתור "הסברים", ליד שם החידון.'
      >
        {BUTTON_GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-4 rounded-3xl bg-white p-6">
            <h3 className="font-display text-xl">{g.title}</h3>
            <ExplainedList items={g.items} wide />
          </div>
        ))}
      </Part>

      <Part id="problems">
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {PROBLEMS.map((p) => (
            <div key={p.q} className="flex flex-col gap-1.5 rounded-3xl bg-white p-5">
              <dt className="font-bold">{p.q}</dt>
              <dd className="leading-relaxed">{p.a}</dd>
            </div>
          ))}
        </dl>
      </Part>

      <div className="flex justify-center">
        <Link
          href="/quizzes/new"
          className="font-display rounded-full bg-violet px-8 py-4 text-xl text-white shadow-[0_6px_0_#4B32B8] transition hover:bg-violet-deep"
        >
          + ליצירת חידון
        </Link>
      </div>
    </div>
  );
}

function Part({ id, note, children }: { id: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div>
        <h2 id={id} className="font-display scroll-mt-6 text-3xl">
          {PARTS.find((p) => p.id === id)?.name}
        </h2>
        {note && <p className="mt-1 text-ink-soft">{note}</p>}
      </div>
      {children}
    </section>
  );
}

const STEPS = [
  {
    title: 'כותבים חידון',
    how: [
      'בדף "החידונים שלי" לוחצים על "+ חידון חדש".',
      'נותנים שם, כותבים שאלה ו־2 עד 4 תשובות, ומסמנים את הנכונה.',
      'מוסיפים עוד שאלות מצד ימין, ולוחצים על "שמירת החידון".',
    ],
  },
  {
    title: 'מתרגלים במשחק ניסיון',
    how: [
      'אחרי השמירה לוחצים על "הפעלת משחק ניסיון". לא צריך אישור.',
      'הוא פתוח 5 דקות, עד 2 שחקנים, עם אותם כפתורים כמו במשחק אמיתי.',
      'אפשר לפתוח משחק ניסיון שוב, עד שהמשחק האמיתי מאושר. התוצאות מוצגות 24 שעות.',
    ],
  },
  {
    title: 'מפעילים את המשחק האמיתי',
    how: [
      'לוחצים על "הפעלה" ליד החידון. הבקשה מגיעה למנהל המערכת.',
      'עד האישור מופיעות כוכביות במקום הקוד. אחרי האישור מופיע קוד בן 6 ספרות.',
      'האישור תקף ל־30 יום.',
    ],
  },
  {
    title: 'מקרינים ומכניסים את המשתתפים',
    how: [
      'לוחצים על "הצגת המסך למשתתפים בחלון חדש", וגוררים את החלון למקרן.',
      'לחיצה כפולה על המסך פותחת אותו במסך מלא.',
      'המשתתפים מתקשרים למספר שעל המסך, מקישים את הקוד, ומופיעים ברשימה.',
    ],
  },
  {
    title: 'משחקים',
    how: [
      'לוחצים על הכפתור הגדול שמתחת לשאלה. הוא תמיד מוביל לשלב הבא.',
      'בסוף התוצאות נשמרות בתפריט, תחת "היסטוריה", ל־30 יום.',
    ],
  },
];

const FLOW = [
  {
    title: 'חדר ההמתנה',
    you: 'מחכים שכולם ייכנסו, ולוחצים על "התחלת המשחק".',
    screen: 'מספר הטלפון, הקוד, ושמות הנכנסים.',
    phone: 'מקישים את הקוד, ומחכים על הקו.',
  },
  {
    title: 'שאלה פתוחה',
    you: 'מחכים, או לוחצים על "סגירת השאלה והצגת התוצאות".',
    screen: 'השאלה, התשובות והשעון.',
    phone: 'צליל, ואז מקישים 1 עד 4. שומעים שהתשובה התקבלה.',
  },
  {
    title: 'תוצאות השאלה',
    you: 'לוחצים על "לשאלה הבאה".',
    screen: 'התשובה הנכונה, וכמה בחרו בכל תשובה.',
    phone: 'מחכים על הקו לשאלה הבאה.',
  },
  {
    title: 'סוף המשחק',
    you: 'אחרי השאלה האחרונה לוחצים על כפתור הסיום.',
    screen: 'המנצחים, וההודעה שכתבתם לסוף.',
    phone: 'שומעים כמה נקודות צברו ובאיזה מקום סיימו.',
  },
];

const PROBLEMS = [
  {
    q: 'במקום הקוד מופיעות כוכביות',
    a: 'המשחק עוד לא אושר. הדף יתעדכן לבד כשהמנהל יאשר. בינתיים אפשר לפתוח משחק ניסיון.',
  },
  {
    q: 'המתקשר שומע שהקוד לא נמצא',
    a: 'הקוד הוקש לא נכון, או שהמשחק כבר הסתיים. לכל משחק יש קוד חדש, גם לאותו חידון.',
  },
  {
    q: 'השיחה של משתתף התנתקה',
    a: 'הוא מתקשר שוב מאותו טלפון, ונכנס ישר למשחק בלי להקיש קוד. הנקודות נשמרות.',
  },
  {
    q: 'על המסך מופיע מספר במקום שם',
    a: 'לוחצים על העיפרון ליד המספר וכותבים שם. אפשר גם להכין רשימת שמות מראש, בדף "מתקשרים".',
  },
  {
    q: 'שחקן שלישי לא נכנס למשחק ניסיון',
    a: 'במשחק ניסיון יש מקום ל־2 שחקנים בלבד. במשחק האמיתי אין את המגבלה הזאת.',
  },
  {
    q: 'אי אפשר לשנות את השאלות',
    a: 'חידון שכבר הופעל במשחק אמיתי ננעל, כדי שהתוצאות יישארו נכונות. פותחים אותו ולוחצים על "עותק לעריכה".',
  },
  {
    q: 'לא שומעים צלילים',
    a: 'לוחצים על "הפעלת הצלילים" בדף המשחק. הצלילים יוצאים מהמחשב שמנהל את המשחק.',
  },
];
