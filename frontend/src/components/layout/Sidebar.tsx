import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Home,
  Mail,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Star
} from 'lucide-react';
import type { CategoryId, ParsedRoute } from '../../types/tool';
import { useT } from '../../i18n';
import { setSidebarCollapsed, usePreferences } from '../../state/preferences';
import { CATEGORY_METAS, getAllTools, getToolsByCategory } from '../../tools/registry';
import { getModifierKeyLabel } from '../../utils/platform';
import { CategoryIcon } from './Icons';

export interface SidebarProps {
  route: ParsedRoute;
  onNavigate: (canonicalPath: string) => void;
  onOpenSearch: () => void;
  compactDrawer?: boolean;
  onCloseDrawer?: () => void;
}

export function Sidebar({
  route,
  onNavigate,
  onOpenSearch,
  compactDrawer = false,
  onCloseDrawer
}: SidebarProps) {
  const { t, toolMeta } = useT();
  const { sidebarCollapsed } = usePreferences();

  // Stay strictly collapsed until explicitly toggled
  const collapsed = !compactDrawer && sidebarCollapsed;
  const modKey = getModifierKeyLabel();
  const totalToolCount = getAllTools().length;

  const initialExpanded: CategoryId | null =
    route.kind === 'category' ? route.category : null;
  const [expandedCat, setExpandedCat] = useState<CategoryId | null>(initialExpanded);

  const navigateAndClose = (path: string) => {
    onNavigate(path);
    onCloseDrawer?.();
  };

  const renderCategoryRow = (catId: CategoryId, accent: string) => {
    const tools = getToolsByCategory(catId);
    const isCurrentCategory =
      (route.kind === 'category' && route.category === catId) || expandedCat === catId;
    const isExpanded = !collapsed && expandedCat === catId;
    const featuredSlice = tools.slice(0, 4);

    return (
      <div key={catId} className="space-y-1">
        <button
          type="button"
          onClick={() => {
            if (collapsed) {
              navigateAndClose(`/${catId}/`);
              return;
            }
            setExpandedCat((prev) => (prev === catId ? null : catId));
          }}
          aria-expanded={isExpanded}
          title={collapsed ? t(`categories.${catId}.name`) : undefined}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-1.5' : 'justify-between px-2.5'
          } gap-2 py-2 text-sm font-semibold rounded-xl transition-all duration-200 cursor-pointer ${
            isCurrentCategory
              ? 'bg-purple-500/20 text-[var(--ink)] border border-purple-400/40 shadow-sm'
              : 'text-[var(--ink)]/85 hover:bg-purple-500/10 hover:text-[var(--ink)] border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-lg shadow-sm transition-transform"
              style={{
                backgroundColor: accent,
                color: '#120924'
              }}
            >
              <CategoryIcon category={catId} className="w-3.5 h-3.5" />
            </span>
            {!collapsed && (
              <span className="truncate">{t(`categories.${catId}.name`)}</span>
            )}
          </span>
          {!collapsed && (
            <span className="flex items-center gap-1.5 shrink-0 font-mono-jk text-[11px] opacity-75">
              <span>{tools.length}</span>
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </span>
          )}
        </button>

        {isExpanded && (
          <div className="ps-9 pe-1 pb-1 space-y-0.5">
            {featuredSlice.map((tool) => {
              const isCurrentTool = route.kind === 'tool' && route.slug === tool.slug;
              const meta = toolMeta(tool.slug);
              return (
                <button
                  key={tool.slug}
                  type="button"
                  onClick={() => navigateAndClose(`/tools/${tool.slug}/`)}
                  className={`w-full text-start px-2.5 py-1.5 text-xs rounded-lg transition-colors truncate cursor-pointer ${
                    isCurrentTool
                      ? 'bg-gradient-to-r from-purple-600/80 to-fuchsia-600/80 text-white font-bold shadow-sm'
                      : 'text-[var(--ink-muted)] hover:bg-purple-500/12 hover:text-[var(--ink)] font-medium'
                  }`}
                >
                  {meta.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigateAndClose(`/${catId}/`)}
              className="w-full text-start px-2.5 py-1 text-[11px] font-mono-jk font-bold text-purple-400 hover:underline cursor-pointer"
            >
              {tools.length > 0
                ? t('nav.allCount', { count: tools.length })
                : t('nav.openCategory', { name: t(`categories.${catId}.name`) })}
            </button>
          </div>
        )}
      </div>
    );
  };

  const navItemClass = (active: boolean) =>
    `w-full flex items-center ${
      collapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
    } py-2 text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer ${
      active
        ? 'bg-gradient-to-r from-violet-600/90 via-purple-600/90 to-fuchsia-600/90 text-white shadow-md shadow-purple-700/25 border border-white/20'
        : 'text-[var(--ink)]/85 hover:bg-purple-500/12 hover:text-[var(--ink)] border border-transparent'
    }`;

  return (
    <aside
      className={compactDrawer ? 'flex flex-col h-full bg-[var(--bg-subtle)] backdrop-blur-2xl' : 'jk-sidebar'}
      data-collapsed={collapsed ? 'true' : 'false'}
      aria-label="Primary navigation"
    >
      {/* Glass Brand Header */}
      <div
        className={`flex shrink-0 border-b border-purple-400/20 ${
          collapsed
            ? 'flex-col items-center justify-center gap-2.5 px-2 py-3.5'
            : 'items-center justify-between gap-2 px-3.5 py-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() => navigateAndClose('/')}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-start"
          title="Unified Tools"
        >
          <img
            src="/favicon.png"
            alt="Unified Tools"
            width={36}
            height={36}
            className="w-9 h-9 min-w-9 min-h-9 shrink-0 rounded-xl object-cover ring-1 ring-purple-400/40 shadow-md shadow-purple-900/30"
          />
          {!collapsed && (
            <div className="min-w-0">
              <span className="block font-black tracking-tight text-sm uppercase truncate bg-gradient-to-r from-purple-400 via-fuchsia-400 to-violet-300 bg-clip-text text-transparent">
                Unified Tools
              </span>
              <span className="block text-[10px] font-mono-jk text-[var(--ink-muted)] truncate">
                {totalToolCount} Local Tools
              </span>
            </div>
          )}
        </button>

        {!compactDrawer && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-purple-500/15 transition-colors cursor-pointer shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Liquid Glass Search Trigger */}
      <div className={collapsed ? 'p-2.5 shrink-0' : 'p-3 shrink-0'}>
        <button
          type="button"
          onClick={() => {
            onOpenSearch();
            onCloseDrawer?.();
          }}
          aria-label={t('nav.searchPlaceholder')}
          title={collapsed ? `${t('nav.searchPlaceholder')} (${modKey}+K)` : undefined}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } gap-2 py-2 text-xs font-semibold rounded-xl bg-purple-500/10 hover:bg-purple-500/20 text-[var(--ink)] border border-purple-400/25 transition-all cursor-pointer shadow-inner`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 shrink-0 text-purple-400" aria-hidden="true" />
            {!collapsed && <span className="truncate">{t('nav.searchPlaceholder')}</span>}
          </span>
          {!collapsed && (
            <span className="flex items-center gap-1 shrink-0">
              <kbd className="jk-keycap">{modKey}</kbd>
              <kbd className="jk-keycap">K</kbd>
            </span>
          )}
        </button>
      </div>

      {/* Scrollable Nav & Categories */}
      <nav className="flex-1 overflow-y-auto jk-scroll-area px-3 pb-3 space-y-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigateAndClose('/')}
            className={navItemClass(route.kind === 'home')}
            title={collapsed ? t('nav.home') : undefined}
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>{t('nav.home')}</span>}
          </button>
          <button
            type="button"
            onClick={() => navigateAndClose('/recent/')}
            className={navItemClass(route.kind === 'recent')}
            title={collapsed ? t('nav.recent') : undefined}
          >
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>{t('nav.recent')}</span>}
          </button>
          <button
            type="button"
            onClick={() => navigateAndClose('/favorites/')}
            className={navItemClass(route.kind === 'favorites')}
            title={collapsed ? t('nav.favorites') : undefined}
          >
            <Star className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>{t('nav.favorites')}</span>}
          </button>
        </div>

        <div className="pt-1 space-y-1">
          {!collapsed && (
            <div className="px-2.5 pb-1 font-mono-jk text-[10px] font-bold tracking-wider uppercase text-[var(--ink-muted)]">
              {t('nav.toolsHeading')}
            </div>
          )}
          {CATEGORY_METAS.map((meta) => renderCategoryRow(meta.id, meta.accentVar))}
        </div>
      </nav>

      {/* Sticky Liquid Glass Footer */}
      <div className="p-3 space-y-1 shrink-0 border-t border-purple-400/20 bg-purple-950/15">
        <a
          href="https://github.com/mikey2707/uta"
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-extrabold rounded-xl bg-gradient-to-r from-violet-600/85 via-purple-600/85 to-fuchsia-600/85 hover:brightness-110 text-white border border-white/20 shadow-md shadow-purple-900/30 transition-all"
          title="GitHub Repository (mikey2707/uta)"
        >
          <Code2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="truncate">GitHub · mikey2707/uta</span>}
        </a>

        <button
          type="button"
          onClick={() => navigateAndClose('/contact/')}
          className={navItemClass(route.kind === 'contact')}
          title={collapsed ? t('nav.contact') : undefined}
        >
          <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="text-xs">{t('nav.contact')}</span>}
        </button>

        <button
          type="button"
          onClick={() => navigateAndClose('/privacy/')}
          className={navItemClass(route.kind === 'privacy')}
          title={collapsed ? t('nav.privacy') : undefined}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="text-xs">{t('nav.privacy')}</span>}
        </button>

        <button
          type="button"
          onClick={() => navigateAndClose('/settings/')}
          className={navItemClass(route.kind === 'settings')}
          title={collapsed ? t('nav.settings') : undefined}
        >
          <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!collapsed && <span className="text-xs">{t('nav.settings')}</span>}
        </button>
      </div>
    </aside>
  );
}
