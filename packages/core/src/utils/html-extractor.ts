import { decodeHtmlEntities } from './html-decoder.js';
import type {
  MotionCueSource,
  MotionDetectionCue,
  MotionProfile,
  MotionSceneType,
} from '../types/blueprint.js';

export interface ExtractedCardItem {
  title: string;
  description: string;
  image?: string;
  linkText?: string;
  linkHref?: string;
  tag?: string;
}

export type ExtractedSectionType =
  | 'hero'
  | 'services'
  | 'features'
  | 'products'
  | 'about'
  | 'testimonials'
  | 'stats'
  | 'pricing'
  | 'faq'
  | 'cta'
  | 'contact'
  | 'partners';

export interface ExtractedSection {
  id: string;
  heading: string;
  eyebrow?: string;
  body: string;
  type: ExtractedSectionType;
  items: ExtractedCardItem[];
  images: Array<{ url: string; alt: string }>;
  cta?: { text: string; href: string };
}

export interface ExtractedVisualTheme {
  isDark: boolean;
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  primary: string;
  primaryForeground: string;
  border: string;
  mutedForeground: string;
  fontSans: string;
}

export interface SubPageContent {
  path: string;
  name: string;
  title: string;
  description: string;
  sections: ExtractedSection[];
  ctaText: string;
  motionProfile: MotionProfile;
}

export interface PageContent {
  title: string;
  description: string;
  brand: string;
  logoUrl?: string;
  logoSvg?: string;
  headings: string[];
  navLinks: Array<{ text: string; href: string }>;
  hero: {
    heading: string;
    subheading: string;
    primaryCta: string;
    secondaryCta?: string;
    image?: { url: string; alt: string };
    badge?: string;
  };
  sections: ExtractedSection[];
  images: Array<{ url: string; alt: string }>;
  detectedFrameworks: string[];
  ctaText: string;
  footerLinks: Array<{ text: string; href: string }>;
  footerText: string;
  visualTheme?: ExtractedVisualTheme;
  hasInteractive3D?: boolean;
  motionCues?: string[];
  motionProfile?: MotionProfile;
  subPages?: Record<string, SubPageContent>;
}

interface MotionSource {
  kind: MotionCueSource;
  text: string;
}

interface MotionRule {
  pattern: RegExp;
  label: string;
  kind: MotionDetectionCue['kind'];
  library?: string;
  apis?: string[];
  sceneStructure?: string;
  animationStructure?: string;
}

function cleanText(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

function resolveUrl(rawUrl: string, baseUrl: string): string {
  const decoded = decodeHtmlEntities(rawUrl.trim());
  if (!decoded || decoded.startsWith('data:') || decoded.startsWith('javascript:')) return '';

  // Unwrap Next.js /_next/image?url=... proxy URLs to underlying asset URL
  if (decoded.includes('/_next/image')) {
    try {
      const parsed = new URL(decoded, baseUrl);
      const innerUrl = parsed.searchParams.get('url');
      if (innerUrl) {
        return resolveUrl(innerUrl, baseUrl);
      }
    } catch {}
  }

  try {
    return new URL(decoded, baseUrl).href;
  } catch {
    return decoded;
  }
}

function isNeutralHex(hex: string): boolean {
  const h = hex.replace('#', '').toLowerCase();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (full.length !== 6) return true;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // Low saturation => neutral grey/black/white
  return max - min < 22;
}

function hexBrightness(hex: string): number {
  const h = hex.replace('#', '').toLowerCase();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (full.length !== 6) return 128;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

function extractVisualTheme(rawHtml: string): ExtractedVisualTheme {
  // 1. Font family hint from Google Fonts or CSS font-family
  let fontSans = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const gfMatch = rawHtml.match(/fonts\.googleapis\.com\/css2?\?family=([A-Za-z0-9+_-]+)/i);
  if (gfMatch) {
    const family = gfMatch[1].replace(/\+/g, ' ').split(':')[0].trim();
    if (family) fontSans = `"${family}", Inter, system-ui, sans-serif`;
  } else {
    const ffMatch = rawHtml.match(/font-family:\s*['"]?([A-Za-z0-9\s-]+)['"]?/i);
    if (ffMatch && !ffMatch[1].toLowerCase().includes('inherit') && !ffMatch[1].toLowerCase().includes('monospace')) {
      fontSans = `"${ffMatch[1].trim()}", Inter, system-ui, sans-serif`;
    }
  }

  // 2. Theme color meta tag
  const themeColorMatch = rawHtml.match(/<meta[^>]*name=["']theme-color["'][^>]*content=["'](#[0-9a-fA-F]{3,6})["']/i);
  let accentCandidate = themeColorMatch ? themeColorMatch[1] : '';

  // 3. Collect <style> blocks + inline styles for color signals
  const styleBlocks = rawHtml.match(/<style[\s\S]*?<\/style>/gi)?.join(' ') || '';
  const colorSource = `${styleBlocks} ${rawHtml.slice(0, 25000)}`;

  // Check CSS vars --primary / --accent / --brand
  if (!accentCandidate || isNeutralHex(accentCandidate)) {
    const varMatch = colorSource.match(/--(?:primary|accent|brand|theme-color)\s*:\s*(#[0-9a-fA-F]{3,6})/i);
    if (varMatch && !isNeutralHex(varMatch[1])) {
      accentCandidate = varMatch[1];
    }
  }

  // Count non-neutral hex colors
  const hexCounts = new Map<string, number>();
  const hexRe = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
  let hm;
  while ((hm = hexRe.exec(colorSource)) !== null) {
    const hex = `#${hm[1].toLowerCase()}`;
    if (!isNeutralHex(hex)) {
      hexCounts.set(hex, (hexCounts.get(hex) || 0) + 1);
    }
  }

  if (!accentCandidate || isNeutralHex(accentCandidate)) {
    const sorted = Array.from(hexCounts.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted[0]) accentCandidate = sorted[0][0];
  }

  // Detect light vs dark background signal
  const bodyBgMatch = colorSource.match(/(?:body|html|:root)[^{]*\{[^}]*background(?:-color)?:\s*(#[0-9a-fA-F]{3,6}|white|black)/i);
  let isDark = true;
  if (bodyBgMatch) {
    const bgVal = bodyBgMatch[1].toLowerCase();
    if (bgVal === 'white' || (bgVal.startsWith('#') && hexBrightness(bgVal) > 160)) {
      isDark = false;
    }
  } else if (/<body[^>]*class=["'][^"']*bg-(?:white|slate-50|zinc-50|gray-50|neutral-50)/i.test(rawHtml)) {
    isDark = false;
  }

  const primary = accentCandidate && !isNeutralHex(accentCandidate)
    ? accentCandidate
    : isDark
    ? '#3b82f6'
    : '#2563eb';
  const primaryForeground = hexBrightness(primary) > 165 ? '#09090b' : '#ffffff';

  if (!isDark) {
    return {
      isDark: false,
      background: '#fafafa',
      foreground: '#0f172a',
      card: '#ffffff',
      cardForeground: '#0f172a',
      primary,
      primaryForeground,
      border: '#e2e8f0',
      mutedForeground: '#475569',
      fontSans,
    };
  }

  return {
    isDark: true,
    background: '#09090b',
    foreground: '#f4f4f5',
    card: '#111113',
    cardForeground: '#f4f4f5',
    primary,
    primaryForeground,
    border: '#27272a',
    mutedForeground: '#a1a1aa',
    fontSans,
  };
}

/**
 * Extract balanced top-level blocks for a given tag (e.g. "section", "header", "footer").
 */
function extractBalancedTagBlocks(html: string, tagName: string, maxBlocks = 16): Array<{ attrs: string; inner: string }> {
  const results: Array<{ attrs: string; inner: string }> = [];
  const openRe = new RegExp(`<${tagName}(\\s[^>]*)?>`, 'gi');
  const closeTag = `</${tagName}>`;
  const openPrefix = `<${tagName}`;

  let searchIdx = 0;
  while (results.length < maxBlocks) {
    openRe.lastIndex = searchIdx;
    const match = openRe.exec(html);
    if (!match) break;

    const startTagEnd = match.index + match[0].length;
    let depth = 1;
    let cursor = startTagEnd;

    while (depth > 0 && cursor < html.length) {
      const nextOpen = html.toLowerCase().indexOf(openPrefix, cursor);
      const nextClose = html.toLowerCase().indexOf(closeTag, cursor);

      if (nextClose === -1) break;

      if (nextOpen !== -1 && nextOpen < nextClose) {
        const charAfter = html[nextOpen + openPrefix.length];
        if (charAfter === '>' || charAfter === ' ' || charAfter === '\n' || charAfter === '\t' || charAfter === '/') {
          depth++;
        }
        cursor = nextOpen + openPrefix.length;
      } else {
        depth--;
        if (depth === 0) {
          results.push({
            attrs: match[1] || '',
            inner: html.slice(startTagEnd, nextClose),
          });
          searchIdx = nextClose + closeTag.length;
          break;
        }
        cursor = nextClose + closeTag.length;
      }
    }

    if (depth > 0) searchIdx = startTagEnd;
  }

  return results;
}

function extractImagesFromHtml(fragment: string, baseUrl: string, limit = 8): Array<{ url: string; alt: string }> {
  const images: Array<{ url: string; alt: string }> = [];
  const seen = new Set<string>();
  const imgRegex = /<img[^>]+(?:src|data-src|srcset)=["']([^"']+)["'][^>]*>/gi;
  let match;

  while ((match = imgRegex.exec(fragment)) !== null && images.length < limit) {
    const rawCandidate = match[1].split(',')[0].trim().split(/\s+/)[0];
    const resolved = resolveUrl(rawCandidate, baseUrl);
    if (!resolved || seen.has(resolved)) continue;
    if (resolved.includes('1x1') || resolved.includes('pixel')) continue;
    seen.add(resolved);
    const altMatch = match[0].match(/alt=["']([^"']*)["']/i);
    images.push({
      url: resolved,
      alt: altMatch ? decodeHtmlEntities(altMatch[1].trim()) : '',
    });
  }

  return images;
}

function extractLinksFromHtml(fragment: string, baseUrl: string, limit = 12): Array<{ text: string; href: string }> {
  const links: Array<{ text: string; href: string }> = [];
  const seen = new Set<string>();
  const aRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = aRegex.exec(fragment)) !== null && links.length < limit) {
    const rawHref = match[1].trim();
    const text = cleanText(match[2]);
    if (!text || text.length < 2 || text.length > 50) continue;
    if (rawHref.startsWith('javascript:') || rawHref === '#') continue;

    const key = `${text.toLowerCase()}::${rawHref}`;
    if (seen.has(key)) continue;
    seen.add(key);

    links.push({
      text,
      href: rawHref.startsWith('#') || rawHref.startsWith('/') ? rawHref : resolveUrl(rawHref, baseUrl) || rawHref,
    });
  }

  return links;
}

function classifySectionType(heading: string, attrs: string, body: string, index: number): ExtractedSectionType {
  const combined = `${heading} ${attrs} ${body.slice(0, 120)}`.toLowerCase();
  if (index === 0 && (combined.includes('hero') || combined.includes('banner') || /<h1[\s>]/i.test(attrs))) {
    return 'hero';
  }
  if (/\b(service|services|capability|capabilities|solution|solutions|what we do|offerings)\b/.test(combined)) return 'services';
  if (/\b(product|products|platform|suite|tools|modules|built in-house)\b/.test(combined)) return 'products';
  if (/\b(testimonial|testimonials|review|reviews|client|clients|trusted by|case stud|stories)\b/.test(combined)) return 'testimonials';
  if (/\b(partner|partners|logo|logos|brands|trusted)\b/.test(combined)) return 'partners';
  if (/\b(stat|stats|metric|metrics|number|numbers|impact|results)\b/.test(combined)) return 'stats';
  if (/\b(pricing|plan|plans|tier|tiers|subscription)\b/.test(combined)) return 'pricing';
  if (/\b(faq|frequently asked|questions|q&a)\b/.test(combined)) return 'faq';
  if (/\b(contact|get in touch|reach out|schedule|book a call|consultation)\b/.test(combined)) return 'contact';
  if (/\b(about|who we are|our story|mission|team|company|insights|blog)\b/.test(combined)) return 'about';
  if (/\b(ready to|get started|start building|try it|let's build|cta)\b/.test(combined)) return 'cta';
  return 'features';
}

function extractSectionItems(sectionHtml: string, baseUrl: string, sectionHeading: string): ExtractedCardItem[] {
  const items: ExtractedCardItem[] = [];
  const seenTitles = new Set<string>();

  // Strategy A: <article> blocks inside the section (richest: carries image + link + heading + body)
  const articles = extractBalancedTagBlocks(sectionHtml, 'article', 6);
  for (const art of articles) {
    const hMatch = art.inner.match(/<h[2-5][^>]*>([\s\S]*?)<\/h[2-5]>/i);
    const pMatch = art.inner.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const artImgs = extractImagesFromHtml(art.inner, baseUrl, 1);
    const artLinks = extractLinksFromHtml(art.inner, baseUrl, 1);
    const title = hMatch ? cleanText(hMatch[1]) : cleanText(art.inner).slice(0, 50);
    const desc = pMatch ? cleanText(pMatch[1]) : cleanText(art.inner).slice(0, 160);
    if (title && title !== sectionHeading && !seenTitles.has(title)) {
      seenTitles.add(title);
      items.push({
        title,
        description: desc,
        image: artImgs[0]?.url,
        linkText: artLinks[0]?.text,
        linkHref: artLinks[0]?.href,
      });
    }
  }

  // Strategy B: Subheadings (h3 / h4) paired with following <p> text
  if (items.length < 2) {
    const cardPairRegex = /<(?:h3|h4)[^>]*>([\s\S]*?)<\/(?:h3|h4)>\s*(?:<[^>]+>\s*)*<p[^>]*>([\s\S]*?)<\/p>/gi;
    let pairMatch;
    while ((pairMatch = cardPairRegex.exec(sectionHtml)) !== null && items.length < 6) {
      const title = cleanText(pairMatch[1]);
      const desc = cleanText(pairMatch[2]);
      if (title && title.length > 2 && title.length < 100 && title !== sectionHeading && !seenTitles.has(title)) {
        seenTitles.add(title);
        // Look in the surrounding 500 chars for a card link or image
        const windowStart = Math.max(0, pairMatch.index - 350);
        const windowEnd = Math.min(sectionHtml.length, pairMatch.index + pairMatch[0].length + 250);
        const localSlice = sectionHtml.slice(windowStart, windowEnd);
        const localImgs = extractImagesFromHtml(localSlice, baseUrl, 1);
        const localLinks = extractLinksFromHtml(localSlice, baseUrl, 1);

        items.push({
          title,
          description: desc.slice(0, 180) || 'Module capability.',
          image: localImgs[0]?.url,
          linkText: localLinks[0]?.text,
          linkHref: localLinks[0]?.href,
        });
      }
    }
  }

  // Strategy C: <li> items if still < 2 items
  if (items.length < 2) {
    const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let liMatch;
    while ((liMatch = liRegex.exec(sectionHtml)) !== null && items.length < 6) {
      const text = cleanText(liMatch[1]);
      if (text && text.length > 12 && text.length < 220 && !seenTitles.has(text)) {
        const splitIdx = text.search(/[:–—-]\s/);
        const title = splitIdx > 3 && splitIdx < 50 ? text.slice(0, splitIdx).trim() : text.slice(0, 48);
        const description = splitIdx > 3 && splitIdx < 50 ? text.slice(splitIdx + 2).trim() : text;
        if (!seenTitles.has(title)) {
          seenTitles.add(title);
          items.push({ title, description: description.slice(0, 180) });
        }
      }
    }
  }

  return items;
}

function extractHeadingChunks(bodyHtml: string): Array<{ attrs: string; inner: string }> {
  const chunks: Array<{ attrs: string; inner: string }> = [];
  const h2Regex = /<h2([^>]*)>([\s\S]*?)<\/h2>/gi;
  const matches: Array<{ index: number; fullMatch: string }> = [];

  let m;
  while ((m = h2Regex.exec(bodyHtml)) !== null && matches.length < 12) {
    matches.push({ index: m.index, fullMatch: m[0] });
  }

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : Math.min(bodyHtml.length, start + 6000);
    chunks.push({ attrs: '', inner: bodyHtml.slice(start, end) });
  }

  return chunks;
}

function collectMotionSources(rawHtml: string): MotionSource[] {
  const sources: MotionSource[] = [];
  const scriptTags = Array.from(rawHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>|<script\b([^>]*)\/?>/gi));
  const styleTags = Array.from(rawHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi));
  const stylesheetUrls: string[] = [];
  const scriptUrls: string[] = [];
  const assetUrls: string[] = [];

  for (const match of scriptTags) {
    const attributes = match[1] || match[3] || '';
    const src = attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (src) scriptUrls.push(src);
    if (match[2]) sources.push({ kind: 'script', text: match[2] });
  }

  for (const match of Array.from(rawHtml.matchAll(/<link\b[^>]*>/gi))) {
    const tag = match[0];
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    if (/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(tag)) stylesheetUrls.push(href);
    else if (/\.(?:js|mjs|cjs)(?:[?#]|$)/i.test(href)) scriptUrls.push(href);
    else assetUrls.push(href);
  }

  for (const match of styleTags) {
    if (match[1]) sources.push({ kind: 'stylesheet', text: match[1] });
  }

  const inlineStyles = Array.from(rawHtml.matchAll(/\bstyle\s*=\s*["']([^"']*)["']/gi), (match) => match[1]);
  if (inlineStyles.length > 0) sources.push({ kind: 'inline-style', text: inlineStyles.join('\n') });
  if (stylesheetUrls.length > 0) sources.push({ kind: 'stylesheet', text: stylesheetUrls.join('\n') });
  if (scriptUrls.length > 0) sources.push({ kind: 'script', text: scriptUrls.join('\n') });

  const assetReferences = Array.from(
    rawHtml.matchAll(/\b(?:src|href|data-src|data-spline-url|poster)\s*=\s*["']([^"']+)["']/gi),
    (match) => match[1]
  );
  if (assetReferences.length > 0 || assetUrls.length > 0) {
    sources.push({ kind: 'asset', text: [...assetReferences, ...assetUrls].join('\n') });
  }

  const htmlMarkers = Array.from(rawHtml.matchAll(/<[^>]+>/g), (match) => match[0]);
  if (htmlMarkers.length > 0) sources.push({ kind: 'html', text: htmlMarkers.join('\n') });

  return sources;
}

function extractMotionProfile(rawHtml: string, pageUrl: string): MotionProfile {
  const cues: MotionDetectionCue[] = [];
  const detectedLibraries = new Set<string>();
  const detectedApis = new Set<string>();
  const sceneStructure = new Set<string>();
  const animationStructure = new Set<string>();

  const rules: MotionRule[] = [
    {
      pattern: /(?:\bTHREE\.(?:Scene|WebGLRenderer|Mesh|PerspectiveCamera)|(?:from|import|require)\s*["']three["']|three(?:\.min|\.module)?\.js)/i,
      label: 'Three.js',
      kind: '3d',
      library: 'three',
      apis: ['THREE.Scene', 'THREE.WebGLRenderer', 'THREE.Mesh'],
      sceneStructure: 'Three.js scene, camera, renderer, and mesh graph',
    },
    {
      pattern: /@react-three\/(?:fiber|drei)|\buseFrame\b/i,
      label: 'React Three Fiber',
      kind: '3d',
      library: '@react-three/fiber',
      apis: ['Canvas', 'useFrame'],
      sceneStructure: 'React Three Fiber canvas and declarative scene graph',
    },
    {
      pattern: /@splinetool|spline(?:\.design|code|viewer)|<spline-viewer\b|data-spline/i,
      label: 'Spline 3D',
      kind: '3d',
      library: '@splinetool/react-spline',
      apis: ['Spline'],
      sceneStructure: 'Embedded Spline scene',
    },
    {
      pattern: /@babylonjs|BABYLON\.(?:Engine|Scene|Mesh|WebGPUEngine)/i,
      label: 'Babylon.js',
      kind: '3d',
      library: '@babylonjs/core',
      apis: ['BABYLON.Engine', 'BABYLON.Scene'],
      sceneStructure: 'Babylon.js engine, scene, and mesh graph',
    },
    {
      pattern: /getContext\s*\(\s*["'](?:webgl2?|experimental-webgl)["']|WebGL(?:2)?RenderingContext/i,
      label: 'WebGL API',
      kind: '3d',
      apis: ['WebGLRenderingContext'],
      sceneStructure: 'WebGL rendering context',
    },
    {
      pattern: /navigator\.gpu|GPUCanvasContext|WebGPU/i,
      label: 'WebGPU API',
      kind: '3d',
      apis: ['WebGPU'],
      sceneStructure: 'WebGPU rendering context',
    },
    {
      pattern: /<model-viewer\b|\.gltf?(?:[?#"' ]|$)|\.glb(?:[?#"' ]|$)|\.usdz(?:[?#"' ]|$)/i,
      label: '3D model asset',
      kind: '3d',
      apis: ['model-viewer'],
      sceneStructure: '3D model asset or model-viewer element',
    },
    {
      pattern: /perspective\s*[:(]|transform-style\s*:\s*preserve-3d|rotate[XY]\s*\(|translateZ\s*\(/i,
      label: 'CSS 3D transforms',
      kind: '3d',
      apis: ['CSS perspective', 'transform-style: preserve-3d'],
      sceneStructure: 'CSS perspective and 3D-transformed elements',
    },
    {
      pattern: /(?:@(?:-webkit-)?keyframes|animation(?:-name|-duration|-timing-function)?\s*:|\banimate__[\w-]+)/i,
      label: 'CSS keyframes',
      kind: 'animation',
      apis: ['CSS @keyframes', 'CSS animation'],
      animationStructure: 'CSS keyframe-driven animation',
    },
    {
      pattern: /(?:transition(?:-property|-duration|-timing-function)?\s*:|\btransition-(?:all|colors|opacity|transform|[0-9]+)\b|\banimate-[\w-]+)/i,
      label: 'CSS transitions',
      kind: 'animation',
      apis: ['CSS transition'],
      animationStructure: 'CSS transition-based interaction',
    },
    {
      pattern: /framer-motion|motion\/react|<motion\.|data-framer/i,
      label: 'Framer Motion',
      kind: 'animation',
      library: 'framer-motion',
      apis: ['motion components', 'useAnimation'],
      animationStructure: 'Declarative component motion',
    },
    {
      pattern: /\bgsap\b|ScrollTrigger/i,
      label: 'GSAP',
      kind: 'animation',
      library: 'gsap',
      apis: ['gsap', 'ScrollTrigger'],
      animationStructure: 'Timeline-based JavaScript animation',
    },
    {
      pattern: /\blottie(?:-web)?\b|lottie-player/i,
      label: 'Lottie',
      kind: 'animation',
      library: 'lottie-web',
      apis: ['lottie.loadAnimation'],
      animationStructure: 'JSON/vector animation playback',
    },
    {
      pattern: /\b(?:lenis|locomotive-scroll|data-aos|data-w-id|w-mod-ix|scroll-timeline|view-timeline)\b|IntersectionObserver/i,
      label: 'Scroll motion',
      kind: 'animation',
      library: 'scroll-triggered motion',
      apis: ['IntersectionObserver', 'CSS scroll/view timeline'],
      animationStructure: 'Scroll-triggered or scroll-linked animation',
    },
    {
      pattern: /\brequestAnimationFrame\s*\(/i,
      label: 'Frame-loop animation',
      kind: 'animation',
      apis: ['requestAnimationFrame'],
      animationStructure: 'JavaScript requestAnimationFrame loop',
    },
    {
      pattern: /<animate(?:Transform|Motion)?\b/i,
      label: 'SVG animation',
      kind: 'animation',
      apis: ['SVG animate', 'SVG animateTransform'],
      animationStructure: 'Inline SVG animation',
    },
  ];

  for (const source of collectMotionSources(rawHtml)) {
    for (const rule of rules) {
      const match = rule.pattern.exec(source.text);
      if (!match) continue;
      cues.push({
        label: rule.label,
        kind: rule.kind,
        source: source.kind,
        evidence: match[0].slice(0, 100),
        pageUrl,
      });
      if (rule.library) detectedLibraries.add(rule.library);
      rule.apis?.forEach((api) => detectedApis.add(api));
      if (rule.sceneStructure) sceneStructure.add(rule.sceneStructure);
      if (rule.animationStructure) animationStructure.add(rule.animationStructure);
    }
  }

  if (/<canvas\b/i.test(rawHtml)) {
    cues.push({ label: 'Canvas element', kind: 'rendering', source: 'canvas', evidence: '<canvas', pageUrl });
    detectedApis.add('HTMLCanvasElement');
    sceneStructure.add('Canvas rendering surface');
  }
  if (/<svg\b/i.test(rawHtml)) {
    cues.push({ label: 'Inline SVG', kind: 'rendering', source: 'svg', evidence: '<svg', pageUrl });
    sceneStructure.add('Inline SVG artwork');
  }

  const uniqueCues = cues.filter(
    (cue, index) => cues.findIndex((other) =>
      other.label === cue.label && other.source === cue.source && other.evidence === cue.evidence
    ) === index
  );
  const has3D = uniqueCues.some((cue) => cue.kind === '3d');
  const hasAnimations = uniqueCues.some((cue) => cue.kind === 'animation');
  const inferredSceneType: MotionSceneType = uniqueCues.some((cue) => cue.label === 'Spline 3D')
    ? 'spline-embed'
    : uniqueCues.some((cue) => ['Three.js', 'React Three Fiber', 'Babylon.js', 'WebGL API', 'WebGPU API', '3D model asset'].includes(cue.label))
    ? 'webgl-mesh'
    : uniqueCues.some((cue) => cue.label === 'CSS 3D transforms')
    ? 'css-3d-cards'
    : hasAnimations
    ? 'ambient-motion'
    : 'none';

  return {
    has3D,
    hasAnimations,
    foundOnTarget: has3D || hasAnimations,
    foundOnCrawledPages: false,
    signals: Array.from(new Set(uniqueCues.map((cue) => cue.label))),
    detectedCues: uniqueCues,
    detectedLibraries: Array.from(detectedLibraries),
    detectedApis: Array.from(detectedApis),
    inferredSceneType,
    inferredSceneStructure: Array.from(sceneStructure),
    inferredAnimationStructure: Array.from(animationStructure),
    pagesScanned: [pageUrl],
  };
}

export function aggregateMotionProfiles(
  primaryProfile: MotionProfile,
  subpageProfiles: MotionProfile[]
): MotionProfile {
  const profiles = [primaryProfile, ...subpageProfiles];
  const detectedCues = profiles.flatMap((profile) => profile.detectedCues).filter(
    (cue, index, allCues) => allCues.findIndex((other) =>
      other.label === cue.label && other.source === cue.source && other.evidence === cue.evidence && other.pageUrl === cue.pageUrl
    ) === index
  );
  const has3D = profiles.some((profile) => profile.has3D);
  const hasAnimations = profiles.some((profile) => profile.hasAnimations);
  const sceneType: MotionSceneType = profiles.some((profile) => profile.inferredSceneType === 'spline-embed')
    ? 'spline-embed'
    : profiles.some((profile) => profile.inferredSceneType === 'webgl-mesh')
    ? 'webgl-mesh'
    : profiles.some((profile) => profile.inferredSceneType === 'css-3d-cards')
    ? 'css-3d-cards'
    : hasAnimations
    ? 'ambient-motion'
    : 'none';

  return {
    has3D,
    hasAnimations,
    foundOnTarget: primaryProfile.has3D || primaryProfile.hasAnimations,
    foundOnCrawledPages: subpageProfiles.some((profile) => profile.has3D || profile.hasAnimations),
    signals: Array.from(new Set(detectedCues.map((cue) => cue.label))),
    detectedCues,
    detectedLibraries: Array.from(new Set(profiles.flatMap((profile) => profile.detectedLibraries))),
    detectedApis: Array.from(new Set(profiles.flatMap((profile) => profile.detectedApis))),
    inferredSceneType: sceneType,
    inferredSceneStructure: Array.from(new Set(profiles.flatMap((profile) => profile.inferredSceneStructure))),
    inferredAnimationStructure: Array.from(new Set(profiles.flatMap((profile) => profile.inferredAnimationStructure))),
    pagesScanned: Array.from(new Set(profiles.flatMap((profile) => profile.pagesScanned))),
  };
}

export function extractRichPageContent(rawHtml: string, normalizedTarget: string): PageContent {
  const visualTheme = extractVisualTheme(rawHtml);

  const html = rawHtml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '');

  const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
  const ogTitleMatch =
    rawHtml.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i) ||
    rawHtml.match(/<meta[^>]*content=["']([^"']*)["'][^>]*property=["']og:title["']/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].trim())
    : ogTitleMatch
    ? decodeHtmlEntities(ogTitleMatch[1].trim())
    : new URL(normalizedTarget).hostname;

  const metaDescMatch =
    rawHtml.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) ||
    rawHtml.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i) ||
    rawHtml.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i);
  const description = metaDescMatch
    ? decodeHtmlEntities(metaDescMatch[1].trim())
    : `Reverse-engineered architecture and layout from ${normalizedTarget}.`;

  let hostname = 'site';
  try {
    hostname = new URL(normalizedTarget).hostname.replace(/^www\./, '').split('.')[0];
  } catch {}
  const brand = title.split(/[|–—\-,]/)[0].trim() || hostname.toUpperCase();

  const headings: string[] = [];
  const hRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hMatch;
  while ((hMatch = hRegex.exec(html)) !== null && headings.length < 16) {
    const t = cleanText(hMatch[1]);
    if (t && t.length > 2 && t.length < 160 && !headings.includes(t)) {
      headings.push(t);
    }
  }

  const headerBlocks = extractBalancedTagBlocks(html, 'header', 2);
  const navBlocks = headerBlocks.length > 0 ? headerBlocks : extractBalancedTagBlocks(html, 'nav', 2);
  const navHtml = navBlocks.map((b) => b.inner).join(' ');
  const navLinks = extractLinksFromHtml(navHtml, normalizedTarget, 8).filter((l) => l.text.length < 32);
  const headerImages = extractImagesFromHtml(navHtml, normalizedTarget, 2);
  const logoUrl = headerImages[0]?.url;

  // Extract inline SVG brand logo from header if no raster logo or as primary mark
  let logoSvg: string | undefined;
  const headerSvgMatch = navHtml.match(/<svg[^>]*>[\s\S]{10,4000}?<\/svg>/i);
  if (headerSvgMatch && !/<script/i.test(headerSvgMatch[0])) {
    logoSvg = headerSvgMatch[0]
      .replace(/\s(width|height)=["'][^"']*["']/gi, '')
      .replace(/<svg/i, '<svg class="h-6 w-auto"');
  }

  const footerBlocks = extractBalancedTagBlocks(html, 'footer', 2);
  const footerHtml = footerBlocks.map((b) => b.inner).join(' ');
  const footerLinks = extractLinksFromHtml(footerHtml, normalizedTarget, 12);
  const footerRawText = cleanText(footerHtml);
  const footerText = footerRawText.slice(0, 140) || `${brand} — All rights reserved`;

  const allImages = extractImagesFromHtml(html, normalizedTarget, 12);

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const heroHeading = h1Match ? cleanText(h1Match[1]) : headings[0] || title;

  let heroSubheading = description;
  let primaryCta = 'Get Started';
  let secondaryCta: string | undefined;
  let heroImage = allImages.find((img) => img.url !== logoUrl) || allImages[0];

  const mainBlocks = extractBalancedTagBlocks(html, 'main', 1);
  const bodyContent =
    mainBlocks[0]?.inner ||
    html.replace(/<header[\s\S]*?<\/header>/gi, '').replace(/<footer[\s\S]*?<\/footer>/gi, '');

  let rawSections = extractBalancedTagBlocks(bodyContent, 'section', 12);
  if (rawSections.length < 2) {
    const h2Chunks = extractHeadingChunks(bodyContent);
    if (h2Chunks.length > rawSections.length) {
      rawSections = h2Chunks;
    }
  }

  const sections: ExtractedSection[] = [];
  const seenSectionHeadings = new Set<string>();

  for (let i = 0; i < rawSections.length && sections.length < 10; i++) {
    const block = rawSections[i];
    const hMatch = block.inner.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const secHeading = hMatch ? cleanText(hMatch[1]) : '';

    const pTexts: string[] = [];
    const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
    let pMatch;
    while ((pMatch = pRegex.exec(block.inner)) !== null && pTexts.length < 3) {
      const pt = cleanText(pMatch[1]);
      if (pt && pt.length > 15) pTexts.push(pt);
    }

    const body = pTexts.join(' ').slice(0, 260) || cleanText(block.inner).slice(0, 240);
    const secImages = extractImagesFromHtml(block.inner, normalizedTarget, 4);
    const secLinks = extractLinksFromHtml(block.inner, normalizedTarget, 4);
    const items = extractSectionItems(block.inner, normalizedTarget, secHeading);
    const secType = classifySectionType(secHeading, block.attrs, body, i);

    if (i === 0 && (/<h1[\s>]/i.test(block.inner) || secType === 'hero')) {
      if (pTexts[0]) heroSubheading = pTexts[0].slice(0, 240);
      if (secLinks[0]) primaryCta = secLinks[0].text;
      if (secLinks[1]) secondaryCta = secLinks[1].text;
      if (secImages[0]) heroImage = secImages[0];
      continue;
    }

    if (!secHeading && body.length < 25 && items.length === 0) continue;
    const normalizedHeading = secHeading || body.slice(0, 55);
    if (seenSectionHeadings.has(normalizedHeading.toLowerCase())) continue;
    seenSectionHeadings.add(normalizedHeading.toLowerCase());

    sections.push({
      id: `sec-${sections.length + 1}`,
      heading: normalizedHeading,
      eyebrow: secType.toUpperCase(),
      body,
      type: secType,
      items,
      images: secImages,
      cta: secLinks[0],
    });
  }

  if (primaryCta === 'Get Started') {
    const ctaRegex = /<(?:button|a)[^>]*(?:class|id)=["'][^"']*(?:cta|btn|button|primary|start|contact|book|demo|try)[^"']*["'][^>]*>([\s\S]{3,40}?)<\/(?:button|a)>/i;
    const ctaMatch = ctaRegex.exec(bodyContent);
    if (ctaMatch) {
      const cleaned = cleanText(ctaMatch[1]);
      if (cleaned && cleaned.length >= 2 && cleaned.length <= 32) {
        primaryCta = cleaned;
      }
    }
  }

  const detectedFrameworks: string[] = [];
  if (rawHtml.includes('__next') || rawHtml.includes('_next/static')) detectedFrameworks.push('Next.js');
  if (rawHtml.includes('nuxt') || rawHtml.includes('__nuxt')) detectedFrameworks.push('Nuxt');
  if (rawHtml.includes('react') || rawHtml.includes('data-reactroot')) detectedFrameworks.push('React');
  if (rawHtml.includes('tailwindcss') || rawHtml.includes('tailwind')) detectedFrameworks.push('Tailwind CSS');
  if (rawHtml.includes('webflow')) detectedFrameworks.push('Webflow');
  if (rawHtml.includes('framer')) detectedFrameworks.push('Framer');
  if (rawHtml.includes('wp-content') || rawHtml.includes('wordpress')) detectedFrameworks.push('WordPress');
  if (rawHtml.includes('vue') || rawHtml.includes('data-v-')) detectedFrameworks.push('Vue');

  const motionProfile = extractMotionProfile(rawHtml, normalizedTarget);
  const hasInteractive3D = motionProfile.has3D;

  return {
    title,
    description,
    brand,
    logoUrl,
    logoSvg,
    headings,
    navLinks,
    hero: {
      heading: heroHeading,
      subheading: heroSubheading,
      primaryCta,
      secondaryCta,
      image: heroImage,
    },
    sections,
    images: allImages,
    detectedFrameworks: detectedFrameworks.length > 0 ? detectedFrameworks : ['Modern Web'],
    ctaText: primaryCta,
    footerLinks,
    footerText,
    visualTheme,
    hasInteractive3D,
    motionCues: motionProfile.signals,
    motionProfile,
  };
}

export function extractSubPageFromHtml(rawHtml: string, routePath: string, baseUrl: string, routeName: string): SubPageContent {
  const parsed = extractRichPageContent(rawHtml, baseUrl);
  return {
    path: routePath,
    name: routeName,
    title: parsed.hero.heading || parsed.title || routeName,
    description: parsed.hero.subheading || parsed.description,
    sections: parsed.sections,
    ctaText: parsed.ctaText || 'Get Started',
    motionProfile: parsed.motionProfile || extractMotionProfile(rawHtml, baseUrl),
  };
}
