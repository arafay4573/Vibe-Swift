"use client";

import React, { useState, useMemo, useEffect, useRef } from 'react';
import type { VibeBlueprint, GeneratedProject, VibeComponent, RouteBlueprint } from '@vibe-swift/core';
import { decodeHtmlEntities } from '@/lib/utils';
import { resolveThemeStyles } from '@/lib/theme-palettes';
import {
  Monitor,
  Tablet,
  Smartphone,
  ArrowRight,
  ArrowLeft,
  Menu,
  X,
  Code2,
  Eye,
  Check,
  Mail,
  ChevronDown,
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
  onInspectCode?: () => void;
}

function parseSnippet(comp?: VibeComponent): Record<string, any> {
  if (!comp?.rawSnippet) return {};
  try {
    return JSON.parse(comp.rawSnippet);
  } catch {
    return {};
  }
}

function normalizeRoutePath(href?: string): string {
  if (!href) return '/';
  if (href === '/' || href === '#') return '/';
  try {
    if (href.startsWith('http://') || href.startsWith('https://')) {
      return new URL(href).pathname || '/';
    }
  } catch {}
  if (href.startsWith('#')) {
    return `/${href.slice(1).toLowerCase()}`;
  }
  const clean = `/${href.replace(/^\//, '').split('?')[0].split('#')[0]}`;
  return clean || '/';
}

function InteractiveCanvasVisual({
  primaryColor,
  borderColor,
  panelColor,
  bgColor,
}: {
  primaryColor: string;
  borderColor: string;
  panelColor: string;
  bgColor: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let angle = 0;

    const nodes = Array.from({ length: 34 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 34);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        x: Math.cos(theta) * Math.sin(phi),
        y: Math.sin(theta) * Math.sin(phi),
        z: Math.cos(phi),
      };
    });

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 1.4;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 1.4;
    };
    canvas.addEventListener('mousemove', onMove);

    const render = () => {
      const w = (canvas.width = Math.max(240, canvas.offsetWidth) * (window.devicePixelRatio || 1));
      const h = (canvas.height = Math.max(180, canvas.offsetHeight) * (window.devicePixelRatio || 1));
      ctx.clearRect(0, 0, w, h);

      angle += 0.006;
      const rotY = angle + pointerX * 0.85;
      const rotX = 0.35 + pointerY * 0.6;
      const radius = Math.min(w, h) * 0.35;
      const cx = w / 2;
      const cy = h / 2;

      const projected = nodes.map((n) => {
        const x1 = n.x * Math.cos(rotY) - n.z * Math.sin(rotY);
        const z1 = n.x * Math.sin(rotY) + n.z * Math.cos(rotY);
        const y2 = n.y * Math.cos(rotX) - z1 * Math.sin(rotX);
        const z2 = n.y * Math.sin(rotX) + z1 * Math.cos(rotX);
        const scale = 2.2 / (2.8 - z2);
        return { x: cx + x1 * radius * scale, y: cy + y2 * radius * scale, z: z2, scale };
      });

      ctx.strokeStyle = primaryColor;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius * 0.88) {
            ctx.globalAlpha = Math.max(0.1, 0.38 * (1 - dist / (radius * 0.88)));
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.stroke();
          }
        }
      }

      for (const p of projected) {
        ctx.globalAlpha = Math.max(0.28, (p.z + 1.2) / 2.2);
        ctx.fillStyle = primaryColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5 * p.scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(render);
    };

    render();
    return () => {
      cancelAnimationFrame(animId);
      canvas.removeEventListener('mousemove', onMove);
    };
  }, [primaryColor]);

  return (
    <div
      className="relative w-full h-56 rounded-lg border overflow-hidden shadow-lg"
      style={{ backgroundColor: panelColor, borderColor }}
    >
      <canvas ref={canvasRef} className="w-full h-full block cursor-grab" />
      <div
        className="absolute bottom-2.5 left-2.5 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border"
        style={{ backgroundColor: bgColor, borderColor, color: primaryColor }}
      >
        Interactive 3D Mesh
      </div>
    </div>
  );
}

export function LiveReconstructedPreview({
  blueprint,
  project,
  brandOverrides,
  onInspectCode,
}: LiveReconstructedPreviewProps) {
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [viewMode, setViewMode] = useState<'visual' | 'sandbox'>('visual');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeRoute, setActiveRoute] = useState<string>('/');
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [modalSubmitted, setModalSubmitted] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);

  // Reset route & image state when cloning a new target
  useEffect(() => {
    setActiveRoute('/');
    setHeroImgFailed(false);
    setContactSubmitted(false);
    setIsContactModalOpen(false);
  }, [blueprint.id, blueprint.sourceTarget]);

  const containerWidth =
    device === 'desktop' ? 'w-full' : device === 'tablet' ? 'max-w-[768px]' : 'max-w-[390px]';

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
  const logoUrl: string | undefined = navSnippet.logoUrl;
  const logoSvg: string | undefined = navSnippet.logoSvg;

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
    footerSnippet.footerText || `${brandName} — All rights reserved`
  );

  const navLinks: Array<{ text: string; href: string }> = useMemo(() => {
    if (Array.isArray(navSnippet.links) && navSnippet.links.length > 0) {
      return navSnippet.links.slice(0, 6).map((l: any) => ({
        text: decodeHtmlEntities(l.text || 'Link'),
        href: normalizeRoutePath(l.href),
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
        href: normalizeRoutePath(l.href),
      }));
    }
    return navLinks;
  }, [footerSnippet, navLinks]);

  const themeStyles = useMemo(() => {
    return resolveThemeStyles(brandOverrides?.themePreset, blueprint.theme?.colors);
  }, [brandOverrides?.themePreset, blueprint.theme?.colors]);

  const siteFont = blueprint.theme?.typography?.fontSans || 'Inter, system-ui, sans-serif';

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

  // Resolve current sub-page route data
  const activeSubPage: RouteBlueprint | undefined = useMemo(() => {
    if (activeRoute === '/') return undefined;
    const exact = blueprint.routes.find((r) => normalizeRoutePath(r.path) === activeRoute);
    if (exact) return exact;
    const navMatch = navLinks.find((l) => l.href === activeRoute);
    const label = navMatch?.text || activeRoute.replace(/^\//, '').replace(/-/g, ' ');
    return {
      path: activeRoute,
      name: label,
      title: `${label} — ${brandName}`,
      description: `Explore ${label.toLowerCase()} capabilities, solutions, and architecture from ${brandName}.`,
      componentIds: [],
      isDynamic: false,
      sections: featureSections.slice(0, 3).map((c) => {
        const sn = parseSnippet(c);
        return {
          id: c.id,
          heading: sn.heading || c.name,
          eyebrow: sn.eyebrow || c.category,
          body: sn.body || c.description,
          type: c.category,
          items: sn.items || [],
          images: sn.images || [],
        };
      }),
    };
  }, [activeRoute, blueprint.routes, navLinks, brandName, featureSections]);

  const navigateTo = (href: string) => {
    const path = normalizeRoutePath(href);
    setActiveRoute(path);
    setMobileMenuOpen(false);
    setContactSubmitted(false);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Build standalone sandbox HTML with working multi-page navigation, contact modal, and 3D canvas
  const sandboxHtml = useMemo(() => {
    const c = themeStyles;
    const routesHtml = navLinks
      .map(
        (l) =>
          `<button onclick="window.__nav('${l.href}')" class="text-sm font-medium transition-opacity hover:opacity-100 opacity-80 bg-transparent border-0 cursor-pointer" style="color: ${c.hexText};">${l.text}</button>`
      )
      .join('');

    const renderSectionCards = (sectionsList: Array<any>) =>
      sectionsList
        .map((sec, idx) => {
          const secHeading = decodeHtmlEntities(sec.heading || 'Section');
          const secEyebrow = decodeHtmlEntities(sec.eyebrow || sec.type || 'FEATURE');
          const secBody = decodeHtmlEntities(sec.body || '');
          const items: Array<any> = Array.isArray(sec.items) ? sec.items : [];
          const secImages: Array<any> = Array.isArray(sec.images) ? sec.images : [];
          const altBg = idx % 2 === 1 ? c.hexPanel : c.hexBg;
          const cardBg = idx % 2 === 1 ? c.hexBg : c.hexPanel;

          const itemsHtml = items.length > 0
            ? `<div class="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
                ${items.slice(0, 6).map((it) => `
                  <div class="rounded-lg border overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5" style="background-color: ${cardBg}; border-color: ${c.hexBorder};">
                    ${it.image ? `<img src="${it.image}" alt="${decodeHtmlEntities(it.title)}" class="w-full h-40 object-cover border-b" style="border-color: ${c.hexBorder};" onerror="this.style.display='none'" />` : ''}
                    <div class="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 class="font-semibold text-base mb-2" style="color: ${c.hexText};">${decodeHtmlEntities(it.title)}</h3>
                        <p class="text-sm leading-relaxed opacity-75" style="color: ${c.hexText};">${decodeHtmlEntities(it.description)}</p>
                      </div>
                      ${it.linkText ? `<button onclick="window.__nav('${normalizeRoutePath(it.linkHref || '/contact')}')" class="mt-4 text-left text-xs font-semibold bg-transparent border-0 cursor-pointer" style="color: ${c.hexPrimary};">${decodeHtmlEntities(it.linkText)} &rarr;</button>` : ''}
                    </div>
                  </div>`).join('')}
              </div>`
            : '';

          const imageHtml = items.length === 0 && secImages[0]?.url
            ? `<div class="md:w-80 shrink-0 rounded-lg border overflow-hidden shadow-md" style="border-color: ${c.hexBorder}; background-color: ${cardBg};">
                <img src="${secImages[0].url}" alt="${decodeHtmlEntities(secImages[0].alt || secHeading)}" class="w-full h-52 object-cover" onerror="this.style.display='none'" />
              </div>`
            : '';

          return `
        <section class="py-16 px-6 border-b" style="background-color: ${altBg}; border-color: ${c.hexBorder};">
          <div class="max-w-5xl mx-auto">
            <div class="${imageHtml ? 'flex flex-col md:flex-row items-start md:items-center justify-between gap-10' : ''}">
              <div class="max-w-2xl">
                <div class="text-xs font-semibold uppercase tracking-wider mb-2" style="color: ${c.hexPrimary};">${secEyebrow}</div>
                <h2 class="text-2xl md:text-3xl font-bold tracking-tight mb-3" style="color: ${c.hexText};">${secHeading}</h2>
                ${secBody ? `<p class="text-sm md:text-base leading-relaxed opacity-80" style="color: ${c.hexText};">${secBody}</p>` : ''}
              </div>
              ${imageHtml}
            </div>
            ${itemsHtml}
          </div>
        </section>`;
        })
        .join('');

    const homeSectionsData = featureSections.map((comp) => {
      const sn = parseSnippet(comp);
      return {
        heading: sn.heading || comp.name.replace(/([A-Z])/g, ' $1').trim(),
        eyebrow: sn.eyebrow || comp.category,
        body: sn.body || comp.description || '',
        items: sn.items || [],
        images: sn.images || [],
      };
    });

    const subPageViewsHtml = blueprint.routes
      .filter((r) => r.path !== '/')
      .map((r) => {
        const secs = Array.isArray(r.sections) && r.sections.length > 0 ? r.sections : homeSectionsData.slice(0, 2);
        const isContact = r.path.toLowerCase().includes('contact');
        return `
      <div data-route="${normalizeRoutePath(r.path)}" class="route-view hidden">
        <section class="py-14 px-6 border-b" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder};">
          <div class="max-w-5xl mx-auto">
            <button onclick="window.__nav('/')" class="text-xs font-semibold mb-4 inline-flex items-center gap-1 bg-transparent border-0 cursor-pointer" style="color: ${c.hexPrimary};">&larr; Back to Home</button>
            <h1 class="text-3xl md:text-5xl font-bold tracking-tight mb-3" style="color: ${c.hexText};">${decodeHtmlEntities(r.title)}</h1>
            <p class="text-sm md:text-base max-w-2xl opacity-80" style="color: ${c.hexText};">${decodeHtmlEntities(r.description)}</p>
          </div>
        </section>
        ${isContact ? `
        <section class="py-14 px-6 max-w-2xl mx-auto">
          <form onsubmit="event.preventDefault(); this.innerHTML='<div class=\\'p-6 rounded-lg border text-center text-sm font-semibold\\' style=\\'border-color:${c.hexPrimary}\\'>Message sent to ${brandName}!</div>'" class="p-6 rounded-lg border space-y-4" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder};">
            <input type="text" required placeholder="Your name" class="w-full px-3 py-2 rounded-md border text-sm bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
            <input type="email" required placeholder="you@company.com" class="w-full px-3 py-2 rounded-md border text-sm bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
            <textarea required rows="3" placeholder="Tell us about your project..." class="w-full px-3 py-2 rounded-md border text-sm bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};"></textarea>
            <button type="submit" class="theme-btn px-5 py-2.5 rounded-md text-xs font-semibold">Send Inquiry</button>
          </form>
        </section>` : ''}
        ${renderSectionCards(secs)}
      </div>`;
      })
      .join('');

    const footerLinksHtml = footerLinks
      .map((l) => `<button onclick="window.__nav('${l.href}')" class="hover:opacity-100 opacity-75 transition-opacity bg-transparent border-0 cursor-pointer" style="color: ${c.hexText};">${l.text}</button>`)
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${brandName}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { background-color: ${c.hexBg}; color: ${c.hexText}; font-family: ${siteFont}; margin: 0; padding: 0; }
    .theme-btn { background-color: ${c.hexPrimary}; color: ${c.hexPrimaryForeground}; border: 1px solid ${c.hexPrimary}; transition: opacity 0.15s ease; cursor: pointer; }
    .theme-btn:hover { opacity: 0.9; }
    .hidden { display: none; }
  </style>
</head>
<body class="min-h-screen antialiased">
  <header class="sticky top-0 z-50 backdrop-blur border-b px-6 py-4 flex items-center justify-between" style="background-color: ${c.hexBg}f2; border-color: ${c.hexBorder};">
    <button onclick="window.__nav('/')" class="flex items-center gap-2.5 bg-transparent border-0 cursor-pointer">
      ${logoUrl ? `<img src="${logoUrl}" alt="${brandName}" class="h-7 w-auto object-contain" onerror="this.style.display='none'" />` : logoSvg ? `<span class="inline-flex items-center">${logoSvg}</span>` : ''}
      <span class="text-base font-bold tracking-tight" style="color: ${c.hexText};">${brandName}</span>
    </button>
    <nav class="hidden md:flex items-center gap-7">${routesHtml}</nav>
    <button onclick="document.getElementById('cta-modal').classList.remove('hidden')" class="theme-btn px-4 py-2 rounded-md text-xs font-semibold">${ctaText}</button>
  </header>

  <div data-route="/" class="route-view">
    <section class="py-16 md:py-24 px-6 border-b" style="border-color: ${c.hexBorder};">
      <div class="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-10">
        <div class="flex-1">
          <h1 class="text-3xl md:text-5xl font-bold tracking-tight mb-5 leading-tight" style="color: ${c.hexText};">${headline}</h1>
          <p class="text-sm md:text-base max-w-2xl mb-8 leading-relaxed opacity-80" style="color: ${c.hexText};">${description}</p>
          <div class="flex flex-wrap items-center gap-3">
            <button onclick="document.getElementById('cta-modal').classList.remove('hidden')" class="theme-btn px-5 py-2.5 rounded-md text-sm font-semibold">${ctaText} &rarr;</button>
            <button onclick="window.__nav('${navLinks[1]?.href || '/services'}')" class="px-5 py-2.5 rounded-md border text-sm font-medium cursor-pointer" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder}; color: ${c.hexText};">${secondaryCta || 'Explore'}</button>
          </div>
        </div>
        <div class="w-full md:w-80 shrink-0">
          ${heroImage?.url && !heroImage.url.startsWith('inline-svg') ? `
            <div class="rounded-lg border overflow-hidden shadow-lg" style="border-color: ${c.hexBorder}; background-color: ${c.hexPanel};">
              <img src="${heroImage.url}" alt="${decodeHtmlEntities(heroImage.alt || brandName)}" class="w-full h-56 object-cover" onerror="this.parentElement.style.display='none'; document.getElementById('hero-3d-wrap').classList.remove('hidden');" />
            </div>
            <div id="hero-3d-wrap" class="hidden rounded-lg border p-5 space-y-2.5" style="border-color: ${c.hexBorder}; background-color: ${c.hexPanel};">
              <div class="text-[10px] font-mono uppercase tracking-wider" style="color: ${c.hexPrimary};">${blueprint.motionProfile?.inferredSceneType || 'webgl-mesh'}</div>
              <div class="text-xs opacity-80">Signals: ${(blueprint.motionProfile?.signals || ['CSS Transitions']).join(', ')}</div>
              <div class="text-[11px] font-mono opacity-65">3D &amp; Motion Scaffolds generated in src/components/</div>
            </div>
          ` : `
            <div id="hero-3d-wrap" class="rounded-lg border p-5 space-y-2.5" style="border-color: ${c.hexBorder}; background-color: ${c.hexPanel};">
              <div class="text-[10px] font-mono uppercase tracking-wider" style="color: ${c.hexPrimary};">${blueprint.motionProfile?.inferredSceneType || 'webgl-mesh'}</div>
              <div class="text-xs opacity-80">Signals: ${(blueprint.motionProfile?.signals || ['CSS Transitions']).join(', ')}</div>
              <div class="text-[11px] font-mono opacity-65">3D &amp; Motion Scaffolds generated in src/components/</div>
            </div>
          `}
        </div>
      </div>
    </section>
    ${renderSectionCards(homeSectionsData)}
  </div>

  ${subPageViewsHtml}

  <footer class="py-10 px-6 border-t text-xs" style="border-color: ${c.hexBorder}; color: ${c.hexText};">
    <div class="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
      <button onclick="window.__nav('/')" class="font-bold text-sm bg-transparent border-0 cursor-pointer" style="color: ${c.hexPrimary};">${brandName}</button>
      <div class="flex flex-wrap items-center gap-5">${footerLinksHtml}</div>
      <span class="opacity-65">${footerText}</span>
    </div>
  </footer>

  <!-- Interactive CTA Modal -->
  <div id="cta-modal" class="hidden fixed inset-0 z-50 flex items-center justify-center p-4" style="background-color: rgba(0,0,0,0.72);">
    <div class="w-full max-w-md rounded-lg border p-6 space-y-4" style="background-color: ${c.hexPanel}; border-color: ${c.hexBorder}; color: ${c.hexText};">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-bold">${ctaText} — ${brandName}</h3>
        <button onclick="document.getElementById('cta-modal').classList.add('hidden')" class="text-xs opacity-70 hover:opacity-100 bg-transparent border-0 cursor-pointer" style="color: ${c.hexText};">Close</button>
      </div>
      <form onsubmit="event.preventDefault(); this.innerHTML='<p class=\\'text-sm py-4 text-center font-semibold\\' style=\\'color:${c.hexPrimary}\\'>Request submitted to ${brandName}!</p>'" class="space-y-3">
        <input type="text" required placeholder="Your name" class="w-full px-3 py-2 rounded border text-xs bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
        <input type="email" required placeholder="you@company.com" class="w-full px-3 py-2 rounded border text-xs bg-transparent" style="border-color: ${c.hexBorder}; color: ${c.hexText};" />
        <button type="submit" class="theme-btn w-full py-2 rounded text-xs font-semibold">Submit Request</button>
      </form>
    </div>
  </div>

  <script>
    window.__nav = function(path) {
      var views = document.querySelectorAll('.route-view');
      var matched = false;
      views.forEach(function(v) {
        if (v.getAttribute('data-route') === path) { v.classList.remove('hidden'); matched = true; }
        else { v.classList.add('hidden'); }
      });
      if (!matched) { views[0] && views[0].classList.remove('hidden'); }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    (function() {
      var canvas = document.getElementById('hero-3d-canvas');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      var angle = 0;
      var nodes = [];
      for (var i = 0; i < 30; i++) {
        var phi = Math.acos(1 - (2 * (i + 0.5)) / 30);
        var theta = Math.PI * (1 + Math.sqrt(5)) * i;
        nodes.push({ x: Math.cos(theta) * Math.sin(phi), y: Math.sin(theta) * Math.sin(phi), z: Math.cos(phi) });
      }
      function draw() {
        var w = canvas.width = canvas.offsetWidth || 320;
        var h = canvas.height = canvas.offsetHeight || 224;
        ctx.clearRect(0, 0, w, h);
        angle += 0.007;
        var r = Math.min(w, h) * 0.35;
        var pts = nodes.map(function(n) {
          var x1 = n.x * Math.cos(angle) - n.z * Math.sin(angle);
          var z1 = n.x * Math.sin(angle) + n.z * Math.cos(angle);
          var s = 2.2 / (2.8 - z1);
          return { x: w/2 + x1 * r * s, y: h/2 + n.y * r * s };
        });
        ctx.strokeStyle = '${c.hexPrimary}';
        for (var i = 0; i < pts.length; i++) {
          for (var j = i + 1; j < pts.length; j++) {
            var d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
            if (d < r * 0.88) {
              ctx.globalAlpha = 0.28 * (1 - d / (r * 0.88));
              ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke();
            }
          }
        }
        ctx.fillStyle = '${c.hexPrimary}';
        ctx.globalAlpha = 0.85;
        pts.forEach(function(p) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2); ctx.fill(); });
        requestAnimationFrame(draw);
      }
      draw();
    })();
  </script>
</body>
</html>`;
  }, [blueprint.routes, navLinks, footerLinks, featureSections, brandName, logoUrl, logoSvg, headline, description, ctaText, secondaryCta, heroImage, footerText, themeStyles, siteFont]);

  const baseDisplayUrl = (decodeHtmlEntities(blueprint.sourceTarget) || 'https://studio.theswifters.com').replace(/\/$/, '');
  const fullAddressUrl = activeRoute === '/' ? baseDisplayUrl : `${baseDisplayUrl}${activeRoute}`;

  return (
    <div className="flex flex-col gap-3">
      {/* The Swifters Studio Viewport & Mode Bar */}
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
            {blueprint.theme?.darkMode === false ? 'Target Light Theme' : themeStyles.label}
          </span>
        </div>
      </div>

      {/* Studio Hardware Frame */}
      <div className="flex justify-center bg-black/60 p-4 rounded border border-zinc-800/90 min-h-[580px] overflow-x-auto">
        <div
          className={`${containerWidth} transition-all duration-200 rounded border border-zinc-800 shadow-2xl flex flex-col overflow-hidden relative`}
          style={{
            backgroundColor: themeStyles.hexBg,
            color: themeStyles.hexText,
            fontFamily: siteFont,
          }}
        >
          {/* Studio Browser Chrome Bar with Live Address & Route Back Button */}
          <div className="h-9 bg-zinc-950 border-b border-zinc-800 px-3 flex items-center justify-between text-xs text-zinc-400 select-none font-mono gap-2">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-zinc-700" />
                <span className="h-2 w-2 rounded-full bg-zinc-700" />
                <span className="h-2 w-2 rounded-full bg-zinc-700" />
              </div>
              {activeRoute !== '/' && viewMode === 'visual' && (
                <button
                  onClick={() => navigateTo('/')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-300 hover:text-white"
                >
                  <ArrowLeft className="h-2.5 w-2.5" />
                  <span>Home</span>
                </button>
              )}
            </div>
            <div className="bg-zinc-900 px-3 py-0.5 rounded border border-zinc-800 text-[10px] text-zinc-300 truncate max-w-[360px]">
              {fullAddressUrl}
            </div>
            <div className="text-[10px] font-mono flex items-center gap-1.5 text-zinc-300 shrink-0">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: themeStyles.hexPrimary }} />
              <span>{viewMode === 'sandbox' ? 'IFRAME LIVE' : 'STUDIO LIVE'}</span>
            </div>
          </div>

          {/* Interactive Route Tabs Bar */}
          {viewMode === 'visual' && blueprint.routes.length > 1 && (
            <div className="bg-zinc-950/90 border-b border-zinc-800/80 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto font-mono text-[10px]">
              {blueprint.routes.map((r) => {
                const rPath = normalizeRoutePath(r.path);
                const isActive = activeRoute === rPath;
                return (
                  <button
                    key={r.path}
                    onClick={() => navigateTo(rPath)}
                    className={`px-2 py-0.5 rounded border transition-colors shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-zinc-800 text-white border-zinc-600 font-semibold'
                        : 'bg-zinc-900/50 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                    }`}
                  >
                    {rPath === '/' ? 'Home (/)' : rPath}
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'sandbox' ? (
            <div className="flex-1 min-h-[660px]" style={{ backgroundColor: themeStyles.hexBg }}>
              <iframe
                title="Live Sandbox Preview"
                srcDoc={sandboxHtml}
                className="w-full h-[660px] border-0"
                sandbox="allow-scripts allow-same-origin"
              />
            </div>
          ) : (
            <div
              ref={viewportRef}
              className="flex-1 overflow-y-auto max-h-[680px]"
              style={{ backgroundColor: themeStyles.hexBg, color: themeStyles.hexText }}
            >
              {/* 1. Target Site Navbar */}
              <header
                className="sticky top-0 z-40 backdrop-blur border-b px-6 py-3.5 flex items-center justify-between"
                style={{
                  backgroundColor: `${themeStyles.hexBg}ee`,
                  borderColor: themeStyles.hexBorder,
                }}
              >
                <button
                  onClick={() => navigateTo('/')}
                  className="flex items-center gap-2.5 text-left cursor-pointer"
                >
                  {logoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={logoUrl}
                      alt={brandName}
                      className="h-6 w-auto object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : logoSvg ? (
                    <span className="inline-flex items-center" dangerouslySetInnerHTML={{ __html: logoSvg }} />
                  ) : null}
                  <span className="text-sm font-bold tracking-tight" style={{ color: themeStyles.hexText }}>
                    {brandName}
                  </span>
                </button>

                <div className="hidden md:flex items-center gap-6 text-xs font-medium">
                  {navLinks.map((link, idx) => {
                    const isActive = activeRoute === link.href;
                    return (
                      <button
                        key={idx}
                        onClick={() => navigateTo(link.href)}
                        className={`transition-opacity cursor-pointer ${isActive ? 'opacity-100 font-semibold underline underline-offset-4' : 'opacity-80 hover:opacity-100'}`}
                        style={{ color: isActive ? themeStyles.hexPrimary : themeStyles.hexText }}
                      >
                        {link.text}
                      </button>
                    );
                  })}
                </div>

                <div className="hidden md:flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      setModalSubmitted(false);
                      setIsContactModalOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-md text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: themeStyles.hexPrimary,
                      color: themeStyles.hexPrimaryForeground,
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
                  className="md:hidden px-6 py-3 space-y-2 border-b text-xs"
                  style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                >
                  {navLinks.map((l, idx) => (
                    <button
                      key={idx}
                      onClick={() => navigateTo(l.href)}
                      className="block w-full text-left py-1 opacity-85 hover:opacity-100"
                    >
                      {l.text}
                    </button>
                  ))}
                </div>
              )}

              {/* Sub-Page View when activeRoute !== '/' */}
              {activeSubPage ? (
                <div>
                  <section
                    className="py-14 px-6 border-b"
                    style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                  >
                    <div className="max-w-5xl mx-auto">
                      <button
                        onClick={() => navigateTo('/')}
                        className="text-xs font-semibold mb-4 inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                        style={{ color: themeStyles.hexPrimary }}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Home / {decodeHtmlEntities(activeSubPage.name)}</span>
                      </button>
                      <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-3" style={{ color: themeStyles.hexText }}>
                        {decodeHtmlEntities(activeSubPage.title)}
                      </h1>
                      <p className="text-sm md:text-base max-w-2xl opacity-80" style={{ color: themeStyles.hexText }}>
                        {decodeHtmlEntities(activeSubPage.description)}
                      </p>
                    </div>
                  </section>

                  {activeRoute.toLowerCase().includes('contact') && (
                    <section className="py-12 px-6 border-b" style={{ borderColor: themeStyles.hexBorder }}>
                      <div className="max-w-2xl mx-auto">
                        {contactSubmitted ? (
                          <div
                            className="p-6 rounded-lg border text-center text-sm font-medium"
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
                            className="p-6 rounded-lg border space-y-4"
                            style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                          >
                            <h2 className="text-lg font-bold">Send a Message to {brandName}</h2>
                            <input
                              type="text"
                              required
                              placeholder="Your name"
                              className="w-full px-3.5 py-2.5 rounded-md border text-xs bg-transparent focus:outline-none"
                              style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                            />
                            <input
                              type="email"
                              required
                              placeholder="you@company.com"
                              className="w-full px-3.5 py-2.5 rounded-md border text-xs bg-transparent focus:outline-none"
                              style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                            />
                            <textarea
                              rows={3}
                              required
                              placeholder="Tell us about your project..."
                              className="w-full px-3.5 py-2.5 rounded-md border text-xs bg-transparent focus:outline-none resize-none"
                              style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                            />
                            <button
                              type="submit"
                              className="px-5 py-2.5 rounded-md text-xs font-semibold cursor-pointer"
                              style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                            >
                              Send Inquiry
                            </button>
                          </form>
                        )}
                      </div>
                    </section>
                  )}

                  {(activeSubPage.sections || []).map((sec, idx) => {
                    const items = Array.isArray(sec.items) ? sec.items : [];
                    const altBg = idx % 2 === 1 ? themeStyles.hexPanel : themeStyles.hexBg;
                    const cardBg = idx % 2 === 1 ? themeStyles.hexBg : themeStyles.hexPanel;
                    return (
                      <section
                        key={idx}
                        className="py-12 px-6 border-b"
                        style={{ backgroundColor: altBg, borderColor: themeStyles.hexBorder }}
                      >
                        <div className="max-w-5xl mx-auto">
                          <div className="max-w-2xl mb-6">
                            <div className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: themeStyles.hexPrimary }}>
                              {decodeHtmlEntities(sec.eyebrow || sec.type || 'MODULE')}
                            </div>
                            <h2 className="text-xl md:text-2xl font-bold mb-2">{decodeHtmlEntities(sec.heading)}</h2>
                            {sec.body && <p className="text-xs md:text-sm opacity-80">{decodeHtmlEntities(sec.body)}</p>}
                          </div>
                          {items.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                              {items.slice(0, 6).map((item, i) => (
                                <div
                                  key={i}
                                  className="rounded-lg border p-5 flex flex-col justify-between"
                                  style={{ backgroundColor: cardBg, borderColor: themeStyles.hexBorder }}
                                >
                                  <div>
                                    <h3 className="font-semibold text-sm mb-1.5">{decodeHtmlEntities(item.title)}</h3>
                                    <p className="text-xs opacity-75 leading-relaxed">{decodeHtmlEntities(item.description)}</p>
                                  </div>
                                  {item.linkText && (
                                    <button
                                      onClick={() => navigateTo(item.linkHref || '/contact')}
                                      className="mt-4 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                                      style={{ color: themeStyles.hexPrimary }}
                                    >
                                      <span>{decodeHtmlEntities(item.linkText)}</span>
                                      <ArrowRight className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                /* Home Page View */
                <>
                  {/* 2. Target Site Hero with Interactive 3D Visual / Media */}
                  <section
                    className="py-14 md:py-20 px-6 border-b"
                    style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}
                  >
                    <div className="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-10">
                      <div className="flex-1">
                        <h1
                          className="text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight mb-4 leading-tight"
                          style={{ color: themeStyles.hexText }}
                        >
                          {headline}
                        </h1>
                        <p
                          className="text-sm md:text-base max-w-xl mb-7 leading-relaxed opacity-80"
                          style={{ color: themeStyles.hexText }}
                        >
                          {description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            onClick={() => {
                              setModalSubmitted(false);
                              setIsContactModalOpen(true);
                            }}
                            className="inline-flex items-center gap-2 rounded-md px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                            style={{
                              backgroundColor: themeStyles.hexPrimary,
                              color: themeStyles.hexPrimaryForeground,
                            }}
                          >
                            <span>{ctaText}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => navigateTo(navLinks[1]?.href || '/services')}
                            className="inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                            style={{
                              backgroundColor: themeStyles.hexPanel,
                              borderColor: themeStyles.hexBorder,
                              color: themeStyles.hexText,
                            }}
                          >
                            <span>{secondaryCta || 'Explore'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="w-full md:w-80 shrink-0">
                        {heroImage?.url && !heroImage.url.startsWith('inline-svg') && !heroImgFailed ? (
                          <div
                            className="rounded-lg border overflow-hidden shadow-lg"
                            style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={heroImage.url}
                              alt={heroImage.alt || brandName}
                              className="w-full h-56 object-cover"
                              onError={() => setHeroImgFailed(true)}
                            />
                          </div>
                        ) : (
                          <div
                            className="rounded-lg border p-5 space-y-3 shadow-lg"
                            style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border"
                                style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexPrimary }}
                              >
                                {blueprint.motionProfile?.inferredSceneType || 'webgl-mesh'}
                              </span>
                              <span className="text-[10px] font-mono opacity-60">
                                {blueprint.motionProfile?.has3D ? '3D Detected' : 'Motion Ready'}
                              </span>
                            </div>
                            <p className="text-xs opacity-80 leading-relaxed">
                              Detected signals:{' '}
                              <span className="font-semibold">
                                {(blueprint.motionProfile?.signals || ['CSS Transitions']).join(', ')}
                              </span>
                            </p>
                            <div className="text-[11px] font-mono opacity-70 space-y-1">
                              <div>• src/data/site-blueprint.ts</div>
                              <div>• src/components/ThreeSceneScaffold.tsx</div>
                              <div>• src/components/MotionSections.tsx</div>
                              <div>• src/styles/motion.css</div>
                            </div>
                            {onInspectCode && (
                              <button
                                onClick={onInspectCode}
                                className="w-full py-2 rounded-md text-xs font-mono font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
                                style={{
                                  backgroundColor: themeStyles.hexPrimary,
                                  color: themeStyles.hexPrimaryForeground,
                                }}
                              >
                                <Code2 className="h-3.5 w-3.5" />
                                <span>Inspect 3D &amp; Blueprint Code</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 3. Ordered Target Site Sections */}
                  {featureSections.map((comp, idx) => {
                    const sn = parseSnippet(comp);
                    const secHeading = decodeHtmlEntities(sn.heading || comp.name.replace(/([A-Z])/g, ' $1').trim());
                    const secEyebrow = decodeHtmlEntities(sn.eyebrow || comp.category);
                    const secBody = decodeHtmlEntities(sn.body || comp.description || '');
                    const items: Array<{ title: string; description: string; image?: string; linkText?: string; linkHref?: string }> =
                      Array.isArray(sn.items) ? sn.items : [];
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
                          <div className={secImages[0]?.url && items.length === 0 ? 'flex flex-col md:flex-row items-start md:items-center justify-between gap-10' : ''}>
                            <div className="max-w-2xl">
                              <div
                                className="text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                                style={{ color: themeStyles.hexPrimary }}
                              >
                                {secEyebrow}
                              </div>
                              <h2 className="text-xl md:text-2xl font-bold tracking-tight mb-2.5" style={{ color: themeStyles.hexText }}>
                                {secHeading}
                              </h2>
                              {secBody && (
                                <p className="text-xs md:text-sm leading-relaxed opacity-80" style={{ color: themeStyles.hexText }}>
                                  {secBody}
                                </p>
                              )}
                              {secCta?.text && items.length === 0 && (
                                <div className="mt-5">
                                  <button
                                    onClick={() => navigateTo(secCta.href || '/contact')}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
                                    style={{
                                      backgroundColor: themeStyles.hexPrimary,
                                      color: themeStyles.hexPrimaryForeground,
                                    }}
                                  >
                                    <span>{decodeHtmlEntities(secCta.text)}</span>
                                    <ArrowRight className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {secImages[0]?.url && items.length === 0 && (
                              <div
                                className="w-full md:w-80 rounded-lg border overflow-hidden shrink-0 shadow-md"
                                style={{ backgroundColor: cardBg, borderColor: themeStyles.hexBorder }}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={secImages[0].url}
                                  alt={decodeHtmlEntities(secImages[0].alt || secHeading)}
                                  className="w-full h-48 object-cover"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none';
                                  }}
                                />
                              </div>
                            )}
                          </div>

                          {items.length > 0 && (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
                              {items.slice(0, 6).map((item, itemIdx) => (
                                <div
                                  key={itemIdx}
                                  className="rounded-lg border overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-0.5 hover:shadow-md"
                                  style={{ backgroundColor: cardBg, borderColor: themeStyles.hexBorder }}
                                >
                                  {item.image && (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={item.image}
                                      alt={decodeHtmlEntities(item.title)}
                                      className="w-full h-36 object-cover border-b"
                                      style={{ borderColor: themeStyles.hexBorder }}
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                      }}
                                    />
                                  )}
                                  <div className="p-5 flex-1 flex flex-col justify-between">
                                    <div>
                                      <h3 className="font-semibold text-sm mb-1.5" style={{ color: themeStyles.hexText }}>
                                        {decodeHtmlEntities(item.title)}
                                      </h3>
                                      <p className="text-xs leading-relaxed opacity-75">
                                        {decodeHtmlEntities(item.description)}
                                      </p>
                                    </div>
                                    {item.linkText && (
                                      <button
                                        onClick={() => navigateTo(item.linkHref || '/contact')}
                                        className="mt-4 inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                                        style={{ color: themeStyles.hexPrimary }}
                                      >
                                        <span>{decodeHtmlEntities(item.linkText)}</span>
                                        <ArrowRight className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </section>
                    );
                  })}

                  {/* 4. Pricing Section */}
                  {hasPricing && (
                    <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                      <div className="max-w-5xl mx-auto">
                        <div className="mb-6">
                          <div className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: themeStyles.hexPrimary }}>
                            Plans
                          </div>
                          <h2 className="text-xl font-bold" style={{ color: themeStyles.hexText }}>
                            Plans &amp; Pricing
                          </h2>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                          {[
                            { name: 'Starter', price: '$29', desc: 'Core capabilities & single deployment.', feats: ['Standard modules', 'Next.js output'] },
                            { name: 'Pro', price: '$89', popular: true, desc: 'Full platform & custom theming.', feats: ['Unlimited sections', 'Priority support'] },
                            { name: 'Enterprise', price: 'Custom', desc: 'Dedicated infrastructure & SLA.', feats: ['Custom integrations', 'Dedicated SLA'] },
                          ].map((tier, idx) => (
                            <div
                              key={idx}
                              className="p-5 rounded-lg border flex flex-col justify-between"
                              style={{
                                backgroundColor: themeStyles.hexPanel,
                                borderColor: tier.popular ? themeStyles.hexPrimary : themeStyles.hexBorder,
                              }}
                            >
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-sm font-bold">{tier.name}</span>
                                  {tier.popular && (
                                    <span
                                      className="text-[10px] px-2 py-0.5 rounded font-semibold"
                                      style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                                    >
                                      POPULAR
                                    </span>
                                  )}
                                </div>
                                <div className="text-2xl font-bold mb-2" style={{ color: themeStyles.hexPrimary }}>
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
                                onClick={() => {
                                  setModalSubmitted(false);
                                  setIsContactModalOpen(true);
                                }}
                                className="w-full py-2 rounded-md text-xs font-semibold border cursor-pointer"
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

                  {/* 5. FAQ Section */}
                  {hasFaq && (
                    <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                      <div className="max-w-3xl mx-auto">
                        <h2 className="text-xl font-bold mb-6" style={{ color: themeStyles.hexText }}>
                          Frequently Asked Questions
                        </h2>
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
                              className="rounded-lg border overflow-hidden"
                              style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                            >
                              <button
                                onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                                className="w-full px-4 py-3 flex items-center justify-between text-left text-xs font-semibold cursor-pointer"
                              >
                                <span>{item.q}</span>
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform ${openFaqIdx === idx ? 'rotate-180' : ''}`}
                                  style={{ color: themeStyles.hexPrimary }}
                                />
                              </button>
                              {openFaqIdx === idx && <div className="px-4 pb-3 text-xs opacity-75">{item.a}</div>}
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  )}

                  {/* 6. Contact Section */}
                  {hasContact && (
                    <section className="py-12 px-6 border-b" style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}>
                      <div className="max-w-2xl mx-auto">
                        <h2 className="text-xl font-bold mb-6 flex items-center gap-2">
                          <Mail className="h-4 w-4" style={{ color: themeStyles.hexPrimary }} />
                          <span>Contact {brandName}</span>
                        </h2>
                        {contactSubmitted ? (
                          <div
                            className="p-6 rounded-lg border text-center text-xs font-medium"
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
                            className="p-5 rounded-lg border space-y-3"
                            style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                          >
                            <input
                              type="text"
                              required
                              placeholder="Your name"
                              className="w-full px-3 py-2 rounded-md border text-xs bg-transparent focus:outline-none"
                              style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                            />
                            <input
                              type="email"
                              required
                              placeholder="you@company.com"
                              className="w-full px-3 py-2 rounded-md border text-xs bg-transparent focus:outline-none"
                              style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                            />
                            <button
                              type="submit"
                              className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
                              style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                            >
                              Send Inquiry
                            </button>
                          </form>
                        )}
                      </div>
                    </section>
                  )}

                  {/* 7. CallToAction Banner */}
                  {ctaSection && (
                    <section
                      className="py-14 px-6 border-b text-center"
                      style={{ backgroundColor: themeStyles.hexPanel, borderColor: themeStyles.hexBorder }}
                    >
                      <h3 className="text-xl font-bold mb-2" style={{ color: themeStyles.hexText }}>
                        {decodeHtmlEntities(parseSnippet(ctaSection).heading || `Start with ${brandName}`)}
                      </h3>
                      <p className="text-xs opacity-75 max-w-md mx-auto mb-5">
                        {decodeHtmlEntities(parseSnippet(ctaSection).body || ctaSection.description)}
                      </p>
                      <button
                        onClick={() => {
                          setModalSubmitted(false);
                          setIsContactModalOpen(true);
                        }}
                        className="inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-xs font-semibold cursor-pointer"
                        style={{ backgroundColor: themeStyles.hexPrimary, color: themeStyles.hexPrimaryForeground }}
                      >
                        <span>{ctaText}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </section>
                  )}
                </>
              )}

              {/* 8. Target Site Footer */}
              <footer
                className="py-10 px-6 border-t text-xs opacity-85"
                style={{ backgroundColor: themeStyles.hexBg, borderColor: themeStyles.hexBorder }}
              >
                <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                  <button
                    onClick={() => navigateTo('/')}
                    className="font-bold text-sm cursor-pointer"
                    style={{ color: themeStyles.hexPrimary }}
                  >
                    {brandName}
                  </button>
                  <div className="flex flex-wrap items-center justify-center gap-5">
                    {footerLinks.map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => navigateTo(l.href)}
                        className="opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        {l.text}
                      </button>
                    ))}
                  </div>
                  <p className="text-center sm:text-right opacity-65">{footerText}</p>
                </div>
              </footer>
            </div>
          )}

          {/* Interactive CTA / Contact Modal inside STUDIO UI */}
          {isContactModalOpen && viewMode === 'visual' && (
            <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
              <div
                className="w-full max-w-md rounded-lg border p-6 space-y-4 shadow-2xl"
                style={{
                  backgroundColor: themeStyles.hexPanel,
                  borderColor: themeStyles.hexBorder,
                  color: themeStyles.hexText,
                }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">
                    {ctaText} — {brandName}
                  </h3>
                  <button
                    onClick={() => setIsContactModalOpen(false)}
                    className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {modalSubmitted ? (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-sm font-semibold" style={{ color: themeStyles.hexPrimary }}>
                      Request submitted to {brandName}
                    </p>
                    <p className="text-xs opacity-75">We will get back to you shortly.</p>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setModalSubmitted(true);
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Your name"
                      className="w-full px-3 py-2 rounded-md border text-xs bg-transparent focus:outline-none"
                      style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                    />
                    <input
                      type="email"
                      required
                      placeholder="you@company.com"
                      className="w-full px-3 py-2 rounded-md border text-xs bg-transparent focus:outline-none"
                      style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                    />
                    <textarea
                      rows={3}
                      placeholder="Project details..."
                      className="w-full px-3 py-2 rounded-md border text-xs bg-transparent focus:outline-none resize-none"
                      style={{ borderColor: themeStyles.hexBorder, color: themeStyles.hexText }}
                    />
                    <button
                      type="submit"
                      className="w-full py-2 rounded-md text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: themeStyles.hexPrimary,
                        color: themeStyles.hexPrimaryForeground,
                      }}
                    >
                      Submit Request
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
