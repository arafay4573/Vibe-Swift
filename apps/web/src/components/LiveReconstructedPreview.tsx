"use client";

import React, { useState, useMemo } from 'react';
import type { VibeBlueprint, GeneratedProject, VibeComponent } from '@vibe-swift/core';
import { decodeHtmlEntities } from '@/lib/utils';
import { resolveThemeStyles } from '@/lib/theme-palettes';
import {
  Monitor,
  Tablet,
  Smartphone,
  ArrowRight,
  Menu,
  X,
  Code2,
  Eye,
  Check,
  Mail,
  ChevronDown,
  Globe,
} from 'lucide-react';

interface LiveReconstructedPreviewProps {
  blueprint: VibeBlueprint;
  project?: GeneratedProject;
  brandOverrides?: {
    brandName?: string;
    headline?: string;
    description?: string;
    ctaText?: string;
    themePreset?: string;
  };
}

function parseSnippet(comp?: VibeComponent): Record<string, any> {
  if (!comp?.rawSnippet) return {};
  try {
    return JSON.parse(comp.rawSnippet);
  } catch {
    return {};
  }
}

export function LiveReconstructedPreview({
  blueprint,
  project,
  brandOverrides,
}: LiveReconstructedPreviewProps) {
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [viewMode, setViewMode] = useState<'visual' | 'sandbox'>('visual');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [contactSubmitted, setContactSubmitted] = useState(false);

  const containerWidth =
    device === 'desktop' ? 'w-full' : device === 'tablet' ? 'max-w-[768px]' : 'max-w-[390px]';

  // Extract component snippets
  const navbarComp = useMemo(() => blueprint.components.find((c) => c.category === 'navigation'), [blueprint]);
  const heroComp = useMemo(() => blueprint.components.find((c) => c.category === 'hero'), [blueprint]);
  const footerComp = useMemo(() => blueprint.components.find((c) => c.category === 'footer'), [blueprint]);

  const navSnippet = useMemo(() => parseSnippet(navbarComp), [navbarComp]);
  const heroSnippet = useMemo(() => parseSnippet(heroComp), [heroComp]);
  const footerSnippet = useMemo(() => parseSnippet(footerComp), [footerComp]);

  const rawBlueprintName = decodeHtmlEntities(blueprint.name || '');
  const brandName = decodeHtmlEntities(
    brandOverrides?.brandName ||
      navSnippet.brand ||
      rawBlueprintName.split(/[—–|-]/)[0].trim() ||
      'VIBE SWIFT'
  );
  const headline = decodeHtmlEntities(
    brandOverrides?.headline ||
      heroSnippet.heading ||
      blueprint.metadata.title ||
      'Deconstruct web architectures.'
  );
  const description = decodeHtmlEntities(
    brandOverrides?.description ||
      heroSnippet.desc ||
      blueprint.metadata.description ||
      'Reverse-engineered with Vibe Swift and morluto/rea.'
  );
  const ctaText = decodeHtmlEntities(
    brandOverrides?.ctaText || heroSnippet.ctaText || navSnippet.ctaText || 'Get Started'
  );
  const secondaryCta = heroSnippet.secondaryCta ? decodeHtmlEntities(heroSnippet.secondaryCta) : undefined;
  const heroImage: { url: string; alt?: string } | undefined = heroSnippet.heroImage;
  const footerText = decodeHtmlEntities(
    footerSnippet.footerText || `${brandName} • Synthesized by Vibe Swift Studio`
  );

  const navLinks: Array<{ text: string; href: string }> = useMemo(() => {
    if (Array.isArray(navSnippet.links) && navSnippet.links.length > 0) {
      return navSnippet.links.slice(0, 6).map((l: any) => ({
        text: decodeHtmlEntities(l.text || 'Link'),
        href: l.href || '#',
      }));
    }
    return blueprint.routes.slice(0, 4).map((r) => ({
      text: decodeHtmlEntities(r.name || r.path.replace('/', '') || 'Home'),
      href: r.path,
    }));
  }, [navSnippet, blueprint.routes]);

  const footerLinks: Array<{ text: string; href: string }> = useMemo(() => {
    if (Array.isArray(footerSnippet.footerLinks) && footerSnippet.footerLinks.length > 0) {
      return footerSnippet.footerLinks.slice(0, 8).map((l: any) => ({
        text: decodeHtmlEntities(l.text || 'Link'),
        href: l.href || '#',
      }));
    }
    return navLinks;
  }, [footerSnippet, navLinks]);

  // Dynamically resolve theme styles from active preset or blueprint theme colors
  const themeStyles = useMemo(() => {
    return resolveThemeStyles(brandOverrides?.themePreset, blueprint.theme?.colors);
  }, [brandOverrides?.themePreset, blueprint.theme?.colors]);

  // Extracted body sections (excluding nav, hero, footer)
  const bodySections = useMemo(() => {
    return blueprint.components.filter(
      (c) => c.category !== 'navigation' && c.category !== 'hero' && c.category !== 'footer'
    );
  }, [blueprint.components]);

  const featureSections = useMemo(() => {
    return bodySections.filter(
      (c) => c.category !== 'card' && c.category !== 'form' && c.category !== 'cta' && !c.name.toLowerCase().includes('faq')
    );
  }, [bodySections]);

  const hasPricing = useMemo(
    () => bodySections.some((c) => c.category === 'card' || c.name.toLowerCase().includes('pricing')),
    [bodySections]
  );
  const hasContact = useMemo(
    () => bodySections.some((c) => c.category === 'form' || c.name.toLowerCase().includes('contact')),
    [bodySections]
  );
  const hasFaq = useMemo(
    () => bodySections.some((c) => c.name.toLowerCase().includes('faq')),
    [bodySections]
  );
  const ctaSection = useMemo(
    () => bodySections.find((c) => c.category === 'cta'),
    [bodySections]
  );

  // Build standalone sandbox HTML string for iframe preview with full multi-section fidelity
  const sandboxHtml = useMemo(() => {
    const c = themeStyles;
    const routesHtml = navLinks
      .map(
        (l) =>
          `<a href="#section" class="text-xs transition-colors uppercase hover:opacity-100 opacity-75" style="color: ${c.hexText};">${l.text}</a>`
      )
      .join('');

    const fullSectionsHtml = featureSections
      .map((comp, idx) => {
        const sn = parseSnippet(comp);
        const secHeading = decodeHtmlEntities(sn.heading || comp.name.replace(/([A-Z])/g, ' $1').trim());
        const secEyebrow = decodeHtmlEntities(sn.eyebrow || comp.category.toUpperCase());
        const secBody = decodeHtmlEntities(sn.body || comp.description || '');
        const items: Array<{ title: string; description: string; image?: string }> = Array.isArray(sn.items) ? sn.items : [];
        const secImages: Array<{ url: string; alt?: string }> = Array.isArray(sn.images) ? sn.images : [];
        const secCta: { text: string; href: string } | undefined = sn.cta;
        const altBg = idx % 2 === 1 ? c.hexPanel : c.hexBg;

        const itemsHtml = items.length > 0
          ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-5 mt-8">
              ${items.slice(0, 6).map((it, itemIdx) => `
                <div class="p-5 rounded border flex flex-col justify-between" style="background-color: ${idx % 2 === 1 ? c.hexBg : c.hexPanel}; border-color: ${c.hexBorder};">
                  <div>
                    <div class="text-[10px] font-mono mb-2" style="color: ${c.hexPrimary};">0${itemIdx + 1}</div>
                    <h3 class="font-semibold text-sm mb-1.5 font-mono" style="color: ${c.hexText};">${decodeHtmlEntities(it.title)}</h3>
                    <p class="text-xs leading-relaxed opacity-75" style="color: ${c.hexText};">${decodeHtmlEntities(it.description)}</p>
                  </div>
                </div>`).join('')}
            </div>`
          : '';

        const imageHtml = items.length === 0 && secImages[0]?.url
          ? `<div class="md:w-72 shrink-0 rounded border overflow-hidden" style="border-color: ${c.hexBorder}; background-color: ${c.hexBg};">
              <img src="${secImages[0].url}" alt="${decodeHtmlEntities(secImages[0].alt || secHeading)}" class="w-full h-44 object-cover opacity-90" onerror="this.style.display='none'" />
            </div>`
          : '';

        return `
      <section class="py-14 px-6 border-b" style="background-color: ${altBg}; border-color: ${c.hexBorder};">
        <div class="max-w-5xl mx-auto">
          <div class="${imageHtml ? 'flex flex-col md:flex-row items-start md:items-center justify-between gap-8' : ''}">
            <div class="max-w-2xl">
              <div class="text-[10px] font-mono uppercase tracking-widest mb-1.5" style="color: ${c.hexPrimary};">${secEyebrow} // 0${idx + 1}</div>
              <h2 class="text-xl md:text-2xl font-bold tracking-tight mb-3 font-mono" style="color: ${c.hexText};">${secHeading}</h2>
              ${secBody ? `<p class="text-xs md:text-sm leading-relaxed opacity-80" style="color: ${c.hexText};">${secBody}</p>` : ''}
              ${secCta?.text && items.length === 0 ? `<div class="mt-5"><button class="theme-btn px-4 py-2 rounded font-mono text-xs font-semibold">${decodeHtmlEntities(secCta.text)}</button></div>` : ''}
            </div>
            ${imageHtml}
          </div>
          ${itemsHtml}
        </div>
      </section>`;
      })
      .join('');

    const pricingHtml = hasPricing
      ? `
  <section class="py-14 px-6 max-w-5xl mx-auto border-b" style="border-color: ${c.hexBorder};">
    <div class="mb-8">
      <div class="text-[10px] font-mono uppercase tracking-widest mb-1" style="color: ${c.hexPrimary};">Plans &amp; Capacity</div>
      <h2 class="text-xl font-bold font-mono" style="color: ${c.hexText};">Subscription Tiers</h2>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-5">
      ${[
        { name: 'Starter', price: '$29', desc: 'Core architecture & standard deployment.' },
        { name: 'Pro', price: '$89', desc: 'Full stack synthesis & priority scaling.', popular: true },
        { name: 'Enterprise', price: 'Custom', desc: 'Dedicated infrastructure & SLA.' },
      ]
        .map(
          (t) => `
        <div class="p-5 rounded border flex flex-col justify-between" style="background-color: ${c.hexPanel}; border-color: ${t.popular ? c.hexPrimary : c.hexBorder};">
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="font-mono font-semibold text-sm" style="color: ${c.hexText};">${t.name}</span>
              ${t.popular ? `<span class="text-[9px] font-mono px-1.5 py-0.5 rounded" style="background-color: ${c.hexPrimary}; color: ${c.hexPrimaryForeground};">POPULAR</span>` : ''}
            </div>
            <div class="text-2xl font-bold font-mono mb-2" style="color: ${c.hexPrimary};">${t.price}</div>
            <p class="text-xs opacity-75 mb-4" style="color: ${c.hexText};">${t.desc}</p>
          </div>
          <button class="w-full py-2 rounded font-mono text-xs font-semibold" style="background-color: ${t.popular ? c.hexPrimary : c.hexBg}; color: ${t.popular ? c.hexPrimaryForeground : c.hexText}; border: 1px solid ${c.hexBorder};">${ctaText}</button>
        </div>`
        )
        .join('')}
    </div>
  </section>`
      : '';

    const faqHtml = hasFaq
      ? `
  <section class="py-14 px-6 max-w-3xl mx-auto border-b" style="border-color: ${c.hexBorder};">
    <div class="text-[10px] font-mono uppercase tracking-widest mb-1" style="color: ${c.hexPrimary};">Documentation</div>
    <h2 class="text-xl font-bold font-mono mb-6" style="color: ${c.hexText};">Frequently Asked Questions</h2>
    <div class="space-y-3">
      <div class="p-4 rounded border" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder};">
        <div class="font-mono text-xs font-semibold mb-1" style="color: ${c.hexText};">How does ${brandName} integrate with existing workflows?</div>
        <div class="text-xs opacity-75" style="color: ${c.hexText};">Deployment connects directly to your production endpoints with zero-downtime migration.</div>
      </div>
      <div class="p-4 rounded border" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder};">
        <div class="font-mono text-xs font-semibold mb-1" style="color: ${c.hexText};">Can I customize the theme and architecture?</div>
        <div class="text-xs opacity-75" style="color: ${c.hexText};">Yes — all components, design tokens, and routes are exported as clean Next.js + Tailwind source.</div>
      </div>
    </div>
  </section>`
      : '';

    const contactHtml = hasContact
      ? `
  <section class="py-14 px-6 max-w-2xl mx-auto border-b" style="border-color: ${c.hexBorder};">
    <div class="text-[10px] font-mono uppercase tracking-widest mb-1" style="color: ${c.hexPrimary};">Get In Touch</div>
    <h2 class="text-xl font-bold font-mono mb-4" style="color: ${c.hexText};">Contact ${brandName}</h2>
    <div class="p-5 rounded border space-y-3" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder};">
      <input type="text" placeholder="Your name" class="w-full px-3 py-2 rounded border text-xs bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
      <input type="email" placeholder="you@company.com" class="w-full px-3 py-2 rounded border text-xs bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
      <button class="px-4 py-2 rounded font-mono text-xs font-semibold" style="background-color: ${c.hexPrimary}; color: ${c.hexPrimaryForeground};">Send Inquiry</button>
    </div>
  </section>`
      : '';

    const footerLinksHtml = footerLinks
      .map((l) => `<a href="${l.href}" class="hover:opacity-100 opacity-75 transition-opacity">${l.text}</a>`)
      .join('');

    return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${brandName}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    :root {
      --primary: ${c.hexPrimary};
      --bg: ${c.hexBg};
      --panel: ${c.hexPanel};
      --border: ${c.hexBorder};
      --text: ${c.hexText};
    }
    body {
      background-color: ${c.hexBg};
      color: ${c.hexText};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 0;
    }
    .theme-btn {
      background-color: ${c.hexPrimary};
      color: ${c.hexPrimaryForeground};
      border: 1px solid ${c.hexPrimary};
      transition: all 0.15s ease;
    }
    .theme-btn:hover { opacity: 0.9; transform: translateY(-1px); }
    .theme-pill {
      background-color: ${c.hexPanel};
      border: 1px solid ${c.hexBorder};
      color: ${c.hexPrimary};
    }
  </style>
</head>
<body class="min-h-screen antialiased">
  <header class="sticky top-0 z-50 backdrop-blur border-b px-6 py-3.5 flex items-center justify-between" style="background-color: ${c.hexBg}f2; border-color: ${c.hexBorder};">
    <div class="flex items-center gap-2.5">
      <span class="font-mono text-sm font-bold tracking-wider uppercase" style="color: ${c.hexText};">${brandName}</span>
    </div>
    <nav class="hidden md:flex items-center gap-6 font-mono text-xs">${routesHtml}</nav>
    <button class="theme-btn px-3.5 py-1.5 rounded font-mono text-xs font-semibold">${ctaText}</button>
  </header>

  <section class="py-16 md:py-24 px-6 border-b" style="border-color: ${c.hexBorder};">
    <div class="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
      <div class="flex-1">
        <div class="theme-pill inline-flex items-center gap-2 px-2.5 py-1 rounded font-mono text-[11px] mb-6">
          <span class="h-1.5 w-1.5 rounded-full" style="background-color: ${c.hexPrimary};"></span>
          <span>${decodeHtmlEntities(blueprint.sourceTarget || 'Synthesized Architecture')}</span>
        </div>
        <h1 class="text-3xl md:text-5xl font-extrabold tracking-tight mb-4 leading-tight" style="color: ${c.hexText};">${headline}</h1>
        <p class="text-sm max-w-2xl mb-8 leading-relaxed opacity-80" style="color: ${c.hexText};">${description}</p>
        <div class="flex flex-wrap items-center gap-3">
          <button class="theme-btn px-4 py-2 rounded font-mono text-xs font-semibold">${ctaText} &rarr;</button>
          ${secondaryCta ? `<button class="px-4 py-2 rounded border font-mono text-xs transition-colors" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder}; color: ${c.hexText};">${secondaryCta}</button>` : ''}
        </div>
      </div>
      ${heroImage?.url && !heroImage.url.startsWith('inline-svg') ? `
        <div class="w-full md:w-72 rounded border overflow-hidden shrink-0" style="border-color: ${c.hexBorder}; background-color: ${c.hexPanel};">
          <img src="${heroImage.url}" alt="${decodeHtmlEntities(heroImage.alt || brandName)}" class="w-full h-48 object-cover opacity-90" onerror="this.style.display='none'" />
        </div>` : ''}
    </div>
  </section>

  ${fullSectionsHtml}
  ${pricingHtml}
  ${faqHtml}
  ${contactHtml}

  <footer class="py-10 px-6 border-t text-xs font-mono" style="border-color: ${c.hexBorder}; color: ${c.hexText};">
    <div class="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
      <span class="font-bold" style="color: ${c.hexPrimary};">${brandName}</span>
      <div class="flex flex-wrap items-center gap-4 text-[11px]">${footerLinksHtml}</div>
      <span class="opacity-60">${footerText}</span>
    </div>
  </footer>
</body>
</html>`;
  }, [blueprint, navLinks, footerLinks, featureSections, hasPricing, hasFaq, hasContact, brandName, headline, description, ctaText, secondaryCta, heroImage, footerText, themeStyles]);

  return (
    <div className="flex flex-col gap-3">
      {/* Viewport & View Mode Control Bar (The Swifters Studio Styling) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded border border-zinc-800 bg-zinc-900/40">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded border border-zinc-800/80">
            <button
              onClick={() => setDevice('desktop')}
              className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 transition-colors ${
                device === 'desktop' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Monitor className="h-3 w-3" />
              <span>Desktop</span>
            </button>
            <button
              onClick={() => setDevice('tablet')}
              className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 transition-colors ${
                device === 'tablet' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Tablet className="h-3 w-3" />
              <span>Tablet</span>
            </button>
            <button
              onClick={() => setDevice('mobile')}
              className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1.5 transition-colors ${
                device === 'mobile' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Smartphone className="h-3 w-3" />
              <span>Mobile</span>
            </button>
          </div>

          <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded border border-zinc-800/80 text-xs font-mono">
            <button
              onClick={() => setViewMode('visual')}
              className={`px-2.5 py-1 rounded flex items-center gap-1.5 transition-colors ${
                viewMode === 'visual' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>STUDIO UI</span>
            </button>
            <button
              onClick={() => setViewMode('sandbox')}
              className={`px-2.5 py-1 rounded flex items-center gap-1.5 transition-colors ${
                viewMode === 'sandbox' ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>SANDBOX IFRAME</span>
            </button>
          </div>
        </div>

        <div className="text-[11px] font-mono text-zinc-300 flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: themeStyles.hexPrimary }} />
          <span className="uppercase font-semibold tracking-wider">
            {themeStyles.label} ({themeStyles.key.toUpperCase()})
          </span>
        </div>
      </div>

      {/* Simulated Hardware Frame */}
      <div className="flex justify-center bg-black/60 p-4 rounded border border-zinc-800/90 min-h-[580px] overflow-x-auto">
        <div
          className={`${containerWidth} transition-all duration-200 rounded border shadow-2xl flex flex-col overflow-hidden`}
          style={{
            backgroundColor: themeStyles.hexBg,
            borderColor: themeStyles.hexBorder,
            color: themeStyles.hexText,
          }}
        >
          {/* Hardware Window Bar */}
          <div
            className="h-8 border-b px-3 flex items-center justify-between text-xs select-none font-mono"
            style={{
              backgroundColor: themeStyles.hexPanel,
              borderColor: themeStyles.hexBorder,
              color: themeStyles.hexText,
            }}
          >
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full opacity-50" style={{ backgroundColor: themeStyles.hexPrimary }} />
              <span className="h-2 w-2 rounded-full opacity-35" style={{ backgroundColor: themeStyles.hexPrimary }} />
              <span className="h-2 w-2 rounded-full opacity-20" style={{ backgroundColor: themeStyles.hexPrimary }} />
            </div>
            <div
              className="px-3 py-0.5 rounded border text-[10px] truncate max-w-[320px] opacity-80"
              style={{
                backgroundColor: themeStyles.hexBg,
                borderColor: themeStyles.hexBorder,
              }}
            >
              {decodeHtmlEntities(blueprint.sourceTarget) || 'https://studio.theswifters.com'}
            </div>
            <div className="text-[10px] font-mono flex items-center gap-1.5" style={{ color: themeStyles.hexPrimary }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: themeStyles.hexPrimary }} />
              <span>{viewMode === 'sandbox' ? 'IFRAME LIVE' : 'STUDIO LIVE'}</span>
            </div>
          </div>

          {viewMode === 'sandbox' ? (
            <div className="flex-1 min-h-[640px]" style={{ backgroundColor: themeStyles.hexBg }}>
              <iframe
                title="Live Sandbox Preview"
                srcDoc={sandboxHtml}
                className="w-full h-[640px] border-0"
                sandbox="allow-scripts allow-same-origin"
              />
            </div>
          ) : (
            <div
              className="flex-1 overflow-y-auto max-h-[680px]"
              style={{ backgroundColor: themeStyles.hexBg, color: themeStyles.hexText }}
            >
              {/* 1. Reconstructed Header / Navbar */}
              <header
                className="sticky top-0 z-40 backdrop-blur border-b px-6 py-3.5 flex items-center justify-between"
                style={{
                  backgroundColor: `${themeStyles.hexBg}ee`,
                  borderColor: themeStyles.hexBorder,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: themeStyles.hexPrimary }} />
                  <span className="font-mono text-xs font-bold tracking-wider uppercase" style={{ color: themeStyles.hexText }}>
                    {brandName}
                  </span>
                </div>

                <div className="hidden md:flex items-center gap-6 text-xs font-mono">
                  {navLinks.map((link, idx) => (
                    <a
                      key={idx}
                      href={link.href}
                      onClick={(e) => e.preventDefault()}
                      className="opacity-75 hover:opacity-100 transition-opacity uppercase text-[11px]"
                      style={{ color: themeStyles.hexText }}
                    >
                      {link.text}
                    </a>
                  ))}
                </div>

                <div className="hidden md:flex items-center gap-2.5">
                  <button
                    className="px-3 py-1.5 rounded border text-xs font-mono font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: themeStyles.hexPrimary,
                      color: themeStyles.hexPrimaryForeground,
                      borderColor: themeStyles.hexPrimary,
                    }}
                  >
                    {ctaText}
                  </button>
                </div>

                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="md:hidden p-1 opacity-75 hover:opacity-100"
                  aria-label="Toggle menu"
                >
                  {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
                </button>
              </header>

              {mobileMenuOpen && (
                <div
                  className="md:hidden px-6 py-3 space-y-2 border-b text-xs font-mono"
                  style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                >
                  {navLinks.map((l, idx) => (
                    <p key={idx} className="opacity-85">{l.text}</p>
                  ))}
                </div>
              )}

              {/* 2. Reconstructed Hero Section */}
              <section
                className="py-14 md:py-20 px-6 border-b"
                style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}
              >
                <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
                  <div className="flex-1">
                    <div
                      className="inline-flex items-center gap-1.5 rounded px-2.5 py-0.5 text-[10px] font-mono mb-5 border"
                      style={{
                        backgroundColor: themeStyles.hexPanel,
                        borderColor: themeStyles.hexBorder,
                        color: themeStyles.hexPrimary,
                      }}
                    >
                      <Globe className="h-3 w-3" />
                      <span>{decodeHtmlEntities(blueprint.sourceTarget || 'REA PROTOCOL')}</span>
                    </div>

                    <h1
                      className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight mb-4 leading-tight font-sans"
                      style={{ color: themeStyles.hexText }}
                    >
                      {headline}
                    </h1>
                    <p
                      className="text-xs md:text-sm max-w-xl mb-7 leading-relaxed font-sans opacity-80"
                      style={{ color: themeStyles.hexText }}
                    >
                      {description}
                    </p>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        className="inline-flex items-center gap-2 rounded border px-4 py-2 text-xs font-mono font-semibold transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: themeStyles.hexPrimary,
                          color: themeStyles.hexPrimaryForeground,
                          borderColor: themeStyles.hexPrimary,
                        }}
                      >
                        <span>{ctaText}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setViewMode('sandbox')}
                        className="inline-flex items-center gap-2 rounded border px-4 py-2 text-xs font-mono font-medium transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: themeStyles.hexPanel,
                          borderColor: themeStyles.hexBorder,
                          color: themeStyles.hexText,
                        }}
                      >
                        <Code2 className="h-3.5 w-3.5" style={{ color: themeStyles.hexPrimary }} />
                        <span>{secondaryCta || 'Inspect Sandbox Iframe'}</span>
                      </button>
                    </div>
                  </div>

                  {heroImage?.url && !heroImage.url.startsWith('inline-svg') && (
                    <div
                      className="w-full md:w-72 rounded border overflow-hidden shrink-0"
                      style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={heroImage.url}
                        alt={heroImage.alt || brandName}
                        className="w-full h-48 object-cover opacity-90"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Full Multi-Section Target Reconstruction */}
              {featureSections.map((comp, idx) => {
                const sn = parseSnippet(comp);
                const secHeading = decodeHtmlEntities(sn.heading || comp.name.replace(/([A-Z])/g, ' $1').trim());
                const secEyebrow = decodeHtmlEntities(sn.eyebrow || comp.category.toUpperCase());
                const secBody = decodeHtmlEntities(sn.body || comp.description || '');
                const items: Array<{ title: string; description: string; image?: string }> = Array.isArray(sn.items)
                  ? sn.items
                  : [];
                const secImages: Array<{ url: string; alt?: string }> = Array.isArray(sn.images) ? sn.images : [];
                const secCta: { text: string; href: string } | undefined = sn.cta;
                const altBg = idx % 2 === 1 ? themeStyles.hexPanel : themeStyles.hexBg;
                const cardBg = idx % 2 === 1 ? themeStyles.hexBg : themeStyles.hexPanel;

                return (
                  <section
                    key={comp.id || idx}
                    className="py-12 md:py-16 px-6 border-b"
                    style={{ backgroundColor: altBg, borderColor: themeStyles.hexBorder }}
                  >
                    <div className="max-w-5xl mx-auto">
                      <div className={secImages[0]?.url && items.length === 0 ? 'flex flex-col md:flex-row items-start md:items-center justify-between gap-8' : ''}>
                        <div className="max-w-2xl">
                          <div
                            className="text-[10px] font-mono uppercase tracking-widest mb-1.5"
                            style={{ color: themeStyles.hexPrimary }}
                          >
                            {secEyebrow} // 0{idx + 1}
                          </div>
                          <h2 className="text-lg md:text-2xl font-semibold tracking-tight font-mono mb-2.5" style={{ color: themeStyles.hexText }}>
                            {secHeading}
                          </h2>
                          {secBody && (
                            <p className="text-xs md:text-sm leading-relaxed font-sans opacity-80" style={{ color: themeStyles.hexText }}>
                              {secBody}
                            </p>
                          )}
                          {secCta?.text && items.length === 0 && (
                            <div className="mt-5">
                              <button
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border text-xs font-mono font-semibold"
                                style={{
                                  backgroundColor: themeStyles.hexPrimary,
                                  color: themeStyles.hexPrimaryForeground,
                                  borderColor: themeStyles.hexPrimary,
                                }}
                              >
                                <span>{decodeHtmlEntities(secCta.text)}</span>
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>

                        {secImages[0]?.url && items.length === 0 && (
                          <div
                            className="w-full md:w-72 rounded border overflow-hidden shrink-0"
                            style={{ backgroundColor: cardBg, borderColor: themeStyles.hexBorder }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={secImages[0].url}
                              alt={decodeHtmlEntities(secImages[0].alt || secHeading)}
                              className="w-full h-44 object-cover opacity-90"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {items.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mt-8">
                          {items.slice(0, 6).map((item, itemIdx) => (
                            <div
                              key={itemIdx}
                              className="p-5 rounded border flex flex-col justify-between transition-colors"
                              style={{ backgroundColor: cardBg, borderColor: themeStyles.hexBorder }}
                            >
                              <div>
                                <div className="text-[10px] font-mono mb-2" style={{ color: themeStyles.hexPrimary }}>
                                  0{itemIdx + 1}
                                </div>
                                <h3 className="font-semibold text-xs md:text-sm mb-1.5 font-mono" style={{ color: themeStyles.hexText }}>
                                  {decodeHtmlEntities(item.title)}
                                </h3>
                                <p className="text-xs leading-relaxed font-sans opacity-75">
                                  {decodeHtmlEntities(item.description)}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}

              {/* 4. Pricing Section (if present in blueprint) */}
              {hasPricing && (
                <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                  <div className="max-w-5xl mx-auto">
                    <div className="mb-6">
                      <div className="text-[10px] font-mono uppercase tracking-widest mb-1" style={{ color: themeStyles.hexPrimary }}>
                        Plans &amp; Capacity
                      </div>
                      <h2 className="text-lg font-semibold font-mono" style={{ color: themeStyles.hexText }}>
                        Subscription Tiers
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                      {[
                        { name: 'Starter', price: '$29', desc: 'Core architecture & single deployment.', feats: ['Standard modules', 'Next.js output'] },
                        { name: 'Pro', price: '$89', popular: true, desc: 'Full stack synthesis & custom theming.', feats: ['Unlimited sections', 'Priority support'] },
                        { name: 'Enterprise', price: 'Custom', desc: 'Dedicated infrastructure & SLA.', feats: ['Custom integrations', 'Dedicated SLA'] },
                      ].map((tier, idx) => (
                        <div
                          key={idx}
                          className="p-5 rounded border flex flex-col justify-between"
                          style={{
                            backgroundColor: themeStyles.hexPanel,
                            borderColor: tier.popular ? themeStyles.hexPrimary : themeStyles.hexBorder,
                          }}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-mono text-xs font-bold">{tier.name}</span>
                              {tier.popular && (
                                <span
                                  className="text-[9px] font-mono px-1.5 py-0.5 rounded font-semibold"
                                  style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                                >
                                  POPULAR
                                </span>
                              )}
                            </div>
                            <div className="text-2xl font-bold font-mono mb-2" style={{ color: themeStyles.hexPrimary }}>
                              {tier.price}
                            </div>
                            <p className="text-xs opacity-75 mb-4">{tier.desc}</p>
                            <ul className="space-y-1.5 mb-5 text-xs opacity-85">
                              {tier.feats.map((f, fi) => (
                                <li key={fi} className="flex items-center gap-2">
                                  <Check className="h-3 w-3" style={{ color: themeStyles.hexPrimary }} />
                                  <span>{f}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <button
                            className="w-full py-1.5 rounded font-mono text-xs font-semibold border"
                            style={{
                              backgroundColor: tier.popular ? themeStyles.hexPrimary : themeStyles.hexBg,
                              color: tier.popular ? themeStyles.hexPrimaryForeground : themeStyles.hexText,
                              borderColor: tier.popular ? themeStyles.hexPrimary : themeStyles.hexBorder,
                            }}
                          >
                            {ctaText}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 5. FAQ Section (if present in blueprint) */}
              {hasFaq && (
                <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                  <div className="max-w-3xl mx-auto">
                    <div className="mb-6">
                      <div className="text-[10px] font-mono uppercase tracking-widest mb-1" style={{ color: themeStyles.hexPrimary }}>
                        Documentation
                      </div>
                      <h2 className="text-lg font-semibold font-mono" style={{ color: themeStyles.hexText }}>
                        Frequently Asked Questions
                      </h2>
                    </div>
                    <div className="space-y-2.5">
                      {[
                        {
                          q: `How does ${brandName} work in production?`,
                          a: 'It integrates directly with your existing stack and exports clean TypeScript & Tailwind components.',
                        },
                        {
                          q: 'Can I customize the theme and sections?',
                          a: 'Yes — every design token, section, and route can be modified via chat or the customizer.',
                        },
                      ].map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded border overflow-hidden"
                          style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                        >
                          <button
                            onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                            className="w-full px-4 py-3 flex items-center justify-between text-left text-xs font-mono font-semibold"
                          >
                            <span>{item.q}</span>
                            <ChevronDown
                              className={`h-3.5 w-3.5 transition-transform ${openFaqIdx === idx ? 'rotate-180' : ''}`}
                              style={{ color: themeStyles.hexPrimary }}
                            />
                          </button>
                          {openFaqIdx === idx && (
                            <div className="px-4 pb-3 text-xs opacity-75 font-sans">{item.a}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 6. Contact Section (if present in blueprint) */}
              {hasContact && (
                <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                  <div className="max-w-2xl mx-auto">
                    <div className="mb-6">
                      <div className="text-[10px] font-mono uppercase tracking-widest mb-1" style={{ color: themeStyles.hexPrimary }}>
                        Get In Touch
                      </div>
                      <h2 className="text-lg font-semibold font-mono flex items-center gap-2">
                        <Mail className="h-4 w-4" style={{ color: themeStyles.hexPrimary }} />
                        <span>Contact {brandName}</span>
                      </h2>
                    </div>
                    {contactSubmitted ? (
                      <div
                        className="p-6 rounded border text-center text-xs font-mono"
                        style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexPrimary }}
                      >
                        Message received by {brandName}.
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setContactSubmitted(true);
                        }}
                        className="p-5 rounded border space-y-3"
                        style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                      >
                        <input
                          type="text"
                          required
                          placeholder="Your name"
                          className="w-full px-3 py-2 rounded border text-xs bg-transparent focus:outline-none"
                          style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                        />
                        <input
                          type="email"
                          required
                          placeholder="you@company.com"
                          className="w-full px-3 py-2 rounded border text-xs bg-transparent focus:outline-none"
                          style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded font-mono text-xs font-semibold"
                          style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                        >
                          Send Inquiry
                        </button>
                      </form>
                    )}
                  </div>
                </section>
              )}

              {/* 7. CallToAction Banner (if present) */}
              {ctaSection && (
                <section
                  className="py-12 px-6 border-b text-center"
                  style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                >
                  <h3 className="text-lg font-bold font-mono mb-2" style={{ color: themeStyles.hexText }}>
                    {decodeHtmlEntities(parseSnippet(ctaSection).heading || `Deploy with ${brandName}`)}
                  </h3>
                  <p className="text-xs opacity-75 max-w-md mx-auto mb-5">
                    {decodeHtmlEntities(parseSnippet(ctaSection).body || ctaSection.description)}
                  </p>
                  <button
                    className="inline-flex items-center gap-2 rounded px-4 py-2 text-xs font-mono font-semibold"
                    style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                  >
                    <span>{ctaText}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </section>
              )}

              {/* 8. Reconstructed Footer */}
              <footer
                className="py-8 px-6 border-t text-xs font-mono opacity-85"
                style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}
              >
                <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="font-bold" style={{ color: themeStyles.hexPrimary }}>
                    {brandName}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-[11px]">
                    {footerLinks.map((l, idx) => (
                      <a
                        key={idx}
                        href={l.href}
                        onClick={(e) => e.preventDefault()}
                        className="opacity-75 hover:opacity-100 transition-opacity"
                      >
                        {l.text}
                      </a>
                    ))}
                  </div>
                  <p className="text-center sm:text-right opacity-65 text-[11px]">{footerText}</p>
                </div>
              </footer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
