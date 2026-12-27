import type { Metadata, Viewport } from 'next';
import { Barlow_Condensed, Hanken_Grotesk } from 'next/font/google';
import { FIXTURE } from '@/lib/booking';
import './globals.css';

const display = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-display', display: 'swap' });
const body = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: `${FIXTURE.venue}, ${FIXTURE.city}. Tickets: ${FIXTURE.home} v ${FIXTURE.away}`,
  description: `Choose a section, look at the pitch from your seat and book demo tickets for ${FIXTURE.home} v ${FIXTURE.away}, ${FIXTURE.date}.`,
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0a14', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
