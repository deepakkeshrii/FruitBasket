import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Figtree } from 'next/font/google';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/common/Toast';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { CartProvider } from '@/features/cart/CartProvider';
import { RealtimeProvider } from '@/features/realtime/RealtimeProvider';
import './globals.scss';

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap', weight: ['500', '700', '800'] });
const body = Figtree({ subsets: ['latin'], variable: '--font-body', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'FruitBasket — Orchard apples & fresh fruit delivered', template: '%s | FruitBasket' },
  description:
    'Apples from our own Himalayan orchard and hand-picked seasonal fruit from trusted growers. Cash on delivery across Delhi NCR.',
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = { themeColor: '#1f5d3a', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <RealtimeProvider>{children}</RealtimeProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
