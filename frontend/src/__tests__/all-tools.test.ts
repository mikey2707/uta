import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  CATEGORY_METAS,
  getAllTools,
  getToolBySlug,
  getToolsByCategory,
  searchTools
} from '../tools/registry';
import { getToolMeta } from '../i18n';
import { getModifierKeyLabel, isMacOS } from '../utils/platform';
import { parseRoutePath } from '../utils/router';
import {
  consumePendingHandoff,
  createFileFromPastedText,
  detectFileType,
  matchToolsForFile,
  setPendingHandoff
} from '../state/file-handoff';

describe('OS-aware keyboard shortcut detection', () => {
  it('returns ⌘ on macOS and iOS platforms', () => {
    expect(isMacOS({ platform: 'MacIntel' })).toBe(true);
    expect(getModifierKeyLabel({ platform: 'MacIntel' })).toBe('⌘');
    expect(getModifierKeyLabel({ userAgentData: { platform: 'macOS' } })).toBe('⌘');
    expect(getModifierKeyLabel({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' })).toBe('⌘');
  });

  it('returns Ctrl on Windows and Linux platforms', () => {
    expect(isMacOS({ platform: 'Win32' })).toBe(false);
    expect(getModifierKeyLabel({ platform: 'Win32' })).toBe('Ctrl');
    expect(getModifierKeyLabel({ userAgentData: { platform: 'Windows' } })).toBe('Ctrl');
    expect(getModifierKeyLabel({ platform: 'Linux x86_64' })).toBe('Ctrl');
  });
});

describe('Router & cleaned routes', () => {
  it('parses home, category, tool, contact, privacy, settings routes', () => {
    expect(parseRoutePath('/')).toEqual({ kind: 'home', locale: 'en' });
    expect(parseRoutePath('/pdf/')).toEqual({ kind: 'category', category: 'pdf', locale: 'en' });
    expect(parseRoutePath('/tools/ai-background-remover/')).toEqual({
      kind: 'tool',
      slug: 'ai-background-remover',
      locale: 'en'
    });
    expect(parseRoutePath('/contact/')).toEqual({ kind: 'contact', locale: 'en' });
    expect(parseRoutePath('/privacy/')).toEqual({ kind: 'privacy', locale: 'en' });
    expect(parseRoutePath('/settings/')).toEqual({ kind: 'settings', locale: 'en' });
  });

  it('returns not-found for removed career/sponsors route', () => {
    expect(parseRoutePath('/career/').kind).toBe('not-found');
  });
});

describe('All 540+ registered tools integrity & module loading', () => {
  const allTools = getAllTools();
  const validCategories = new Set(CATEGORY_METAS.map((c) => c.id));

  it('registers over 500 tools across all 12 categories', () => {
    expect(allTools.length).toBeGreaterThan(500);
    for (const cat of CATEGORY_METAS) {
      expect(getToolsByCategory(cat.id).length).toBeGreaterThan(0);
    }
  });

  it('includes all 3 signature Unified Tools as featured entries', () => {
    for (const slug of ['ai-background-remover', 'video-downloader', 'ffmpeg-audio-converter']) {
      const tool = getToolBySlug(slug);
      expect(tool, `Missing signature tool: ${slug}`).toBeDefined();
      expect(tool?.featured).toBe(true);
      const meta = getToolMeta(slug);
      expect(meta.name.length).toBeGreaterThan(3);
      expect(meta.shortDesc.length).toBeGreaterThan(10);
    }
  });

  it('has valid category, keywords, and localized metadata for every single tool', () => {
    const seenSlugs = new Set<string>();
    for (const tool of allTools) {
      expect(tool.slug).toBeTruthy();
      expect(seenSlugs.has(tool.slug)).toBe(false);
      seenSlugs.add(tool.slug);
      expect(validCategories.has(tool.category)).toBe(true);
      expect(Array.isArray(tool.keywords)).toBe(true);
      expect(tool.keywords.length).toBeGreaterThan(0);
      const meta = getToolMeta(tool.slug);
      expect(meta.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('finds signature and core tools via search', () => {
    expect(searchTools('background remover').some((t) => t.slug === 'ai-background-remover')).toBe(true);
    expect(searchTools('youtube').some((t) => t.slug === 'video-downloader')).toBe(true);
    expect(searchTools('ffmpeg').some((t) => t.slug === 'ffmpeg-audio-converter')).toBe(true);
    expect(searchTools('merge pdf').length).toBeGreaterThan(0);
    expect(searchTools('json').length).toBeGreaterThan(0);
    expect(searchTools('qr').length).toBeGreaterThan(0);
  });

  it('resolves every single registered tool dynamic import cleanly', async () => {
    // Load every tool module in parallel batches to prove zero broken imports across all 540+ tools
    const batchSize = 25;
    let verifiedCount = 0;

    for (let i = 0; i < allTools.length; i += batchSize) {
      const slice = allTools.slice(i, i + batchSize);
      const loaded = await Promise.all(
        slice.map(async (tool) => {
          const mod = await tool.load();
          return { slug: tool.slug, component: mod?.default };
        })
      );
      for (const item of loaded) {
        expect(
          typeof item.component === 'function' || typeof item.component === 'object',
          `Tool "${item.slug}" did not export a valid React component`
        ).toBe(true);
        verifiedCount++;
      }
    }

    expect(verifiedCount).toBe(allTools.length);
  });
});

describe('Core client-side PDF processing sanity check', () => {
  it('creates and merges PDFs purely in memory without any server', async () => {
    const doc1 = await PDFDocument.create();
    doc1.addPage([400, 400]);
    const bytes1 = await doc1.save();

    const doc2 = await PDFDocument.create();
    doc2.addPage([400, 400]);
    doc2.addPage([400, 400]);
    const bytes2 = await doc2.save();

    const merged = await PDFDocument.create();
    for (const srcBytes of [bytes1, bytes2]) {
      const src = await PDFDocument.load(srcBytes);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    const mergedBytes = await merged.save();
    const loadedMerged = await PDFDocument.load(mergedBytes);
    expect(loadedMerged.getPageCount()).toBe(3);
  });
});

describe('Universal File Dropper detection, matching & handoff', () => {
  const allTools = getAllTools();

  it('detects PNG magic bytes and suggests AI Background Remover & image tools', async () => {
    const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const file = new File([pngMagic], 'photo.png', { type: 'image/png' });
    const detected = await detectFileType(file);
    expect(detected.kind).toBe('png');
    expect(detected.confidence).toBe('magic');

    const matches = matchToolsForFile(detected, allTools);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some((m) => m.slug === 'ai-background-remover')).toBe(true);
  });

  it('detects PDF magic bytes and suggests PDF tools', async () => {
    const pdfBytes = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj');
    const file = new File([pdfBytes], 'invoice.pdf', { type: 'application/pdf' });
    const detected = await detectFileType(file);
    expect(detected.kind).toBe('pdf');
    expect(detected.confidence).toBe('magic');

    const matches = matchToolsForFile(detected, allTools);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.some((m) => m.category === 'pdf')).toBe(true);
  });

  it('detects audio/video files and suggests FFmpeg Audio Converter', async () => {
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00]); // ID3 header
    const file = new File([mp3Bytes], 'track.mp3', { type: 'audio/mpeg' });
    const detected = await detectFileType(file);
    expect(detected.kind).toBe('mp3');

    const matches = matchToolsForFile(detected, allTools);
    expect(matches.some((m) => m.slug === 'ffmpeg-audio-converter')).toBe(true);
  });

  it('detects pasted JSON text and hands off cleanly to target tool', async () => {
    const { file } = createFileFromPastedText('{"hello": "world", "count": 42}');
    const detected = await detectFileType(file);
    expect(detected.kind).toBe('json');

    const matches = matchToolsForFile(detected, allTools);
    expect(matches.length).toBeGreaterThan(0);

    setPendingHandoff({
      file,
      source: 'paste',
      detected,
      targetSlug: matches[0].slug
    });
    const consumed = consumePendingHandoff(matches[0].slug);
    expect(consumed).not.toBeNull();
    expect(consumed?.file.name).toBe(file.name);
    // Second consume returns null (one-shot handoff)
    expect(consumePendingHandoff(matches[0].slug)).toBeNull();
  });
});
