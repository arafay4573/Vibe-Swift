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
import {
  aggregateMotionProfiles,
  extractRichPageContent,
  extractSubPageFromHtml,
  type PageContent,
  type SubPageContent,
} from '../utils/html-extractor.js';
import { SAMPLE_SAAS_EVIDENCE } from './samples.js';
import { defaultLogger, Logger } from '../utils/logger.js';

export type { PageContent };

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
        const pageContent = extractRichPageContent(html, normalizedTarget);

        // Crawl up to 5 internal routes in parallel (3.5s timeout each) for full sub-page layouts
        const origin = new URL(normalizedTarget).origin;
        const internalRoutes: Array<{ path: string; name: string; fullUrl: string }> = [];
        const seenPaths = new Set<string>(['/']);

        for (const link of pageContent.navLinks) {
          try {
            const resolved = new URL(link.href, normalizedTarget);
            if (resolved.origin === origin && !seenPaths.has(resolved.pathname) && resolved.pathname.length < 40) {
              seenPaths.add(resolved.pathname);
              internalRoutes.push({ path: resolved.pathname, name: link.text, fullUrl: resolved.href });
            }
          } catch {}
          if (internalRoutes.length >= 5) break;
        }

        if (internalRoutes.length > 0) {
          const subPages: Record<string, SubPageContent> = {};
          const crawlResults = await Promise.allSettled(
            internalRoutes.map(async (rt) => {
              const subCtrl = new AbortController();
              const subTimer = setTimeout(() => subCtrl.abort(), 3500);
              try {
                const subRes = await fetch(rt.fullUrl, {
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                    Accept: 'text/html,application/xhtml+xml',
                  },
                  redirect: 'follow',
                  signal: subCtrl.signal,
                });
                clearTimeout(subTimer);
                if (!subRes.ok) return null;
                const subHtml = await subRes.text();
                return extractSubPageFromHtml(subHtml, rt.path, rt.fullUrl, rt.name);
              } catch {
                clearTimeout(subTimer);
                return null;
              }
            })
          );

          for (const cr of crawlResults) {
            if (cr.status === 'fulfilled' && cr.value) {
              subPages[cr.value.path] = cr.value;
            }
          }
          pageContent.subPages = subPages;
        }

        if (pageContent.motionProfile) {
          pageContent.motionProfile = aggregateMotionProfiles(
            pageContent.motionProfile,
            Object.values(pageContent.subPages || {}).map((subPage) => subPage.motionProfile)
          );
          pageContent.hasInteractive3D = pageContent.motionProfile.has3D;
          pageContent.motionCues = pageContent.motionProfile.signals;
        }

        this.logger.info(`REA analysis completed in ${Date.now() - new Date(timestamp).getTime()}ms`);

        // Build enriched DOM tree children from sections
        const enrichedChildren: REASnapshotNode[] = pageContent.sections.slice(0, 10).map((sec, i) => ({
          tag: 'section',
          id: sec.id || `section-${i}`,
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
          motionProfile: pageContent.motionProfile,
          diagnostics: [
            {
              level: 'info',
              message: `Native web ingest completed for ${normalizedTarget}. Extracted ${pageContent.sections.length} sections, ${pageContent.headings.length} headings, ${pageContent.navLinks.length} nav links. Motion/3D cues: ${pageContent.motionProfile?.signals.length ? pageContent.motionProfile.signals.join(', ') : 'none detected'}.`,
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
                headings: [`${brandName} — Digital Solutions`, 'Core Services', 'Why Choose Us'],
                navLinks: [{ text: 'Home', href: '/' }, { text: 'Services', href: '#services' }, { text: 'About', href: '#about' }, { text: 'Contact', href: '/contact' }],
                hero: {
                  heading: `${brandName} — Digital Solutions`,
                  subheading: `Synthesized architecture for ${normalizedTarget}.`,
                  primaryCta: 'Get Started',
                },
                sections: [
                  {
                    id: 'sec-1',
                    heading: 'Our Services',
                    eyebrow: 'SERVICES',
                    body: `Comprehensive engineering and digital capabilities for ${brandName}.`,
                    type: 'services',
                    items: [
                      { title: 'Architecture & Strategy', description: 'End-to-end technical architecture and scalable product design.' },
                      { title: 'Platform Engineering', description: 'Production-grade web and cloud systems built for reliability.' },
                      { title: 'AI & Automation', description: 'Intelligent workflows tailored to business operations.' },
                    ],
                    images: [],
                  },
                  {
                    id: 'sec-2',
                    heading: `About ${brandName}`,
                    eyebrow: 'ABOUT',
                    body: `Built to deliver measurable impact with modern software craftsmanship.`,
                    type: 'about',
                    items: [],
                    images: [],
                  },
                ],
                images: [],
                detectedFrameworks: ['Next.js', 'React', 'Tailwind CSS'],
                ctaText: 'Get Started',
                footerLinks: [{ text: 'Home', href: '/' }, { text: 'Services', href: '#services' }, { text: 'Contact', href: '/contact' }],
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
