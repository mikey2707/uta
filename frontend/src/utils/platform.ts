/**
 * Detect whether the user is on macOS / iOS so keyboard shortcut hints
 * display ⌘ on Apple platforms and Ctrl on Windows / Linux.
 */
export function isMacOS(
  nav: { platform?: string; userAgent?: string; userAgentData?: { platform?: string } } | undefined =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { userAgentData?: { platform?: string } })
      : undefined
): boolean {
  if (!nav) return false;
  const raw = (nav.userAgentData?.platform || nav.platform || nav.userAgent || '').toLowerCase();
  return /mac|iphone|ipad|ipod/.test(raw);
}

export function getModifierKeyLabel(
  nav?: { platform?: string; userAgent?: string; userAgentData?: { platform?: string } }
): '⌘' | 'Ctrl' {
  return isMacOS(nav) ? '⌘' : 'Ctrl';
}
