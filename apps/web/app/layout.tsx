import type { Metadata, Viewport } from 'next';
import { Inter, Barlow_Condensed } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/Providers';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const barlowCondensed = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-barlow-condensed',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Every Ball. Every Moment. Live.',
  description:
    'Real-time mobile-first cricket match centre with live ball-by-ball updates, over predictions, leaderboards, AI-moderated fan chat, and grounded AI match intelligence.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#080D16',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${barlowCondensed.variable}`}>
      <body className="min-h-screen font-sans antialiased bg-canvas text-ink">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
