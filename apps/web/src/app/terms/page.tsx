import type { Metadata } from 'next';
import { LegalList, LegalPage, LegalSection, MailLink, PhoneLink } from '@/components/LegalPage';
import { NAME } from '@/lib/business';

export const metadata: Metadata = { title: `תנאי שימוש · ${NAME}` };

/** The terms of use. Paying is outside the system and has no terms here. */
export default function TermsPage() {
  return (
    <LegalPage title="תנאי שימוש" updated="21.12.2026">
      <LegalSection title="1. קבלת התנאים">
        <p>
          השימוש במערכת <bdi>{NAME}</bdi> הוא הסכמה לתנאים האלה.
        </p>
      </LegalSection>

      <LegalSection title="2. תיאור השירות">
        <p>
          <bdi>{NAME}</bdi> היא מערכת לחידונים ולסקרים חיים. המנחה מקרין את השאלות על מסך, והמשתתפים
          מתקשרים, מקישים את התשובה, ורואים את התוצאות מיד. מנחים נכנסים לאתר עם חשבון. משתתפים
          משתמשים בטלפון בלבד.
        </p>
      </LegalSection>

      <LegalSection title="3. חשבון משתמש">
        <LegalList>
          <li>כל אחד יכול לפתוח חשבון של מנחה. פתיחת משחק דורשת אישור של מנהל המערכת.</li>
          <li>אפשר להיכנס עם מייל וסיסמה, או עם חשבון גוגל.</li>
          <li>
            כל מנחה אחראי לשמור על הסיסמה שלו ועל הגישה לחשבון הגוגל שאיתו הוא נכנס, ולכך שהמידע
            שהוא מכניס מדויק.
          </li>
          <li>מנחה שמכניס שמות ומספרי טלפון של אחרים אחראי לכך שמותר לו למסור אותם.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="4. הגבלות שימוש">
        <p>
          אסור לפרוץ או לנסות לפרוץ למערכת, להשתמש בה לצורך מסחרי בלי אישור, או לפגוע בפרטיות של
          אחרים.
        </p>
      </LegalSection>

      <LegalSection title="5. קניין רוחני">
        <p>
          כל הזכויות במערכת שמורות ל־<bdi>{NAME}</bdi>.
        </p>
      </LegalSection>

      <LegalSection title="6. הגבלת אחריות">
        <p>השירות ניתן &quot;כמות שהוא&quot;. העסק לא אחראי לנזקים עקיפים מהשימוש במערכת.</p>
      </LegalSection>

      <LegalSection title="7. שינויים בשירות">
        <p>העסק רשאי לשנות את המערכת, או להפסיק אותה.</p>
      </LegalSection>

      <LegalSection title="8. דין חל">
        <p>על התנאים חל דין מדינת ישראל. סמכות השיפוט נתונה לבתי המשפט בישראל.</p>
      </LegalSection>

      <LegalSection title="9. יצירת קשר">
        <p>
          <MailLink />, טלפון <PhoneLink />
        </p>
      </LegalSection>
    </LegalPage>
  );
}
