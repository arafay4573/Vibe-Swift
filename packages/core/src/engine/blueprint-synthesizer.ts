import { REAEvidence, REASnapshotNode } from '../types/rea.js';
import {
  VibeBlueprint,
  VibeComponent,
  RouteBlueprint,
  APIEndpointBlueprint,
  ThemeBlueprint,
  ComponentCategory,
  MotionProfile,
} from '../types/blueprint.js';
import { CssToTailwind } from './css-to-tailwind.js';
import { decodeHtmlEntities } from '../utils/html-decoder.js';
import type { PageContent, ExtractedSection } from '../utils/html-extractor.js';

export class BlueprintSynthesizer {
  static synthesize(evidence: REAEvidence): VibeBlueprint {
    const id = `blueprint-${Date.now()}`;
    const timestamp = new Date().toISOString();
    const sourceTarget = evidence.source.target;

    // Extract rich page content from views.summary if available (from live fetch)
    const pageContent = evidence.views?.summary?.['pageContent'] as PageContent | undefined;

    const rawTitle = pageContent?.title || evidence.metadata.title || 'Vibe Swift Reengineered App';
    const name = decodeHtmlEntities(rawTitle);
    const description = decodeHtmlEntities(
      pageContent?.description || evidence.metadata.description || 'Reverse-engineered with Vibe Swift and morluto/rea.'
    );

    const theme = this.synthesizeTheme(evidence, pageContent);
    const components = this.synthesizeComponents(evidence, pageContent);
    const routes = this.synthesizeRoutes(evidence, components, pageContent);
    const apiEndpoints = this.synthesizeApiEndpoints(evidence);
    const motionProfile: MotionProfile = evidence.motionProfile || pageContent?.motionProfile || {
      has3D: false,
      hasAnimations: false,
      foundOnTarget: false,
      foundOnCrawledPages: false,
      signals: [],
      detectedCues: [],
      detectedLibraries: [],
      detectedApis: [],
      inferredSceneType: 'none',
      inferredSceneStructure: [],
      inferredAnimationStructure: [],
      pagesScanned: [],
    };

    let totalClasses = 0;
    for (const c of components) totalClasses += c.tailwindClasses.length;

    return {
      id,
      name,
      version: '1.0.0',
      timestamp,
      sourceTarget,
      frameworksDetected: pageContent?.detectedFrameworks || evidence.metadata.detectedFrameworks,
      theme,
      routes,
      components,
      apiEndpoints,
      metadata: { title: name, description },
      summaryStats: {
        totalComponents: components.length,
        totalRoutes: routes.length,
        totalEndpoints: apiEndpoints.length,
        totalTailwindClasses: totalClasses,
      },
      motionProfile,
    };
  }

  private static synthesizeTheme(evidence: REAEvidence, pageContent?: PageContent): ThemeBlueprint {
    const vt = pageContent?.visualTheme;
    if (vt) {
      return {
        darkMode: vt.isDark,
        colors: {
          primary: vt.primary,
          primaryForeground: vt.primaryForeground,
          secondary: vt.isDark ? '#27272a' : '#f1f5f9',
          secondaryForeground: vt.foreground,
          background: vt.background,
          foreground: vt.foreground,
          muted: vt.isDark ? '#18181b' : '#f1f5f9',
          mutedForeground: vt.mutedForeground,
          accent: vt.primary,
          accentForeground: vt.primaryForeground,
          border: vt.border,
          card: vt.card,
          cardForeground: vt.cardForeground,
        },
        typography: {
          fontSans: vt.fontSans,
          fontHeading: vt.fontSans,
          baseSize: '15px',
          headingScale: '1.2',
        },
        borderRadius: '0.5rem',
      };
    }

    return {
      darkMode: true,
      colors: {
        primary: '#f4f4f5',
        primaryForeground: '#09090b',
        secondary: '#27272a',
        secondaryForeground: '#f4f4f5',
        background: '#09090b',
        foreground: '#f4f4f5',
        muted: '#18181b',
        mutedForeground: '#71717a',
        accent: '#27272a',
        accentForeground: '#f4f4f5',
        border: '#27272a',
        card: '#121214',
        cardForeground: '#f4f4f5',
      },
      typography: {
        fontSans: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontHeading: 'Inter, -apple-system, sans-serif',
        baseSize: '15px',
        headingScale: '1.2',
      },
      borderRadius: '0.375rem',
    };
  }

  private static synthesizeComponents(evidence: REAEvidence, pageContent?: PageContent): VibeComponent[] {
    const list: VibeComponent[] = [];
    const addedNames = new Set<string>();

    const brand = pageContent?.brand || decodeHtmlEntities(evidence.metadata.title || '').split(/[|–—\-,]/)[0].trim() || 'SITE';
    const heroHeading = pageContent?.hero?.heading || pageContent?.headings?.[0] || pageContent?.title || brand;
    const heroDesc = pageContent?.hero?.subheading || pageContent?.description || '';
    const ctaText = pageContent?.hero?.primaryCta || pageContent?.ctaText || 'Get Started';
    const secondaryCta = pageContent?.hero?.secondaryCta;
    const heroImage = pageContent?.hero?.image || pageContent?.images?.[0];

    // 1. Always add Navbar with real nav links and extracted logo
    const navLinks = pageContent?.navLinks || [];
    list.push(this.createNavbarComponent(brand, navLinks, ctaText, pageContent?.logoUrl, pageContent?.logoSvg));
    addedNames.add('Navbar');

    // 2. Hero with real content & 3D/motion signals
    list.push(this.createHeroComponent(heroHeading, heroDesc, ctaText, heroImage, secondaryCta, pageContent?.hasInteractive3D, pageContent?.motionCues));
    addedNames.add('HeroSection');

    // 3. Sections from extracted page structure (preserve up to 8 real sections)
    if (pageContent?.sections && pageContent.sections.length > 0) {
      for (const sec of pageContent.sections.slice(0, 8)) {
        const compName = this.sectionTypeToComponentName(sec.type, addedNames);
        if (!addedNames.has(compName)) {
          addedNames.add(compName);
          list.push(this.createSectionComponent(compName, sec));
        }
      }
    }

    // 4. Fill in standard sections ONLY when target extraction yielded < 2 body sections
    if (!pageContent?.sections || pageContent.sections.length < 2) {
      const standardFills: Array<{ name: string; category: ComponentCategory; desc: string }> = [
        { name: 'FeatureGrid', category: 'feature', desc: 'Utilitarian multi-column layout detailing system specifications and pipeline modules.' },
        { name: 'MetricsGrid', category: 'metric', desc: `Key metrics and stats from ${brand}.` },
        { name: 'CallToAction', category: 'cta', desc: `Understated CTA banner for ${brand}.` },
      ];

      for (const spec of standardFills) {
        if (!addedNames.has(spec.name) && list.length < 6) {
          addedNames.add(spec.name);
          list.push(this.createStandardComponent(spec.name, spec.category, spec.desc, pageContent));
        }
      }
    }

    // 5. Always add Footer last
    if (!addedNames.has('Footer')) {
      list.push(this.createFooterComponent(brand, pageContent?.footerText, pageContent?.footerLinks));
      addedNames.add('Footer');
    }

    return list;
  }

  private static sectionTypeToComponentName(type: string, addedNames: Set<string>): string {
    const map: Record<string, string> = {
      'hero': 'HeroSection',
      'services': 'ServicesGrid',
      'features': 'FeatureGrid',
      'products': 'ProductsGrid',
      'testimonials': 'TestimonialsSection',
      'social-proof': 'TestimonialsSection',
      'partners': 'PartnersStrip',
      'stats': 'MetricsGrid',
      'contact': 'ContactSection',
      'cta': 'CallToAction',
      'pricing': 'PricingMatrix',
      'faq': 'FaqAccordion',
      'about': 'AboutSection',
    };
    let name = map[type] || 'FeatureGrid';
    // Avoid duplicates by incrementing
    let attempt = name;
    let n = 2;
    while (addedNames.has(attempt)) {
      attempt = `${name}${n++}`;
    }
    return attempt;
  }

  private static createNavbarComponent(brand: string, navLinks: Array<{ text: string; href: string }>, ctaText = 'Get Started', logoUrl?: string, logoSvg?: string): VibeComponent {
    const links = navLinks.length > 0
      ? navLinks.slice(0, 6)
      : [{ text: 'Home', href: '/' }, { text: 'Services', href: '#services' }, { text: 'About', href: '#about' }, { text: 'Contact', href: '#contact' }];

    return {
      id: 'comp-navbar',
      name: 'Navbar',
      category: 'navigation',
      description: `Navigation bar for ${brand} with links: ${links.map(l => l.text).join(', ')}.`,
      props: [{ name: 'className', type: 'string', required: false, defaultValue: '""' }],
      state: [{ name: 'isOpen', type: 'boolean', initialValue: 'false' }],
      jsxTree: { tag: 'header', className: 'sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur' },
      tailwindClasses: ['sticky', 'top-0', 'z-50', 'w-full', 'border-b', 'border-border', 'bg-background/95', 'backdrop-blur'],
      lucideIcons: ['Menu', 'X'],
      isClientComponent: true,
      rawSnippet: JSON.stringify({ brand, links, ctaText, logoUrl, logoSvg }),
    };
  }

  private static createHeroComponent(
    heading: string,
    desc: string,
    ctaText: string,
    heroImage?: { url: string; alt: string },
    secondaryCta?: string,
    hasInteractive3D?: boolean,
    motionCues?: string[]
  ): VibeComponent {
    return {
      id: 'comp-herosection',
      name: 'HeroSection',
      category: 'hero',
      description: `Hero section: "${heading.slice(0, 60)}"`,
      props: [{ name: 'className', type: 'string', required: false, defaultValue: '""' }],
      state: [],
      jsxTree: { tag: 'section', className: 'relative py-24 md:py-32 border-b border-zinc-800/80 bg-zinc-950' },
      tailwindClasses: ['relative', 'py-24', 'md:py-32', 'border-b', 'border-zinc-800', 'bg-zinc-950'],
      lucideIcons: ['ArrowRight', 'Terminal'],
      isClientComponent: false,
      rawSnippet: JSON.stringify({ heading, desc, ctaText, secondaryCta, heroImage, hasInteractive3D: hasInteractive3D ?? false, motionCues: motionCues ?? [] }),
    };
  }

  private static createSectionComponent(
    name: string,
    sec: ExtractedSection
  ): VibeComponent {
    const category = this.sectionTypeToCategory(sec.type);
    return {
      id: `comp-${name.toLowerCase()}`,
      name,
      category,
      description: decodeHtmlEntities(sec.heading || sec.body.slice(0, 80)),
      props: [{ name: 'className', type: 'string', required: false, defaultValue: '""' }],
      state: category === 'form' ? [{ name: 'submitted', type: 'boolean', initialValue: 'false' }] : [],
      jsxTree: { tag: 'section', className: 'py-16 container mx-auto px-6 border-b border-zinc-800/60' },
      tailwindClasses: ['py-16', 'container', 'mx-auto', 'px-6', 'border-b', 'border-zinc-800'],
      lucideIcons: this.inferIconsForCategory(category),
      isClientComponent: category === 'form' || sec.type === 'faq',
      rawSnippet: JSON.stringify({
        heading: sec.heading,
        eyebrow: sec.eyebrow,
        body: sec.body,
        type: sec.type,
        items: sec.items,
        images: sec.images,
        cta: sec.cta,
      }),
    };
  }

  private static createStandardComponent(
    name: string,
    category: ComponentCategory,
    description: string,
    pageContent?: PageContent
  ): VibeComponent {
    const icons = this.inferIconsForCategory(category);
    const classes = this.getClassesForCategory(category);
    return {
      id: `comp-${name.toLowerCase()}`,
      name,
      category,
      description,
      props: [{ name: 'className', type: 'string', required: false, defaultValue: '""' }],
      state: [],
      jsxTree: { tag: 'section', className: classes.join(' ') },
      tailwindClasses: classes,
      lucideIcons: icons,
      isClientComponent: false,
      rawSnippet: JSON.stringify({ brand: pageContent?.brand }),
    };
  }

  private static createFooterComponent(brand: string, footerText?: string, footerLinks?: Array<{ text: string; href: string }>): VibeComponent {
    return {
      id: 'comp-footer',
      name: 'Footer',
      category: 'footer',
      description: `Footer for ${brand}`,
      props: [{ name: 'className', type: 'string', required: false, defaultValue: '""' }],
      state: [],
      jsxTree: { tag: 'footer', className: 'border-t border-zinc-800 bg-zinc-950 py-10 text-xs text-zinc-500' },
      tailwindClasses: ['border-t', 'border-zinc-800', 'bg-zinc-950', 'py-10', 'text-zinc-500'],
      lucideIcons: ['Github', 'Globe'],
      isClientComponent: false,
      rawSnippet: JSON.stringify({ brand, footerText, footerLinks }),
    };
  }

  private static sectionTypeToCategory(type: string): ComponentCategory {
    switch (type) {
      case 'hero': return 'hero';
      case 'services': case 'features': case 'products': case 'testimonials': case 'about': case 'partners': return 'feature';
      case 'stats': case 'social-proof': return 'metric';
      case 'contact': return 'form';
      case 'cta': return 'cta';
      case 'pricing': return 'card';
      default: return 'custom';
    }
  }

  private static getClassesForCategory(category: ComponentCategory): string[] {
    switch (category) {
      case 'navigation': return ['sticky', 'top-0', 'z-50', 'w-full', 'border-b', 'border-zinc-800', 'bg-zinc-950/95', 'backdrop-blur'];
      case 'hero': return ['relative', 'py-20', 'md:py-28', 'border-b', 'border-zinc-800/80', 'bg-zinc-950'];
      case 'feature': return ['py-20', 'container', 'mx-auto', 'px-6', 'border-b', 'border-zinc-800/60'];
      case 'metric': return ['py-12', 'bg-zinc-900/40', 'border-b', 'border-zinc-800/60'];
      case 'card': return ['py-20', 'container', 'mx-auto', 'px-6'];
      case 'cta': return ['py-16', 'bg-zinc-900/50', 'border-y', 'border-zinc-800'];
      case 'footer': return ['border-t', 'border-zinc-800', 'bg-zinc-950', 'py-10', 'text-zinc-500'];
      default: return ['py-12', 'container', 'mx-auto', 'px-4'];
    }
  }

  private static inferIconsForCategory(category: ComponentCategory): string[] {
    switch (category) {
      case 'navigation': return ['Menu', 'X', 'ChevronRight'];
      case 'hero': return ['ArrowRight', 'Terminal'];
      case 'feature': return ['Cpu', 'Layers', 'Check'];
      case 'metric': return ['TrendingUp', 'Users', 'Activity'];
      case 'card': return ['Check', 'ArrowUpRight'];
      case 'cta': return ['ArrowRight', 'Terminal'];
      case 'footer': return ['Github', 'Globe'];
      default: return ['Check'];
    }
  }

  private static synthesizeRoutes(evidence: REAEvidence, components: VibeComponent[], pageContent?: PageContent): RouteBlueprint[] {
    const compIds = components.map((c) => c.id);
    const title = decodeHtmlEntities(evidence.metadata.title || 'Studio Architecture');
    const navLinks = pageContent?.navLinks || [];

    const routes: RouteBlueprint[] = [
      {
        path: '/',
        name: 'Home',
        title,
        description: 'Primary landing interface.',
        componentIds: compIds,
        isDynamic: false,
      },
    ];

    // Add routes from nav links with crawled or synthesized sub-page sections
    for (const link of navLinks.slice(0, 6)) {
      const href = link.href;
      if (href && href !== '/' && !href.startsWith('#') && !href.startsWith('http') && href.length < 40) {
        const cleanPath = `/${href.replace(/^\//, '').split('?')[0]}`;
        if (cleanPath !== '/' && !routes.find((r) => r.path === cleanPath)) {
          const crawled = pageContent?.subPages?.[cleanPath];
          const fallbackSections = (pageContent?.sections || []).slice(0, 3).map((s) => ({
            id: s.id,
            heading: s.heading,
            eyebrow: s.eyebrow,
            body: s.body,
            type: s.type,
            items: s.items,
            images: s.images,
          }));

          routes.push({
            path: cleanPath,
            name: link.text,
            title: crawled?.title || `${link.text} — ${pageContent?.brand || title}`,
            description: crawled?.description || `Explore ${link.text.toLowerCase()} capabilities, solutions, and architecture.`,
            componentIds: ['comp-navbar', 'comp-footer'],
            isDynamic: false,
            sections: crawled?.sections?.length ? crawled.sections : fallbackSections,
          });
        }
      }
    }

    // Always have at least /contact
    if (!routes.find(r => r.path === '/contact')) {
      routes.push({
        path: '/contact',
        name: 'Contact',
        title: 'Contact Us',
        description: 'Get in touch',
        componentIds: ['comp-navbar', 'comp-contactsection', 'comp-footer'],
        isDynamic: false,
      });
    }

    return routes;
  }

  private static synthesizeApiEndpoints(evidence: REAEvidence): APIEndpointBlueprint[] {
    if (evidence.network && evidence.network.length > 0) {
      return evidence.network.slice(0, 3).map((n) => {
        let mockResponse: Record<string, unknown> = { status: 'healthy' };
        if (n.responsePreview) {
          try { mockResponse = JSON.parse(n.responsePreview); } catch { mockResponse = { raw: n.responsePreview }; }
        }
        return {
          path: n.url.startsWith('/') ? n.url : `/api/${n.url.split('/').pop() || 'data'}`,
          method: (n.method as 'GET') || 'GET',
          description: `Captured from ${n.initiator || 'client'}`,
          mockResponse,
        };
      });
    }

    return [
      {
        path: '/api/v1/telemetry',
        method: 'GET',
        description: 'System telemetry endpoint',
        mockResponse: { target: evidence.source.target, status: 'operational' },
      },
    ];
  }
}
