import type { Metadata } from 'next';
import Link from 'next/link';
import { Blobs } from '@/components/Blobs';
import { BackToMain } from '@/components/BackToMain';
import { Logo } from '@/components/Logo';
import { OwnerFooter } from '@/components/OwnerFooter';
import { StatementContact } from '@/components/StatementContact';

export const metadata: Metadata = { title: 'הצהרת נגישות · Clicker' };

/** The accessibility statement. Open to everyone, without logging in. */
export default function AccessibilityPage() {
  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 sm:px-6">
      <Blobs />
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3">
        <Link href="/quizzes" aria-label="Clicker, לדף הבית">
          <Logo />
        </Link>
        <BackToMain />
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 rounded-[36px] bg-white p-6 text-lg leading-relaxed shadow-[0_10px_40px_rgba(75,50,184,0.10)] sm:p-10"
      >
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-4xl">הצהרת נגישות</h1>
          <p>
            Clicker פועלת להנגיש את המערכת לכל המשתמשים, כולל אנשים עם מוגבלות. המסכים הונגשו לפי
            התקן הישראלי 5568, ברמה AA. מה שעדיין לא נגיש מפורט בהמשך.
          </p>
        </div>

        <Section title="מה נעשה">
          <ul className="flex list-disc flex-col gap-1.5 ps-6">
            <li>אפשר לעבור על המסכים ולהפעיל את הכפתורים עם המקלדת, ורואים איפה עומדים.</li>
            <li>בתחילת כל מסך יש קישור לדילוג ישר לתוכן.</li>
            <li>הטקסטים בולטים על הרקע, בניגודיות שהתקן דורש.</li>
            <li>לכל שדה יש כותרת, ולכל כפתור יש שם שאומר מה הוא עושה.</li>
            <li>הודעות שגיאה כתובות בעברית ומסומנות להקראה על ידי תוכנות קורא מסך.</li>
            <li>מצב, כמו תשובה נכונה או שאלה פתוחה, כתוב במילים ולא רק בצבע.</li>
            <li>המסכים מסתדרים ברוחב צר ורחב, וגם בהגדלה ל־200%, בלי גלילה לצדדים.</li>
            <li>מי שביקש בהגדרות המחשב להפחית תנועה, רואה את המסכים בלי אנימציות.</li>
          </ul>
        </Section>

        <Section title="רכיב הנגישות">
          <p>
            בצד שמאל של המסכים יש כפתור &quot;נגישות&quot;. דרכו אפשר להגדיל את הטקסט, לעבור
            לניגודיות גבוהה, להדגיש קישורים, להחליף לגופן קריא, להגדיל את מרווח השורות, לעצור
            אנימציות, ולאפס את הכול. הבחירות נשמרות בדפדפן. במסך ההקרנה הכפתור מופיע כשמזיזים את
            העכבר או עוברים אליו במקלדת, וגודל הטקסט שם מותאם לגודל המסך.
          </p>
          <p>הרכיב הוא כלי נוחות, והוא לא מחליף את ההנגשה של המסכים עצמם.</p>
        </Section>

        <Section title="מה עוד לא נגיש">
          <ul className="flex list-disc flex-col gap-1.5 ps-6">
            <li>
              השאלה והתשובות מוצגות במסך ההקרנה, ואינן מוקראות בטלפון. משתתף שאינו רואה את המסך זקוק
              לכך שהמנחה יקריא אותן.
            </li>
            <li>
              ההנחיות בטלפון נשמעות בקול בלבד. במסך ההקרנה מופיעים מספר החיוג, קוד המשחק והשאלות.
            </li>
            <li>הזמן למענה על שאלה קצוב. המנחה קובע אותו לכל שאלה, עד 60 שניות.</li>
            <li>להקלטות השם של המתקשרים אין תמליל. אפשר לכתוב את השם לידן.</li>
            <li>המערכת עדיין לא נבדקה עם תוכנת קורא מסך על ידי משתמשים.</li>
          </ul>
        </Section>

        <Section title="פנייה בנושא נגישות">
          <p>נתקלתם בבעיה? נשמח לשמוע ולתקן.</p>
          <StatementContact />
        </Section>

        <p className="text-base text-ink-soft">תאריך עדכון אחרון: 21 בדצמבר 2026</p>
      </main>
      <OwnerFooter />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl">{title}</h2>
      {children}
    </section>
  );
}
