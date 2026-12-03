import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useThemeStore } from '@/stores/theme';
import { LEGAL } from '@/lib/legal';

export interface LegalSection {
  /** Anchor for the table of contents; unique within the document. */
  id: string;
  title: string;
  body: ReactNode;
}

interface LegalDocumentProps {
  title: string;
  /** One or two sentences under the title saying what the document is. */
  lede: ReactNode;
  sections: LegalSection[];
}

export const LEGAL_LINK_CLASS =
  'text-ink underline decoration-vermilion underline-offset-2 hover:text-vermilion focus:text-vermilion';

// The shell of the two public legal pages (Privacy Policy, Terms and Conditions): masthead,
// numbered table of contents, numbered sections, and a footer linking the documents to each
// other. It sits outside RequireAuth and Layout on purpose, so the pages can be read, and
// linked from the App Store listing, without an account.
export function LegalDocument({ title, lede, sections }: LegalDocumentProps) {
  const logoSrc = useThemeStore((s) => s.resolved) === 'dark' ? '/logo_dark.svg' : '/logo.svg';

  // These are the only pages people reach from outside with no session, so the tab says
  // which document it is. Every other page keeps the title from index.html.
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · a-RSS`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <main className="min-h-screen px-6 py-10 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="inline-flex items-center font-display text-2xl font-semibold tracking-tight">
          <img src={logoSrc} alt="" className="mr-2 h-7 w-7" />
          a<span className="italic text-vermilion">—</span>RSS
        </Link>

        <header className="mt-10 border-t-2 border-ink pt-8">
          <p className="font-mono text-chip uppercase text-muted">
            Legal <span className="mx-1.5 text-rule">·</span> Effective {LEGAL.effectiveDate}
          </p>
          <h1 className="mt-5 font-display text-5xl font-semibold leading-[0.95] tracking-tight sm:text-6xl">
            {title}
          </h1>
          <p className="mt-6 max-w-prose text-base leading-relaxed text-muted">{lede}</p>
        </header>

        <nav aria-label="Contents" className="mt-10 border-y border-rule py-6">
          <h2 className="font-mono text-chip uppercase text-muted">Contents</h2>
          <ol className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {sections.map((section, i) => (
              <li key={section.id} className="grid grid-cols-[2.25em_1fr]">
                <span aria-hidden className="font-mono text-[12px] tabular-nums text-vermilion">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <a href={`#${section.id}`} className="text-ink decoration-rule underline-offset-[3px] hover:underline focus:underline">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {sections.map((section, i) => (
          <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`} className="mt-12 scroll-mt-6">
            <h2 id={`${section.id}-title`} className="font-display text-2xl font-semibold tracking-tight">
              <span className="mr-3 font-mono text-sm font-medium tabular-nums text-vermilion">
                {String(i + 1).padStart(2, '0')}
              </span>
              {section.title}
            </h2>
            <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-ink">{section.body}</div>
          </section>
        ))}

        <footer className="mt-16 flex flex-wrap gap-x-6 gap-y-3 border-t-2 border-ink pt-6 font-mono text-chip uppercase text-muted">
          <Link to="/privacy" className={LEGAL_LINK_CLASS}>Privacy Policy</Link>
          <Link to="/terms" className={LEGAL_LINK_CLASS}>Terms and Conditions</Link>
          <Link to="/" className={`ml-auto ${LEGAL_LINK_CLASS}`}>Back to a-RSS →</Link>
        </footer>
      </div>
    </main>
  );
}

/** A run-in heading inside a section ("Account information", "Summaries", …). */
export function LegalSubheading({ children }: { children: ReactNode }) {
  return <h3 className="pt-3 font-mono text-chip uppercase leading-normal text-muted">{children}</h3>;
}

/** A bulleted list in the app's own style: vermilion dashes instead of browser bullets. */
export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul role="list" className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="grid grid-cols-[1.5em_1fr]">
          <span aria-hidden className="text-vermilion">—</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** The contact address, as a mail link. */
export function LegalContact() {
  return (
    <a href={`mailto:${LEGAL.contactEmail}`} className={LEGAL_LINK_CLASS}>
      {LEGAL.contactEmail}
    </a>
  );
}
