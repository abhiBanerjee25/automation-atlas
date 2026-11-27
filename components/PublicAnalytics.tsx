'use client';

import { usePathname } from 'next/navigation';
import Script from 'next/script';

export default function PublicAnalytics() {
  const pathname = usePathname();

  if (pathname?.startsWith('/admin') || pathname?.startsWith('/review')) {
    return null;
  }

  return (
    <>
      <Script
        async
        src="https://www.googletagmanager.com/gtag/js?id=G-WVZBEKXQY9"
        strategy="afterInteractive"
      />
      <Script id="ga4-init" strategy="afterInteractive">{`
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', 'G-WVZBEKXQY9');
      `}</Script>
    </>
  );
}