import { decodeHtmlEntities } from './html-decoder.js';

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
}

export interface MotionProfile {
  has3D: boolean;
  hasAnimations: boolean;
  signals: string[];
  inferredSceneType: 'webgl-mesh' | 'spline-embed' | 'css-3d-cards' | 'ambient-motion';
  detectedLibraries: string[];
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

  // 8. Detect 3D / Canvas / Motion cues across HTML, scripts, stylesheets, and inline styles
  const motionCues: string[] = [];
  const detectedLibraries: string[] = [];
  const lowerRaw = rawHtml.toLowerCase();

  if (lowerRaw.includes('<canvas') || lowerRaw.includes('webgl') || lowerRaw.includes('getcontext("webgl') || lowerRaw.includes("getcontext('webgl")) {
    motionCues.push('WebGL/Canvas');
  }
  if (lowerRaw.includes('three') || lowerRaw.includes('@react-three') || lowerRaw.includes('three.min.js')) {
    motionCues.push('Three.js');
    detectedLibraries.push('three');
  }
  if (lowerRaw.includes('spline') || lowerRaw.includes('@splinetool')) {
    motionCues.push('Spline 3D');
    detectedLibraries.push('@splinetool/react-spline');
  }
  if (lowerRaw.includes('babylon')) {
    motionCues.push('Babylon.js');
    detectedLibraries.push('@babylonjs/core');
  }
  if (lowerRaw.includes('framer-motion') || lowerRaw.includes('data-framer')) {
    motionCues.push('Framer Motion');
    detectedLibraries.push('framer-motion');
  }
  if (lowerRaw.includes('gsap') || lowerRaw.includes('scrolltrigger')) {
    motionCues.push('GSAP');
    detectedLibraries.push('gsap');
  }
  if (lowerRaw.includes('lottie')) {
    motionCues.push('Lottie');
    detectedLibraries.push('lottie-web');
  }
  if (lowerRaw.includes('lenis') || lowerRaw.includes('data-aos')) {
    motionCues.push('Scroll Motion');
  }
  if (/@keyframes\s+/i.test(rawHtml) || /preserve-3d|perspective\(/i.test(rawHtml)) {
    motionCues.push('CSS 3D / Keyframes');
  }
  if (/<animate(?:Transform|Motion)?\b/i.test(rawHtml)) {
    motionCues.push('SVG Motion');
  }

  const has3D = motionCues.some((c) => ['WebGL/Canvas', 'Three.js', 'Spline 3D', 'Babylon.js', 'CSS 3D / Keyframes'].includes(c));
  const hasAnimations = motionCues.length > 0 || /transition-|animate-/i.test(rawHtml);
  const inferredSceneType: MotionProfile['inferredSceneType'] = motionCues.includes('Spline 3D')
    ? 'spline-embed'
    : motionCues.includes('Three.js') || motionCues.includes('WebGL/Canvas')
    ? 'webgl-mesh'
    : motionCues.includes('CSS 3D / Keyframes')
    ? 'css-3d-cards'
    : 'ambient-motion';

  const motionProfile: MotionProfile = {
    has3D,
    hasAnimations,
    signals: motionCues.length > 0 ? motionCues : ['CSS Transitions'],
    inferredSceneType,
    detectedLibraries,
  };
  const hasInteractive3D = has3D;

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
  };
}
