import { useT } from '../../i18n';

export interface FooterProps {
  onNavigate: (canonicalPath: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { t } = useT();

  return (
    <footer className="mt-auto px-4 sm:px-6 py-4 jk-glass-footer text-xs text-[var(--ink-muted)] pb-20 lg:pb-4">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-bold text-[var(--ink)]">Unified Tools</span>
          <span>·</span>
          <a
            href="mailto:michaelchavezm@gmail.com"
            className="font-mono-jk font-semibold hover:text-[var(--ink)] underline underline-offset-2"
          >
            michaelchavezm@gmail.com
          </a>
          <span>·</span>
          <a
            href="https://github.com/mikey2707/uta"
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono-jk font-semibold hover:text-[var(--ink)] underline underline-offset-2"
          >
            GitHub
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold">
          <button
            type="button"
            onClick={() => onNavigate('/contact/')}
            className="hover:text-[var(--ink)] hover:underline cursor-pointer"
          >
            {t('nav.contact')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/privacy/')}
            className="hover:text-[var(--ink)] hover:underline cursor-pointer"
          >
            {t('nav.privacy')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/settings/')}
            className="hover:text-[var(--ink)] hover:underline cursor-pointer"
          >
            {t('nav.settings')}
          </button>
        </div>
      </div>
    </footer>
  );
}
