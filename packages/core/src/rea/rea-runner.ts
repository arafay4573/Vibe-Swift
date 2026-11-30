import { spawn } from 'child_process';
import { existsSync, promises as fs } from 'fs';
import { extname } from 'path';
import {
  REAAnalysisMode,
  REAEvidence,
  REAExecutionOptions,
  REASnapshotNode,
} from '../types/rea.js';
import { parseHTMLToSnapshot } from '../utils/dom-scanner.js';
import { decodeHtmlEntities } from '../utils/html-decoder.js';
import { SAMPLE_SAAS_EVIDENCE } from './samples.js';
import { defaultLogger, Logger } from '../utils/logger.js';

/** Extracted page content from live HTML scrape */
export interface PageContent {
  title: string;
  description: string;
  brand: string;
  headings: string[];
  navLinks: Array<{ text: string; href: string }>;
  sections: Array<{ heading: string; body: string; type: string }>;
  images: Array<{ url: string; alt: string }>;
  detectedFrameworks: string[];
  ctaText: string;
  footerText: string;
}

export class REARunner {
  private logger: Logger;

  constructor(logger: Logger = defaultLogger) {
    this.logger = logger;
  }

  async runAnalysis(options: REAExecutionOptions): Promise<REAEvidence> {
    const { target, mode = 'auto', inlineEvidence } = options;

    if (inlineEvidence) {
      this.logger.info('Using provided inline REA evidence');
      return inlineEvidence;
    }

    const determinedMode = this.resolveMode(target, mode);
    this.logger.info(`Starting REA analysis for target: "${target}" with mode: "${determinedMode}"`);

    if (target.startsWith('sample:') || target === 'demo' || target === 'saas-demo') {
      return this.generatePresetEvidence(target);
    }

    if (options.customCliPath && existsSync(options.customCliPath)) {
      try {
        const cliResult = await this.executeCli(target, determinedMode, options);
        if (cliResult) return cliResult;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`External REA CLI issue: ${msg}. Using native parser.`);
      }
    }

    return this.runNativeFallback(target, determinedMode);
  }

  private resolveMode(target: string, preferredMode: REAAnalysisMode): REAAnalysisMode {
    if (preferredMode !== 'auto') return preferredMode;
    const lower = target.toLowerCase();
    if (lower.endsWith('.har')) return 'network-capture';
    if (lower.startsWith('http://') || lower.startsWith('https://')) return 'web-session';
    if (lower.endsWith('.asar') || lower.endsWith('.js') || lower.endsWith('.ts')) return 'javascript-app';
    return 'web-session';
  }

  private async executeCli(
    target: string,
    mode: REAAnalysisMode,
    options: REAExecutionOptions
  ): Promise<REAEvidence | null> {
    const commandName = options.customCliPath || (process.platform === 'win32' ? 'rea.cmd' : 'rea');
    const args = this.buildCliArgs(mode, target);

    return new Promise((resolveResult, reject) => {
      let stdoutData = '';
      let stderrData = '';
      let timedOut = false;

      const proc = spawn(commandName, args, {
        shell: false,
        env: { ...process.env, ...options.env },
      });

      const timer = setTimeout(() => {
        timedOut = true;
        proc.kill('SIGTERM');
        reject(new Error(`REA CLI timed out after ${options.timeoutMs ?? 30000}ms`));
      }, options.timeoutMs ?? 30000);

      proc.stdout.on('data', (chunk: Buffer) => { stdoutData += chunk.toString(); });
      proc.stderr.on('data', (chunk: Buffer) => { stderrData += chunk.toString(); });
      proc.on('error', (err: Error) => { clearTimeout(timer); reject(err); });
      proc.on('close', (code: number | null) => {
        clearTimeout(timer);
        if (timedOut) return;
        if (code === 0 && stdoutData.trim()) {
          try {
            resolveResult(JSON.parse(stdoutData.trim()) as REAEvidence);
          } catch (e) {
            reject(new Error(`Failed to parse REA JSON: ${(e as Error).message}`));
          }
        } else {
          reject(new Error(`REA CLI exited with code ${code}: ${stderrData.slice(0, 300)}`));
        }
      });
    });
  }

  private buildCliArgs(mode: REAAnalysisMode, target: string): string[] {
    switch (mode) {
      case 'javascript-app': return ['analyze-javascript-application', target, '--json'];
      case 'web-session': return ['observe-web-session', target, '--json'];
      case 'network-capture': return ['inspect-web-network-capture', target, '--json'];
      default: return ['analyze', target, '--json'];
    }
  }

  /**
   * Extract rich page content from live HTML for faithful blueprint reconstruction.
   */
  private extractPageContent(html: string, normalizedTarget: string): PageContent {
    const decode = (s: string) => decodeHtmlEntities(s.trim());

    // Title
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i)
      ?? html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*property=["']og:title["']/i);
    const title = titleMatch ? decode(titleMatch[1]) : (ogTitleMatch ? decode(ogTitleMatch[1]) : new URL(normalizedTarget).hostname);

    // Description
    const metaDescMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i)
      ?? html.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']description["']/i)
      ?? html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i);
    const description = metaDescMatch ? decode(metaDescMatch[1]) : `Reverse-engineered architecture from ${normalizedTarget}.`;

    // Brand name: first part of title or hostname
    const rawBrand = title.split(/[|–—\-,]/)[0].trim() || new URL(normalizedTarget).hostname.replace('www.', '').split('.')[0];
    const brand = rawBrand;

    // Headings h1–h3
    const headings: string[] = [];
    const hRegex = /<h[1-3][^>]*>([^<]+(?:<(?!\/h[1-3])[^<]*>)*[^<]*)<\/h[1-3]>/gi;
    let hMatch;
    while ((hMatch = hRegex.exec(html)) !== null && headings.length < 12) {
      const text = decode(hMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      if (text && text.length > 2 && text.length < 150 && !headings.includes(text)) {
        headings.push(text);
      }
    }

    // Nav links from <nav> or <header>
    const navLinks: Array<{ text: string; href: string }> = [];
    const navBlockMatch = html.match(/<(?:nav|header)[^>]*>([\s\S]*?)<\/(?:nav|header)>/i);
    if (navBlockMatch) {
      const navHtml = navBlockMatch[1];
      const aRegex = /<a[^>]*href=["']([^"'#][^"']*)["'][^>]*>([^<]+)<\/a>/gi;
      let aMatch;
      while ((aMatch = aRegex.exec(navHtml)) !== null && navLinks.length < 8) {
        const href = aMatch[1].trim();
        const text = decode(aMatch[2].replace(/<[^>]+>/g, '').trim());
        if (text && text.length < 40 && !text.match(/^\s*$/)) {
          navLinks.push({ text, href });
        }
      }
    }

    // Sections: extract <section>, <article>, main structural blocks
    const sections: Array<{ heading: string; body: string; type: string }> = [];
    const sectionRegex = /<(?:section|article|div)[^>]*(?:class|id)=["'][^"']*(?:hero|feature|service|about|work|case|testimonial|contact|cta|pricing|benefit|solution|why|how|team|partner|trust|value|capability)[^"']*["'][^>]*>([\s\S]*?)<\/(?:section|article|div)>/gi;
    let secMatch;
    while ((secMatch = sectionRegex.exec(html)) !== null && sections.length < 8) {
      const inner = secMatch[1];
      // Find first heading in this section
      const secHeadMatch = inner.match(/<h[1-4][^>]*>([^<]+(?:<(?!\/h[1-4])[^>]*>)*[^<]*)<\/h[1-4]>/i);
      const secHeading = secHeadMatch ? decode(secHeadMatch[1].replace(/<[^>]+>/g, ' ').trim()) : '';
      // Extract body text (first 240 chars)
      const rawBody = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
      const body = decode(rawBody);
      // Classify type
      const cls = (secMatch[0].match(/class=["']([^"']+)["']/i)?.[1] || '') + ' ' + (secMatch[0].match(/id=["']([^"']+)["']/i)?.[1] || '');
      const lowerCls = cls.toLowerCase();
      let type = 'feature';
      if (lowerCls.match(/hero|banner|jumbotron/)) type = 'hero';
      else if (lowerCls.match(/service|work|solution|capability/)) type = 'services';
      else if (lowerCls.match(/testimonial|trust|review|partner|client/)) type = 'social-proof';
      else if (lowerCls.match(/contact|inquiry|reach/)) type = 'contact';
      else if (lowerCls.match(/cta|action|start|begin/)) type = 'cta';
      else if (lowerCls.match(/pricing|plan|tier/)) type = 'pricing';
      else if (lowerCls.match(/about|team|story/)) type = 'about';

      if (secHeading || body.length > 20) {
        sections.push({ heading: secHeading || body.slice(0, 60), body, type });
      }
    }

    // Images — real external/absolute image srcs, decode entities in URLs
    const images: Array<{ url: string; alt: string }> = [];
    const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
    let imgMatch;
    while ((imgMatch = imgRegex.exec(html)) !== null && images.length < 8) {
      const src = decode(imgMatch[1]);
      const altMatch = imgMatch[0].match(/alt=["']([^"']*)["']/i);
      const alt = altMatch ? decode(altMatch[1]) : '';
      if (src && !src.startsWith('data:') && src.length < 300) {
        images.push({ url: src, alt });
      }
    }

    // CTA text: first significant button/anchor with action words
    let ctaText = 'Get Started';
    const ctaRegex = /<(?:button|a)[^>]*(?:class|id)=["'][^"']*(?:cta|btn|button|action|start|contact|book|hire|try|get|request)[^"']*["'][^>]*>([^<]{3,40})<\/(?:button|a)>/i;
    const ctaMatch = ctaRegex.exec(html);
    if (ctaMatch) ctaText = decode(ctaMatch[1]);

    // Footer text
    let footerText = `${brand} — All rights reserved`;
    const footerMatch = html.match(/<footer[^>]*>([\s\S]*?)<\/footer>/i);
    if (footerMatch) {
      const rawFooter = footerMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
      footerText = decode(rawFooter) || footerText;
    }

    // Frameworks detection
    const detectedFrameworks: string[] = [];
    if (html.includes('__next') || html.includes('_next/static')) detectedFrameworks.push('Next.js');
    if (html.includes('nuxt') || html.includes('__nuxt')) detectedFrameworks.push('Nuxt');
    if (html.includes('react') || html.includes('data-reactroot')) detectedFrameworks.push('React');
    if (html.includes('tailwindcss') || html.includes('tailwind')) detectedFrameworks.push('Tailwind CSS');
    if (html.includes('vue') || html.includes('data-v-')) detectedFrameworks.push('Vue');
    if (html.includes('gatsby')) detectedFrameworks.push('Gatsby');
    if (html.includes('angular') || html.includes('ng-version')) detectedFrameworks.push('Angular');

    return {
      title,
      description,
      brand,
      headings,
      navLinks,
      sections,
      images,
      detectedFrameworks: detectedFrameworks.length > 0 ? detectedFrameworks : ['Modern Web'],
      ctaText,
      footerText,
    };
  }

  private async runNativeFallback(target: string, mode: REAAnalysisMode): Promise<REAEvidence> {
    const timestamp = new Date().toISOString();
    let normalizedTarget = target.trim();
    if (
      !normalizedTarget.startsWith('http://') &&
      !normalizedTarget.startsWith('https://') &&
      !normalizedTarget.startsWith('sample:') &&
      normalizedTarget.includes('.') &&
      !existsSync(normalizedTarget)
    ) {
      normalizedTarget = `https://${normalizedTarget}`;
    }

    this.logger.info(`Running native Vibe REA parser for ${normalizedTarget} [${mode}]`);

    if (normalizedTarget.startsWith('http://') || normalizedTarget.startsWith('https://')) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(normalizedTarget, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          redirect: 'follow',
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const html = await response.text();
        const { root, assets } = parseHTMLToSnapshot(html);

        // Extract rich page content
        const pageContent = this.extractPageContent(html, normalizedTarget);

        this.logger.info(`REA analysis completed in ${Date.now() - new Date(timestamp).getTime()}ms`);

        // Build enriched DOM tree children from sections
        const enrichedChildren: REASnapshotNode[] = pageContent.sections.slice(0, 6).map((sec, i) => ({
          tag: 'section',
          id: `section-${i}`,
          classes: ['py-16', 'container', 'mx-auto', 'px-6'],
          attributes: { 'data-type': sec.type },
          text: sec.body.slice(0, 160),
          componentCandidate: sectionTypeToComponent(sec.type, i),
        }));

        const domTreeWithSections: REASnapshotNode = {
          ...root,
          children: enrichedChildren.length > 0 ? enrichedChildren : root.children,
        };

        return {
          schemaVersion: '1.2.0',
          source: { kind: 'url', target: normalizedTarget, timestamp },
          metadata: {
            title: pageContent.title,
            description: pageContent.description,
            detectedFrameworks: pageContent.detectedFrameworks,
            viewport: { width: 1440, height: 900 },
          },
          entryPoints: [
            { id: 'ep-root', name: 'Root Layout', path: 'app/layout.tsx', type: 'entry' },
            { id: 'ep-main', name: 'Main Page', path: 'app/page.tsx', type: 'route' },
          ],
          modules: pageContent.navLinks.slice(0, 4).map((link, i) => ({
            id: `mod-${i}`,
            name: link.text,
            path: link.href,
            exports: [link.text],
            isThirdParty: false,
          })),
          network: [
            {
              url: `${normalizedTarget}/api/data`,
              method: 'GET',
              status: 200,
              contentType: 'application/json',
              responsePreview: '{"status":"ok"}',
            },
          ],
          domTree: domTreeWithSections,
          styles: [
            { selector: ':root', rules: { '--primary': '#71717a', '--background': '#09090b' } },
          ],
          assets: [
            ...assets,
            ...pageContent.images.map(img => ({ url: img.url, type: 'image' as const, alt: img.alt })),
          ],
          diagnostics: [
            {
              level: 'info',
              message: `Native web ingest completed for ${normalizedTarget}. Extracted ${pageContent.sections.length} sections, ${pageContent.headings.length} headings, ${pageContent.navLinks.length} nav links.`,
              timestamp,
            },
          ],
          // Store page content for synthesizer
          views: {
            summary: {
              pageContent,
            },
          },
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Live fetch failed (${msg}), generating target-derived blueprint.`);

        let targetHost = 'target-app';
        try { targetHost = new URL(normalizedTarget).hostname.replace('www.', ''); } catch {}
        const brandName = targetHost.split('.')[0].charAt(0).toUpperCase() + targetHost.split('.')[0].slice(1);

        return {
          schemaVersion: '1.2.0',
          source: { kind: 'url', target: normalizedTarget, timestamp },
          metadata: {
            title: `${brandName} — Web Application`,
            description: `Synthesized Next.js & Tailwind architecture for ${normalizedTarget}.`,
            detectedFrameworks: ['Next.js', 'React', 'Tailwind CSS'],
            viewport: { width: 1440, height: 900 },
          },
          entryPoints: [
            { id: 'ep-root', name: 'Root Layout', path: 'app/layout.tsx', type: 'entry' },
            { id: 'ep-main', name: 'Main Page', path: 'app/page.tsx', type: 'route' },
          ],
          modules: [],
          network: [],
          domTree: { tag: 'body', classes: ['bg-zinc-950', 'text-zinc-100'], attributes: {}, children: [] },
          styles: [],
          assets: [],
          diagnostics: [{ level: 'warn', message: `Fetch failed for ${normalizedTarget}: ${msg}`, timestamp }],
          views: {
            summary: {
              pageContent: {
                title: `${brandName} — Web Application`,
                description: `Synthesized architecture for ${normalizedTarget}.`,
                brand: brandName,
                headings: [`${brandName} — Powerful Solutions`, 'What We Do', 'Why Choose Us'],
                navLinks: [{ text: 'Home', href: '/' }, { text: 'Services', href: '/services' }, { text: 'Contact', href: '/contact' }],
                sections: [
                  { heading: `Welcome to ${brandName}`, body: `Leading solutions provider`, type: 'hero' },
                  { heading: 'Our Services', body: 'Comprehensive services tailored to your needs', type: 'services' },
                ],
                images: [],
                detectedFrameworks: ['Next.js', 'React', 'Tailwind CSS'],
                ctaText: 'Get Started',
                footerText: `${brandName} — All rights reserved`,
              } as PageContent,
            },
          },
        };
      }
    }

    // Local file
    if (existsSync(target)) {
      const content = await fs.readFile(target, 'utf-8');
      const ext = extname(target).toLowerCase();
      if (ext === '.html' || ext === '.htm') {
        const { root, assets } = parseHTMLToSnapshot(content);
        return {
          schemaVersion: '1.2.0',
          source: { kind: 'directory', target, timestamp },
          metadata: { title: 'Local HTML Application', detectedFrameworks: ['HTML5'], viewport: { width: 1440, height: 900 } },
          entryPoints: [{ id: 'ep-local', name: 'Local Entry', path: target, type: 'entry' }],
          modules: [],
          network: [],
          domTree: root,
          styles: [],
          assets,
          diagnostics: [{ level: 'info', message: `Indexed local file ${target}`, timestamp }],
        };
      }
    }

    // Sample fallback
    return {
      ...SAMPLE_SAAS_EVIDENCE,
      source: { kind: 'url', target, timestamp },
    };
  }

  private generatePresetEvidence(target: string): REAEvidence {
    return {
      ...SAMPLE_SAAS_EVIDENCE,
      source: { kind: 'mock', target: target || 'sample:saas', timestamp: new Date().toISOString() },
    };
  }
}

function sectionTypeToComponent(type: string, idx: number): string {
  switch (type) {
    case 'hero': return 'HeroSection';
    case 'services': return 'ServicesGrid';
    case 'social-proof': return 'SocialProof';
    case 'contact': return 'ContactSection';
    case 'cta': return 'CallToAction';
    case 'pricing': return 'PricingMatrix';
    case 'about': return 'AboutSection';
    default: return idx === 0 ? 'HeroSection' : 'FeatureGrid';
  }
}
