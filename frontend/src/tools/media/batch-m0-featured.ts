import type { ToolDefinition } from '../../types/tool';

export const TOOLS: readonly ToolDefinition[] = [
  {
    slug: 'ai-background-remover',
    category: 'images',
    secondaryCategories: ['design'],
    milestone: 'UTA',
    accepts: {
      mimes: ['image/png', 'image/jpeg', 'image/webp'],
      extensions: ['.png', '.jpg', '.jpeg', '.webp'],
      kinds: ['png', 'jpeg', 'webp'],
      multiple: true
    },
    keywords: [
      'background remover',
      'remove bg',
      'remove background',
      'cutout',
      'transparent png',
      'birefnet',
      'alpha matting',
      'erase restore brush',
      'ai cutout'
    ],
    featured: true,
    load: () => import('../../features/background-remover/BackgroundRemover')
  },
  {
    slug: 'video-downloader',
    category: 'media',
    secondaryCategories: ['social', 'utilities'],
    milestone: 'UTA',
    keywords: [
      'video downloader',
      'youtube downloader',
      'yt-dlp',
      'download mp4',
      'download mp3',
      'tiktok',
      'vimeo',
      'media download'
    ],
    featured: true,
    load: () => import('../../features/video-downloader/VideoDownloader')
  },
  {
    slug: 'ffmpeg-audio-converter',
    category: 'media',
    secondaryCategories: ['files'],
    milestone: 'UTA',
    accepts: {
      mimes: ['audio/*', 'video/*'],
      extensions: ['.mp3', '.wav', '.aac', '.flac', '.ogg', '.m4a', '.mp4', '.mov', '.mkv', '.webm'],
      kinds: ['mp3', 'wav', 'ogg', 'flac', 'mp4', 'webm'],
      multiple: false
    },
    keywords: [
      'audio converter',
      'ffmpeg',
      'extract audio',
      'mp4 to mp3',
      'wav to mp3',
      'flac',
      'aac',
      'ogg',
      'm4a',
      'wasm'
    ],
    featured: true,
    load: () => import('../../features/audio-converter/AudioConverter')
  }
];

export default TOOLS;
