import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

import ar from '@/i18n/features/landing.ar.json';

const { landing } = ar;

/** Root HTML for the static web export (runs in Node only). Arabic-first: the page starts RTL. */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="theme-color" content="#15A655" />
        {/* Static (Arabic) tags for crawlers; the welcome page swaps them when the language changes. */}
        <title>{landing.metaTitle}</title>
        <meta name="description" content={landing.metaDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Groo" />
        <meta property="og:title" content={landing.metaTitle} />
        <meta property="og:description" content={landing.metaDescription} />
        <meta name="twitter:card" content="summary" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
