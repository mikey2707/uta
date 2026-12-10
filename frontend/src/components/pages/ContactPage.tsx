import { Code2, Mail } from 'lucide-react';
import { useT } from '../../i18n';

export function ContactPage() {
  const { t } = useT();

  return (
    <div className="px-4 sm:px-8 py-6 sm:py-8 max-w-4xl mx-auto space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl sm:text-4xl font-black uppercase tracking-tight">
          {t('pages.contact.title')}
        </h1>
        <p className="text-sm sm:text-base text-[var(--ink-muted)]">
          Have feedback, a bug report, or a feature idea for Unified Tools? Reach out directly by email or open an issue on GitHub.
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <a
          href="mailto:michaelchavezm@gmail.com"
          className="p-5 jk-surface jk-tactile space-y-3 block"
        >
          <span className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-purple-500/20 text-purple-300 border border-purple-400/30">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </span>
          <h2 className="text-base font-extrabold">{t('pages.contact.emailTitle')}</h2>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            Direct email for questions, feedback, or self-hosting support.
          </p>
          <div className="font-mono-jk text-xs font-bold underline text-purple-400">
            michaelchavezm@gmail.com
          </div>
        </a>

        <a
          href="https://github.com/mikey2707/uta"
          target="_blank"
          rel="noopener noreferrer"
          className="p-5 jk-surface jk-tactile space-y-3 block"
        >
          <span className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/30">
            <Code2 className="w-5 h-5" aria-hidden="true" />
          </span>
          <h2 className="text-base font-extrabold">{t('pages.contact.githubTitle')}</h2>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            Explore the source code, submit issues, or contribute to Unified Tools.
          </p>
          <div className="font-mono-jk text-xs font-bold underline text-fuchsia-400 truncate">
            github.com/mikey2707/uta
          </div>
        </a>
      </div>
    </div>
  );
}
