import type { Metadata } from 'next';
import PublicAnalytics from '@/components/PublicAnalytics';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI automation for small businesses | AI Atlas India',
  description:
    'AI Atlas India, automation section: expert-reviewed answers on AI automation and agent tools for small businesses in India.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-section="automation">
      <head>
        <link rel="preconnect" href="[https://fonts.googleapis.com](https://fonts.googleapis.com)" />
        <link rel="preconnect" href="[https://fonts.gstatic.com](https://fonts.gstatic.com)" crossOrigin="anonymous" />
        <link
          href="[https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&family=IBM+Plex+Mono&family=IBM+Plex+Sans:wght@400;600&display=swap](https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700&family=IBM+Plex+Mono&family=IBM+Plex+Sans:wght@400;600&display=swap)"
          rel="stylesheet"
        />
        <link rel="stylesheet" href="/tokens.css" />
      </head>
      <body>
        <PublicAnalytics/>

        <header className="atlas-header">
          <div className="atlas-header__strip">
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
              <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="#F4C430" />
            </svg>
            <span>Owned and run by Vyohm AI Private Limited.</span>
            <a href="[https://aiatlasindia.com/disclosures/](https://aiatlasindia.com/disclosures/)">Ownership and disclosures</a>
          </div>
          <div className="atlas-header__bar">
            <div className="atlas-header__lockup">
              <a className="atlas-header__brand" href="[https://aiatlasindia.com/](https://aiatlasindia.com/)">
                <svg aria-hidden="true" width="34" height="34" viewBox="0 0 32 32">
                  <g fill="none" stroke="#0F1B2D" strokeWidth="2">
                    <rect x="1.5" y="1.5" width="29" height="29" />
                    <path d="M11 2C7 10 7 22 11 30" />
                    <path d="M21 2c4 8 4 20 0 28" />
                    <path d="M2 16h28" />
                    <circle cx="19.5" cy="10.5" r="3.2" fill="#C9361A" stroke="none" />
                  </g>
                </svg>
                <span className="atlas-header__name">AI Atlas India</span>
              </a>
              <a className="atlas-header__section" href="/">
                <span>AUTOMATION</span>
              </a>
            </div>
            <nav className="atlas-header__nav" aria-label="Main">
              <a href="[https://aiatlasindia.com/#sections](https://aiatlasindia.com/#sections)">Sections</a>
              <a href="[https://aiatlasindia.com/providers/](https://aiatlasindia.com/providers/)">Providers</a>
              <a href="[https://aiatlasindia.com/how-we-evaluate/](https://aiatlasindia.com/how-we-evaluate/)">How we evaluate</a>
              <a href="[https://aiatlasindia.com/editorial-policy/](https://aiatlasindia.com/editorial-policy/)">Editorial policy</a>
              <a className="atlas-header__contact" href="[https://aiatlasindia.com/contact/](https://aiatlasindia.com/contact/)">
                Contact
              </a>
            </nav>
            <details className="atlas-header__menu">
              <summary aria-label="Menu">
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="#0F1B2D"
                  strokeWidth="2"
                >
                  <path d="M3 5h14M3 10h14M3 15h14" />
                </svg>
              </summary>
              <nav aria-label="Main menu">
                <a href="[https://aiatlasindia.com/#sections](https://aiatlasindia.com/#sections)">Sections</a>
                <a href="[https://aiatlasindia.com/providers/](https://aiatlasindia.com/providers/)">Providers</a>
                <a href="[https://aiatlasindia.com/how-we-evaluate/](https://aiatlasindia.com/how-we-evaluate/)">How we evaluate</a>
                <a href="[https://aiatlasindia.com/editorial-policy/](https://aiatlasindia.com/editorial-policy/)">Editorial policy</a>
                <a href="[https://aiatlasindia.com/contact/](https://aiatlasindia.com/contact/)">Contact</a>
              </nav>
            </details>
          </div>
        </header>

        <main>{children}</main>

        <div className="ownership">
          <p>
            AI Atlas India is owned by Vyohm AI Private Limited, which also sells AI products. We
            cover every provider, Vyohm included, by the same rules.
          </p>
        </div>

        <footer className="atlas-footer">
          <div className="atlas-footer__inner">
            <div className="atlas-footer__cols">
              <div className="atlas-footer__about">
                <div className="atlas-footer__brand">
                  <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32">
                    <g fill="none" stroke="#FFFFFF" strokeWidth="2">
                      <rect x="1.5" y="1.5" width="29" height="29" />
                      <path d="M11 2C7 10 7 22 11 30" />
                      <path d="M21 2c4 8 4 20 0 28" />
                      <path d="M2 16h28" />
                      <circle cx="19.5" cy="10.5" r="3.2" fill="#F4C430" stroke="none" />
                    </g>
                  </svg>
                  <span className="atlas-footer__name">AI Atlas India</span>
                </div>
                <div className="atlas-footer__ownership">
                  <p className="atlas-footer__label atlas-footer__label--signal">Ownership</p>
                  <p>
                    <strong>AI Atlas India is owned and run by Vyohm AI Private Limited.</strong>{' '}
                    Vyohm&#39;s own products (wotbot.ai, shotbot.ai) are judged by the same criteria
                    as every other provider and are labelled wherever they appear.
                  </p>
                </div>
              </div>
              <nav className="atlas-footer__col atlas-footer__col--sections" aria-label="Sections">
                <h2 className="atlas-footer__label">Sections</h2>
                <ul>
                  <li><span>01 WhatsApp</span></li>
                  <li><span>02 CRM</span></li>
                  <li><span>03 ERP</span></li>
                  <li><span>04 Voice</span></li>
                  <li><span>05 Indic</span></li>
                  <li><span>06 GPU</span></li>
                  <li><span>07 Sellers</span></li>
                  <li><span>08 Factory</span></li>
                </ul>
              </nav>
              <nav className="atlas-footer__col" aria-label="The guide">
                <h2 className="atlas-footer__label">The guide</h2>
                <ul>
                  <li><a href="[https://aiatlasindia.com/providers/](https://aiatlasindia.com/providers/)">Provider index</a></li>
                  <li><a href="[https://aiatlasindia.com/how-we-evaluate/](https://aiatlasindia.com/how-we-evaluate/)">How we evaluate</a></li>
                  <li><a href="[https://aiatlasindia.com/editorial-policy/](https://aiatlasindia.com/editorial-policy/)">Editorial policy</a></li>
                  <li><a href="[https://aiatlasindia.com/reviewers/](https://aiatlasindia.com/reviewers/)">Reviewers</a></li>
                </ul>
              </nav>
              <nav className="atlas-footer__col" aria-label="The site">
                <h2 className="atlas-footer__label">The site</h2>
                <ul>
                  <li><a href="[https://aiatlasindia.com/disclosures/](https://aiatlasindia.com/disclosures/)">Ownership and disclosures</a></li>
                  <li><a href="[https://aiatlasindia.com/contact/](https://aiatlasindia.com/contact/)">Contact</a></li>
                  <li><a href="[https://aiatlasindia.com/privacy/](https://aiatlasindia.com/privacy/)">Privacy</a></li>
                  <li><a href="[https://aiatlasindia.com/kit/](https://aiatlasindia.com/kit/)">Section kit</a></li>
                </ul>
              </nav>
            </div>
            <div className="atlas-footer__base">
              <p>© 2026 Vyohm AI Private Limited</p>
              <p>Every fact sourced and dated. Tell us if something is wrong.</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}