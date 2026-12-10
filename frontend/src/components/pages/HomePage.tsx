import { useRef, useState } from 'react';
import { ClipboardPaste, Music, Plus, Scissors, ShieldCheck, Star, Video } from 'lucide-react';
import { useT } from '../../i18n';
import { toggleFavorite, useFavorites } from '../../state/favorites-recents';
import {
  CATEGORY_METAS,
  getAllTools,
  getFeaturedTools,
  getToolsByCategory
} from '../../tools/registry';
import { getModifierKeyLabel } from '../../utils/platform';
import { CategoryIcon } from '../layout/Icons';

export interface HomePageProps {
  onNavigate: (canonicalPath: string) => void;
  onFilePicked: (file: File, source: 'drop' | 'pick' | 'paste') => void;
  onTriggerPaste: () => void;
}

export function HomePage({
  onNavigate,
  onFilePicked,
  onTriggerPaste
}: HomePageProps) {
  const { t, toolMeta } = useT();
  const favorites = useFavorites();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const featuredTools = getFeaturedTools(8);
  const totalToolCount = getAllTools().length;
  const modKey = getModifierKeyLabel();

  return (
    <div className="px-4 sm:px-8 py-6 sm:py-8 max-w-6xl mx-auto space-y-8">
      {/* Liquid Glass Brand Hero + Universal File Dropper */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-6 lg:gap-8 items-stretch">
        {/* Left: Crisp Logo, Wordmark & Stats */}
        <div className="jk-surface-lg p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <img
                src="/favicon.png"
                alt="Unified Tools Logo"
                width={64}
                height={64}
                className="w-16 h-16 rounded-2xl object-cover ring-2 ring-purple-400/50 shadow-lg shadow-purple-900/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 text-[10px] font-mono-jk font-bold tracking-wider uppercase mb-1.5">
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  <span>100% Local · Privacy-First</span>
                </div>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-none">
                  <span className="text-[var(--ink)]">unified-</span>
                  <span className="bg-gradient-to-r from-violet-400 via-purple-400 to-fuchsia-400 bg-clip-text text-transparent">
                    tools
                  </span>
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              {t('home.subcopyPrefix')}{' '}
              <strong className="text-[var(--ink)] font-bold">{t('home.subcopyBold')}</strong>{' '}
              {t('home.subcopySuffix')}
            </p>
          </div>

          {/* Stats Strip */}
          <div
            className="grid grid-cols-3 pt-4"
            style={{ borderBlockStart: 'var(--border)' }}
          >
            <div className="pe-3">
              <div className="font-mono-jk text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                {t('home.statToolsLabel')}
              </div>
              <div className="text-2xl sm:text-3xl font-black tracking-tight text-purple-400">
                {totalToolCount}
              </div>
            </div>
            <div
              className="px-3"
              style={{ borderInlineStart: 'var(--border)' }}
            >
              <div className="font-mono-jk text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                {t('home.statCategoriesLabel')}
              </div>
              <div className="text-2xl sm:text-3xl font-black tracking-tight text-fuchsia-400">
                {t('home.statCategoriesValue')}
              </div>
            </div>
            <div
              className="ps-3"
              style={{ borderInlineStart: 'var(--border)' }}
            >
              <div className="font-mono-jk text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                {t('home.statUploadsLabel')}
              </div>
              <div className="text-2xl sm:text-3xl font-black tracking-tight text-emerald-400">
                {t('home.statUploadsValue')}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Universal File Dropper (Drop, Pick, or Paste any file) */}
        <div
          data-testid="universal-dropzone"
          data-drag-over={dragOver ? 'true' : 'false'}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            fileInputRef.current?.click();
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) onFilePicked(dropped, 'drop');
          }}
          className="jk-dropzone-striped p-6 sm:p-7 flex flex-col justify-between gap-5 cursor-pointer"
        >
          <input
            ref={fileInputRef}
            type="file"
            aria-label={t('home.chooseFile')}
            className="sr-only"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) onFilePicked(picked, 'pick');
              e.target.value = '';
            }}
          />

          <div className="flex items-start justify-between gap-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center shadow-lg shadow-purple-700/40 border border-white/25">
              <Plus className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
            </div>

            <span className="px-3 py-1 rounded-full bg-purple-950/50 dark:bg-white/10 border border-purple-300/30 font-mono-jk text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink)]">
              {t('home.dropBadge')}
            </span>
          </div>

          <div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight leading-tight text-[var(--ink)]">
              {t('home.dropTitle')}
            </h2>
            <p className="text-sm font-semibold mt-1 text-[var(--ink-muted)]">
              {t('home.dropSubtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 text-sm font-extrabold rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:brightness-110 text-white border border-white/20 shadow-md shadow-purple-800/30 cursor-pointer transition-all"
              >
                {t('home.chooseFile')}
              </button>

              <button
                type="button"
                onClick={onTriggerPaste}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-extrabold rounded-xl bg-[var(--surface-raised)] text-[var(--ink)] jk-tactile-sm cursor-pointer"
              >
                <ClipboardPaste className="w-4 h-4 text-purple-400" aria-hidden="true" />
                <span>{t('home.pasteBtn')}</span>
                <kbd className="jk-keycap">{modKey}</kbd>
                <kbd className="jk-keycap">V</kbd>
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 font-mono-jk text-[11px] font-bold tracking-wider uppercase text-emerald-400">
              <span
                className="w-2 h-2 rounded-full bg-emerald-400 inline-block"
                aria-hidden="true"
              />
              <span>{t('home.nothingLeaves')}</span>
            </span>
          </div>
        </div>
      </section>

      {/* Signature Unified Tools Quick Launch */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/tools/ai-background-remover/')}
          className="text-left p-4 jk-surface jk-tactile cursor-pointer flex items-start gap-3"
        >
          <div className="p-2.5 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30 shrink-0">
            <Scissors className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-[var(--ink)]">AI Background Remover</div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Local Browser AI or BiRefNet HD + Erase/Restore brush
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/tools/video-downloader/')}
          className="text-left p-4 jk-surface jk-tactile cursor-pointer flex items-start gap-3"
        >
          <div className="p-2.5 rounded-xl bg-fuchsia-600/20 text-fuchsia-400 border border-fuchsia-500/30 shrink-0">
            <Video className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-[var(--ink)]">Video Downloader</div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Download HD MP4 &amp; 320kbps MP3 via yt-dlp
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('/tools/ffmpeg-audio-converter/')}
          className="text-left p-4 jk-surface jk-tactile cursor-pointer flex items-start gap-3"
        >
          <div className="p-2.5 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 shrink-0">
            <Music className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-[var(--ink)]">FFmpeg Audio Converter</div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              100% in-browser WASM audio extraction &amp; conversion
            </p>
          </div>
        </button>
      </section>

      {/* Featured Tools (shown as category batches register) */}
      {featuredTools.length > 0 && (
        <section aria-labelledby="featured-tools-heading" className="space-y-4">
          <h2 id="featured-tools-heading" className="text-xl font-black uppercase tracking-tight">
            {t('home.popularHeading')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {featuredTools.map((tool) => {
              const cat = CATEGORY_METAS.find((c) => c.id === tool.category) ?? CATEGORY_METAS[0];
              const meta = toolMeta(tool.slug);
              const starred = favorites.includes(tool.slug);
              return (
                <div
                  key={tool.slug}
                  className="p-4 bg-[var(--surface)] jk-tactile flex flex-col justify-between gap-3"
                  style={{ borderRadius: 'var(--radius-md)' }}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="w-7 h-7 inline-flex items-center justify-center"
                        style={{
                          backgroundColor: cat.accentVar,
                          color: '#111111',
                          border: '1.5px solid #111111',
                          borderRadius: '6px'
                        }}
                      >
                        <CategoryIcon category={tool.category} className="w-4 h-4" />
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(tool.slug)}
                        aria-label={starred ? t('toolShell.favoriteRemove') : t('toolShell.favoriteAdd')}
                        className="p-1 cursor-pointer"
                      >
                        <Star
                          className="w-4 h-4"
                          fill={starred ? 'var(--accent-yellow)' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/tools/${tool.slug}/`)}
                      className="block text-start font-extrabold text-sm hover:underline cursor-pointer"
                    >
                      {meta.name}
                    </button>
                    <p className="text-xs text-[var(--ink-muted)] line-clamp-2">
                      {meta.shortDesc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 12 Categories Overview Grid */}
      <section aria-labelledby="categories-overview-heading" className="space-y-4">
        <div>
          <h2 id="categories-overview-heading" className="text-xl font-black uppercase tracking-tight">
            {t('home.categoriesHeading')}
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">{t('home.categoriesSub')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CATEGORY_METAS.map((cat) => {
            const count = getToolsByCategory(cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate(`/${cat.id}/`)}
                className="p-4 text-start bg-[var(--surface)] jk-tactile cursor-pointer flex flex-col justify-between gap-3"
                style={{ borderRadius: 'var(--radius-md)' }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-9 h-9 shrink-0 inline-flex items-center justify-center"
                      style={{
                        backgroundColor: cat.accentVar,
                        color: '#111111',
                        border: '2px solid #111111',
                        borderRadius: 'var(--radius-sm)'
                      }}
                    >
                      <CategoryIcon category={cat.id} className="w-4 h-4" />
                    </span>
                    <h3 className="text-base font-extrabold uppercase tracking-tight">
                      {t(`categories.${cat.id}.name`)}
                    </h3>
                  </div>
                  <span className="font-mono-jk text-xs font-bold px-2 py-0.5 bg-[var(--bg-subtle)] rounded border border-[var(--ink)]">
                    {count}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                  {t(`categories.${cat.id}.description`)}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
