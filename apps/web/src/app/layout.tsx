import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'קליקרים',
  description: 'חידונים וסקרים חיים מכל טלפון',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className="min-h-screen bg-mist text-ink antialiased">{children}</body>
    </html>
  );
}
