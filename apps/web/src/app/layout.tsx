import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AccessibilityMenu } from '@/components/AccessibilityMenu';
import { CookieNotice } from '@/components/CookieNotice';
import { DialogHost } from '@/components/Dialog';
import './globals.css';

export const metadata: Metadata = {
  title: 'Clicker · חידונים וסקרים בטלפון',
  description: 'חידונים וסקרים חיים מכל טלפון',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="min-h-screen bg-mist text-ink antialiased">
        <a href="#main" className="skip-link">
          דילוג לתוכן
        </a>
        <AccessibilityMenu />
        {children}
        <CookieNotice />
        <DialogHost />
      </body>
    </html>
  );
}
