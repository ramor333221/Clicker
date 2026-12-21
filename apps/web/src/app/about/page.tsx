import type { Metadata } from 'next';
import Link from 'next/link';
import { BackToMain } from '@/components/BackToMain';
import { Logo } from '@/components/Logo';
import { EMAIL, NAME, PHONE } from '@/lib/business';

const SITE = 'https://klikerim-app.vercel.app';
const LOGO = `${SITE}/apple-icon.png`;
const DESCRIPTION =
  'מערכת לחידונים ולסקרים חיים, שעונים עליהם מכל טלפון. המנחה מקרין את השאלות על מסך, והמשתתפים מתקשרים, מקישים את התשובה, ורואים את התוצאות מיד.';

export const metadata: Metadata = {
  title: NAME,
  description: DESCRIPTION,
  openGraph: {
    title: NAME,
    description: DESCRIPTION,
    type: 'website',
    url: `${SITE}/about`,
    images: [LOGO],
  },
};

/** Who runs the site, in the form search engines read. */
const organization = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: NAME,
  url: SITE,
  logo: LOGO,
  description: DESCRIPTION,
  contactPoint: {
    '@type': 'ContactPoint',
    email: EMAIL,
    contactType: 'customer service',
  },
};

/**
 * What the system is and whose it is: the public home page Google asks for. Open without logging
 * in, and not linked from the other screens. The contact details are written here, not read from
 * the admin's account, so that Google sees them without running the page.
 */
export default function AboutPage() {
  const link =
    'inline-flex min-h-11 max-w-full items-center text-violet underline underline-offset-4 [overflow-wrap:anywhere]';
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organization) }}
      />
      <main
        id="main"
        tabIndex={-1}
        className="flex w-full max-w-[600px] flex-col gap-10 rounded-[36px] bg-white p-6 text-lg leading-relaxed shadow-[0_10px_40px_rgba(75,50,184,0.10)] sm:p-12"
      >
        <div className="flex flex-col items-center gap-6 text-center">
          <span role="img" aria-label={`הלוגו של ${NAME}`} className="[&_*]:!animate-none">
            <Logo size={56} />
          </span>
          <h1 className="font-display text-4xl">
            <bdi>{NAME}</bdi>
          </h1>
          <p>{DESCRIPTION}</p>
          <BackToMain />
        </div>

        <section className="flex flex-col gap-2">
          <h2 className="font-display text-2xl">של מי המערכת</h2>
          <p>
            המערכת של <bdi>{NAME}</bdi>.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-display text-2xl">יצירת קשר</h2>
          <ul className="flex flex-col">
            <li>
              מייל:{' '}
              <a href={`mailto:${EMAIL}`} className={link}>
                <bdi>{EMAIL}</bdi>
              </a>
            </li>
            <li>
              טלפון:{' '}
              <a href={`tel:${PHONE.replace(/\D/g, '')}`} className={link}>
                <bdi dir="ltr">{PHONE}</bdi>
              </a>
            </li>
          </ul>
        </section>

        <div className="flex flex-col items-center border-t-2 border-mist-2 pt-4 text-base text-ink-soft">
          <nav aria-label="מסמכים" className="flex flex-wrap items-center justify-center gap-x-5">
            <Link href="/privacy" className={link}>
              מדיניות פרטיות
            </Link>
            <Link href="/terms" className={link}>
              תנאי שימוש
            </Link>
            <Link href="/accessibility" className={link}>
              הצהרת נגישות
            </Link>
          </nav>
          <p>
            <bdi>© 2026 {NAME}</bdi>
          </p>
        </div>
      </main>
    </div>
  );
}
