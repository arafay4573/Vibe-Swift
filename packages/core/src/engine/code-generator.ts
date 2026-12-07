import {
  VibeBlueprint,
  VibeComponent,
  ThemeBlueprint,
  RouteBlueprint,
  APIEndpointBlueprint,
  MotionProfile,
} from '../types/blueprint.js';
import { CloneOptions, GeneratedFile, GeneratedProject } from '../types/synthesis.js';
import { decodeHtmlEntities } from '../utils/html-decoder.js';

const EMPTY_MOTION_PROFILE: MotionProfile = {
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

export class CodeGenerator {
  static generate(blueprint: VibeBlueprint, options: CloneOptions = {}): GeneratedProject {
    const rawProjectName = options.projectName || blueprint.name;
    const cleanProjectName = decodeHtmlEntities(rawProjectName)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/^-+|-+$/g, '') || 'vibe-swift-clone';
    const files: GeneratedFile[] = [];

    // 1. Root configuration files
    files.push(this.generatePackageJson(cleanProjectName));
    files.push(this.generateNextConfig());
    files.push(this.generateTsConfig());
    files.push(this.generateTailwindConfig(blueprint.theme));
    files.push(this.generatePostcssConfig());

    // 2. Data & Styles
    files.push(this.generateSiteContentFile(blueprint));
    files.push(this.generateSiteBlueprintFile(blueprint));
    files.push(this.generateGlobalsCss(blueprint.theme));
    files.push(this.generateMotionCssFile());

    // 3. App Router Layout & Pages
    files.push(this.generateRootLayout(blueprint));
    files.push(this.generateHomePage(blueprint));

    for (const route of blueprint.routes) {
      if (route.path !== '/') {
        files.push(this.generateRoutePage(route, blueprint));
      }
    }

    // 4. Reconstructed Components in src/components/<PascalCase>.tsx
    files.push(this.generateInteractiveHeroVisual());
    files.push(this.generateThreeSceneScaffold(blueprint));
    files.push(this.generateMotionPrimitivesFile());
    for (const comp of blueprint.components) {
      files.push(this.generateComponentFile(comp, blueprint.theme, blueprint));
    }

    // 5. API Routes
    if (options.includeMockApi !== false && blueprint.apiEndpoints.length > 0) {
      for (const ep of blueprint.apiEndpoints) {
        files.push(this.generateApiRoute(ep));
      }
    }

    // 6. README
    const readme = this.generateReadme(blueprint, cleanProjectName);
    files.push({ path: 'README.md', content: readme, type: 'doc', description: 'Project README' });

    const stats = {
      totalFiles: files.length,
      componentsCount: blueprint.components.length,
      routesCount: blueprint.routes.length,
      apiRoutesCount: blueprint.apiEndpoints.length,
    };

    return {
      id: `proj-${Date.now()}`,
      name: cleanProjectName,
      targetFramework: options.targetFramework || 'nextjs-app-router',
      files,
      blueprint,
      stats,
      summary: `Synthesized ${files.length} Next.js files with ${blueprint.components.length} components from ${blueprint.sourceTarget}.`,
      readme,
    };
  }

  private static getComponentFileBase(comp: VibeComponent): string {
    if (comp.category === 'hero' || comp.name === 'HeroSection') return 'Hero';
    if (comp.category === 'navigation' || comp.name === 'Navbar') return 'Navbar';
    if (comp.category === 'footer' || comp.name === 'Footer') return 'Footer';
    return comp.name;
  }

  private static parseSnippet(comp?: VibeComponent): Record<string, any> {
    if (!comp?.rawSnippet) return {};
    try {
      return JSON.parse(comp.rawSnippet);
    } catch {
      return {};
    }
  }

  private static generatePackageJson(projectName: string): GeneratedFile {
    const content = `{
  "name": "${projectName}",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint"
  },
  "dependencies": {
    "next": "^14.2.18",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "lucide-react": "^0.460.0",
    "clsx": "^2.1.1",
    "tailwind-merge": "^2.5.4"
  },
  "devDependencies": {
    "@types/node": "^22.10.1",
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.49",
    "tailwindcss": "^3.4.15",
    "typescript": "^5.7.2"
  }
}
`;
    return { path: 'package.json', content, type: 'config' };
  }

  private static generateNextConfig(): GeneratedFile {
    const content = `/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
`;
    return { path: 'next.config.mjs', content, type: 'config' };
  }

  private static generateTsConfig(): GeneratedFile {
    const content = `{
  "compilerOptions": {
    "target": "es5",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
`;
    return { path: 'tsconfig.json', content, type: 'config' };
  }

  private static generatePostcssConfig(): GeneratedFile {
    const content = `module.exports = {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
`;
    return { path: 'postcss.config.js', content, type: 'config' };
  }

  private static generateTailwindConfig(theme: ThemeBlueprint): GeneratedFile {
    const content = `import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        border: "var(--border)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: { DEFAULT: "var(--primary)", foreground: "var(--primary-foreground)" },
        secondary: { DEFAULT: "var(--secondary)", foreground: "var(--secondary-foreground)" },
        muted: { DEFAULT: "var(--muted)", foreground: "var(--muted-foreground)" },
        accent: { DEFAULT: "var(--accent)", foreground: "var(--accent-foreground)" },
        card: { DEFAULT: "var(--card)", foreground: "var(--card-foreground)" },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};

export default config;
`;
    return { path: 'tailwind.config.ts', content, type: 'config' };
  }

  private static generateSiteContentFile(blueprint: VibeBlueprint): GeneratedFile {
    const navComp = blueprint.components.find((c) => c.category === 'navigation');
    const heroComp = blueprint.components.find((c) => c.category === 'hero');
    const footerComp = blueprint.components.find((c) => c.category === 'footer');

    const navSn = this.parseSnippet(navComp);
    const heroSn = this.parseSnippet(heroComp);
    const footerSn = this.parseSnippet(footerComp);

    const brand = navSn.brand || decodeHtmlEntities(blueprint.name).split(/[—|,]/)[0].trim() || 'Brand';
    const bodySections = blueprint.components
      .filter((c) => c.category !== 'navigation' && c.category !== 'hero' && c.category !== 'footer')
      .map((c) => {
        const sn = this.parseSnippet(c);
        return {
          id: c.id,
          component: this.getComponentFileBase(c),
          category: c.category,
          heading: decodeHtmlEntities(sn.heading || c.name),
          eyebrow: decodeHtmlEntities(sn.eyebrow || c.category.toUpperCase()),
          body: decodeHtmlEntities(sn.body || c.description),
          items: Array.isArray(sn.items) ? sn.items : [],
          images: Array.isArray(sn.images) ? sn.images : [],
          cta: sn.cta || null,
        };
      });

    const dataObj = {
      sourceTarget: blueprint.sourceTarget,
      brand,
      logoUrl: navSn.logoUrl || null,
      logoSvg: navSn.logoSvg || null,
      hasInteractive3D: Boolean(heroSn.hasInteractive3D ?? false),
      motionProfile: blueprint.motionProfile || EMPTY_MOTION_PROFILE,
      title: decodeHtmlEntities(blueprint.metadata.title),
      description: decodeHtmlEntities(blueprint.metadata.description),
      navLinks: Array.isArray(navSn.links) ? navSn.links : [],
      hero: {
        heading: decodeHtmlEntities(heroSn.heading || blueprint.metadata.title),
        subheading: decodeHtmlEntities(heroSn.desc || blueprint.metadata.description),
        primaryCta: decodeHtmlEntities(heroSn.ctaText || navSn.ctaText || 'Get Started'),
        secondaryCta: heroSn.secondaryCta ? decodeHtmlEntities(heroSn.secondaryCta) : null,
        image: heroSn.heroImage || null,
      },
      sections: bodySections,
      routes: blueprint.routes.map((r) => ({
        path: r.path,
        name: r.name,
        title: r.title,
        description: r.description,
        sections: r.sections || [],
      })),
      footer: {
        text: decodeHtmlEntities(footerSn.footerText || `${brand} — All rights reserved`),
        links: Array.isArray(footerSn.footerLinks) ? footerSn.footerLinks : [],
      },
    };

    const content = `export const siteContent = ${JSON.stringify(dataObj, null, 2)} as const;
`;
    return {
      path: 'src/data/site-content.ts',
      content,
      type: 'config',
      description: 'Extracted target site metadata, navigation, hero, ordered sections, and footer data',
    };
  }

  private static generateGlobalsCss(theme: ThemeBlueprint): GeneratedFile {
    const c = theme.colors;
    const content = `@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: ${c.background || '#09090b'};
    --foreground: ${c.foreground || '#f4f4f5'};
    --card: ${c.card || '#111113'};
    --card-foreground: ${c.cardForeground || '#f4f4f5'};
    --primary: ${c.primary || '#f4f4f5'};
    --primary-foreground: ${c.primaryForeground || '#09090b'};
    --secondary: ${c.secondary || '#27272a'};
    --secondary-foreground: ${c.secondaryForeground || '#f4f4f5'};
    --muted: ${c.muted || '#18181b'};
    --muted-foreground: ${c.mutedForeground || '#71717a'};
    --accent: ${c.accent || '#27272a'};
    --accent-foreground: ${c.accentForeground || '#f4f4f5'};
    --border: ${c.border || '#27272a'};
    --radius: ${theme.borderRadius || '0.5rem'};
  }
}

body {
  color: var(--foreground);
  background-color: var(--background);
  font-family: ${theme.typography.fontSans};
}
`;
    return { path: 'src/app/globals.css', content, type: 'style' };
  }

  private static generateSiteBlueprintFile(blueprint: VibeBlueprint): GeneratedFile {
    const motionProfile = blueprint.motionProfile || EMPTY_MOTION_PROFILE;
    const manifest = {
      id: blueprint.id,
      name: decodeHtmlEntities(blueprint.name),
      sourceTarget: blueprint.sourceTarget,
      frameworksDetected: blueprint.frameworksDetected,
      motionProfile,
      theme: blueprint.theme,
      routes: blueprint.routes.map((r) => ({
        path: r.path,
        name: r.name,
        title: r.title,
        description: r.description,
        componentIds: r.componentIds,
        isDynamic: r.isDynamic,
        sections: r.sections || [],
      })),
      sections: blueprint.components
        .filter((component) => !['navigation', 'hero', 'footer'].includes(component.category))
        .map((component) => {
          const snippet = this.parseSnippet(component);
          return {
            id: component.id,
            heading: decodeHtmlEntities(snippet.heading || component.name),
            eyebrow: decodeHtmlEntities(snippet.eyebrow || component.category),
            body: decodeHtmlEntities(snippet.body || component.description),
            type: snippet.type || component.category,
            items: Array.isArray(snippet.items) ? snippet.items : [],
            images: Array.isArray(snippet.images) ? snippet.images : [],
          };
        }),
      components: blueprint.components.map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        description: decodeHtmlEntities(c.description),
        isClientComponent: c.isClientComponent,
      })),
      summaryStats: blueprint.summaryStats,
    };

    const content = `/**
 * Synthesized architectural blueprint, routes, sections, and motion findings.
 * Generated by Vibe Swift (morluto/rea reverse-engineering engine)
 */
export interface SiteBlueprintSection {
  id?: string;
  heading: string;
  eyebrow?: string;
  body: string;
  type?: string;
  items?: Array<{
    title?: string;
    description?: string;
    image?: string;
    linkText?: string;
    linkHref?: string;
    tag?: string;
    [key: string]: unknown;
  }>;
  images?: Array<{ url?: string; alt?: string; [key: string]: unknown }>;
}

export interface SiteBlueprintRoute {
  path: string;
  name: string;
  title: string;
  description: string;
  componentIds: string[];
  isDynamic: boolean;
  sections: SiteBlueprintSection[];
}

export interface SiteBlueprintMotionProfile {
  has3D: boolean;
  hasAnimations: boolean;
  foundOnTarget: boolean;
  foundOnCrawledPages: boolean;
  signals: string[];
  detectedCues: Array<{
    label: string;
    kind: "3d" | "animation" | "rendering";
    source: "html" | "script" | "stylesheet" | "inline-style" | "canvas" | "svg" | "asset";
    evidence: string;
    pageUrl?: string;
  }>;
  detectedLibraries: string[];
  detectedApis: string[];
  inferredSceneType: "none" | "webgl-mesh" | "spline-embed" | "css-3d-cards" | "ambient-motion";
  inferredSceneStructure: string[];
  inferredAnimationStructure: string[];
  pagesScanned: string[];
}

export interface SiteBlueprint {
  id: string;
  name: string;
  sourceTarget: string;
  frameworksDetected: string[];
  motionProfile: SiteBlueprintMotionProfile;
  theme: {
    colors: Record<string, string>;
    typography: Record<string, string>;
    borderRadius: string;
    darkMode: boolean;
  };
  routes: SiteBlueprintRoute[];
  sections: SiteBlueprintSection[];
  components: Array<{
    id: string;
    name: string;
    category: string;
    description: string;
    isClientComponent: boolean;
  }>;
  summaryStats: {
    totalComponents: number;
    totalRoutes: number;
    totalEndpoints: number;
    totalTailwindClasses: number;
  };
}

export const siteBlueprint: SiteBlueprint = ${JSON.stringify(manifest, null, 2)};

`;
    return {
      path: 'src/data/site-blueprint.ts',
      content,
      type: 'config',
      description: 'Typed architectural blueprint, route manifest, and detected 3D/motion profile',
    };
  }

  private static generateMotionCssFile(): GeneratedFile {
    const content = `/* Synthesized Motion & 3D Surface Utilities */
@keyframes vibeFadeUp {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes vibeFloat {
  0%, 100% {
    transform: translateY(0px);
  }
  50% {
    transform: translateY(-6px);
  }
}

.vibe-reveal {
  animation: vibeFadeUp 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.vibe-float {
  animation: vibeFloat 5s ease-in-out infinite;
}

.vibe-card-3d {
  transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
  transform-style: preserve-3d;
}

.vibe-card-3d:hover {
  transform: perspective(900px) translateY(-3px) rotateX(1.5deg);
}

@media (prefers-reduced-motion: reduce) {
  .vibe-reveal,
  .vibe-float,
  .vibe-card-3d,
  .vibe-motion-section {
    animation: none !important;
    transition: none !important;
    transform: none !important;
  }
}
`;
    return {
      path: 'src/styles/motion.css',
      content,
      type: 'style',
      description: 'Keyframes, 3D card perspective utilities, and reduced-motion guards',
    };
  }

  private static generateThreeSceneScaffold(blueprint: VibeBlueprint): GeneratedFile {
    const mp = blueprint.motionProfile || EMPTY_MOTION_PROFILE;
    const signals = JSON.stringify(mp.signals);
    const sceneType = mp.inferredSceneType;
    const content = `"use client";

import React, { useEffect, useRef } from "react";

export interface SceneCameraConfig {
  type: "perspective" | "orthographic";
  fov: number;
  position: [number, number, number];
  near: number;
  far: number;
}

export interface SceneLightConfig {
  type: "ambient" | "directional" | "point";
  color: string;
  intensity: number;
  position?: [number, number, number];
}

export interface SceneMeshConfig {
  name: string;
  geometry: "sphere" | "box" | "plane" | "custom";
  material: "standard" | "physical" | "basic";
  position: [number, number, number];
}

export interface ThreeSceneScaffoldProps {
  /** Primary accent hex color (defaults to CSS --primary token) */
  accentColor?: string;
  /** Number of 3D lattice nodes */
  nodeCount?: number;
  /** Base rotation speed */
  rotationSpeed?: number;
  /** Enable pointer-driven 3D tilt */
  interactive?: boolean;
  /** Detected scene profile from target site */
  sceneType?: "none" | "webgl-mesh" | "spline-embed" | "css-3d-cards" | "ambient-motion";
  camera?: Partial<SceneCameraConfig>;
  lighting?: SceneLightConfig[];
  meshes?: SceneMeshConfig[];
  className?: string;
}

/**
 * 3D scene scaffold generated from target motion profile.
 * Detected signals: ${signals}
 *
 * The descriptors below preserve the inferred camera, lighting, and mesh structure.
 * This lightweight 2D canvas projection is only a placeholder; wire these descriptors
 * to @react-three/fiber or @splinetool/react-spline when implementing a full WebGL scene.
 */
export function ThreeSceneScaffold({
  accentColor,
  nodeCount = 36,
  rotationSpeed = 0.005,
  interactive = true,
  sceneType = "${sceneType}",
  camera,
  lighting,
  meshes,
  className = "",
}: ThreeSceneScaffoldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneGraph = {
    camera: {
      type: camera?.type ?? "perspective",
      fov: camera?.fov ?? 45,
      position: camera?.position ?? [0, 0, 6],
      near: camera?.near ?? 0.1,
      far: camera?.far ?? 100,
    },
    lighting: lighting ?? [
      { type: "ambient" as const, color: "#ffffff", intensity: 0.55 },
      { type: "directional" as const, color: "#ffffff", intensity: 1, position: [3, 4, 5] as [number, number, number] },
    ],
    meshes: meshes ?? [
      { name: "primary-mesh", geometry: "sphere" as const, material: "standard" as const, position: [0, 0, 0] as [number, number, number] },
    ],
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let angle = 0;

    const nodes = Array.from({ length: nodeCount }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / nodeCount);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        x: Math.cos(theta) * Math.sin(phi),
        y: Math.sin(theta) * Math.sin(phi),
        z: Math.cos(phi),
      };
    });

    const onMove = (e: MouseEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 1.4;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 1.4;
    };

    if (interactive) canvas.addEventListener("mousemove", onMove);

    const render = () => {
      const w = (canvas.width = Math.max(240, canvas.offsetWidth) * (window.devicePixelRatio || 1));
      const h = (canvas.height = Math.max(180, canvas.offsetHeight) * (window.devicePixelRatio || 1));
      ctx.clearRect(0, 0, w, h);

      const primary =
        accentColor ||
        getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() ||
        "#3b82f6";

      angle += rotationSpeed;
      const rotY = angle + pointerX * 0.8;
      const rotX = 0.35 + pointerY * 0.6;
      const radius = Math.min(w, h) * 0.34;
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

      ctx.strokeStyle = primary;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dist = Math.hypot(projected[i].x - projected[j].x, projected[i].y - projected[j].y);
          if (dist < radius * 0.85) {
            ctx.globalAlpha = Math.max(0.08, 0.35 * (1 - dist / (radius * 0.85)));
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.stroke();
          }
        }
      }

      for (const p of projected) {
        ctx.globalAlpha = Math.max(0.25, (p.z + 1.2) / 2.2);
        ctx.fillStyle = primary;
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
      if (interactive) canvas.removeEventListener("mousemove", onMove);
    };
  }, [accentColor, nodeCount, rotationSpeed, interactive]);

  return (
    <div
      className={\`relative w-full h-72 rounded-lg border border-border bg-card overflow-hidden \${className}\`}
      data-scene-type={sceneType}
      data-camera={sceneGraph.camera.type}
      data-light-count={sceneGraph.lighting.length}
      data-mesh-count={sceneGraph.meshes.length}
    >
      <canvas ref={canvasRef} className="w-full h-full block cursor-grab" />
      <div className="absolute bottom-3 left-3 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-background/80 border border-border text-primary">
        3D Scaffold // {sceneType}
      </div>
    </div>
  );
}
`;
    return {
      path: 'src/components/ThreeSceneScaffold.tsx',
      content,
      type: 'component',
      description: 'Configurable 3D scene scaffold with WebGL/Spline integration notes',
    };
  }

  private static generateMotionPrimitivesFile(): GeneratedFile {
    const content = `"use client";

import React, { useEffect, useRef, useState } from "react";

export interface MotionSectionProps {
  children: React.ReactNode;
  delayMs?: number;
  variant?: "fade-up" | "subtle";
  className?: string;
}

/**
 * Scroll-triggered reveal wrapper for reconstructed page sections.
 */
export function MotionSection({
  children,
  delayMs = 0,
  variant = "fade-up",
  className = "",
}: MotionSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const transformClass =
    variant === "fade-up"
      ? visible
        ? "opacity-100 translate-y-0"
        : "opacity-0 translate-y-4"
      : visible
      ? "opacity-100"
      : "opacity-0";

  return (
    <div
      ref={ref}
      style={{ transitionDelay: \`\${delayMs}ms\` }}
      className={\`vibe-motion-section transition-all duration-500 ease-out \${transformClass} \${className}\`}
    >
      {children}
    </div>
  );
}

export function MotionCard({
  children,
  hoverLift = true,
  className = "",
}: {
  children: React.ReactNode;
  hoverLift?: boolean;
  className?: string;
}) {
  return (
    <div className={\`\${hoverLift ? "vibe-card-3d" : ""} \${className}\`}>
      {children}
    </div>
  );
}
`;
    return {
      path: 'src/components/MotionPrimitives.tsx',
      content,
      type: 'component',
      description: 'Reusable scroll-reveal and hover-motion wrapper components',
    };
  }

  private static generateRootLayout(blueprint: VibeBlueprint): GeneratedFile {
    const cleanTitle = decodeHtmlEntities(blueprint.metadata.title).replace(/"/g, '\\"');
    const cleanDesc = decodeHtmlEntities(blueprint.metadata.description).replace(/"/g, '\\"');
    const htmlClass = blueprint.theme.darkMode ? 'dark' : '';

    const content = `import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import "../styles/motion.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "${cleanTitle}",
  description: "${cleanDesc}",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="${htmlClass}">
      <body className={\`\${inter.className} min-h-screen flex flex-col bg-background text-foreground antialiased\`}>
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
`;
    return { path: 'src/app/layout.tsx', content, type: 'layout' };
  }

  private static generateHomePage(blueprint: VibeBlueprint): GeneratedFile {
    const comps = blueprint.components.filter((c) => c.category !== 'navigation' && c.category !== 'footer');
    const imports = comps
      .map((c) => `import { ${c.name} } from "@/components/${this.getComponentFileBase(c)}";`)
      .join('\n');
    const jsxElements = comps.map((c) => `      <${c.name} />`).join('\n');

    const content = `import React from "react";
${imports}

export default function HomePage() {
  return (
    <div className="flex flex-col">
${jsxElements}
    </div>
  );
}
`;
    return { path: 'src/app/page.tsx', content, type: 'page' };
  }

  private static generateRoutePage(route: RouteBlueprint, blueprint: VibeBlueprint): GeneratedFile {
    const segment = route.path.replace(/^\//, '');
    const path = `src/app/${segment}/page.tsx`;
    const cleanTitle = decodeHtmlEntities(route.title).replace(/"/g, '\\"');
    const cleanDesc = decodeHtmlEntities(route.description).replace(/"/g, '\\"');
    const routeSections = Array.isArray(route.sections) ? route.sections : [];
    const isContact = segment.toLowerCase().includes('contact');

    const contactFormBlock = isContact
      ? `
      <div className="max-w-2xl rounded-lg border border-border bg-card p-6 space-y-4">
        <h2 className="text-xl font-semibold text-foreground">Send a Message</h2>
        <form className="space-y-4">
          <input type="text" required placeholder="Your name" className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground" />
          <input type="email" required placeholder="you@company.com" className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground" />
          <textarea required rows={4} placeholder="Tell us about your project..." className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground resize-none" />
          <button type="submit" className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
            Send Inquiry
          </button>
        </form>
      </div>`
      : '';

    const content = `import React from "react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "${cleanTitle}",
  description: "${cleanDesc}",
};

const pageSections = ${JSON.stringify(routeSections, null, 2)};

export default function ${this.toPascalCase(route.name)}Page() {
  return (
    <div className="container mx-auto px-6 py-16 max-w-6xl space-y-12">
      <div className="border-b border-border pb-8 max-w-3xl">
        <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">
          <Link href="/" className="hover:underline">Home</Link> / ${decodeHtmlEntities(route.name)}
        </div>
        <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-foreground mb-3">${cleanTitle}</h1>
        <p className="text-sm md:text-base text-muted-foreground leading-relaxed">${cleanDesc}</p>
      </div>
${contactFormBlock}
      {pageSections.map((sec, idx) => (
        <section key={idx} className="space-y-6 border-b border-border pb-12 last:border-b-0">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-1.5">{sec.eyebrow || "SECTION"}</div>
            <h2 className="text-2xl font-bold text-foreground mb-2">{sec.heading}</h2>
            {sec.body && <p className="text-sm text-muted-foreground leading-relaxed">{sec.body}</p>}
          </div>
          {Array.isArray(sec.items) && sec.items.length > 0 && (
            <div className="grid md:grid-cols-3 gap-6">
              {sec.items.map((item: any, i: number) => (
                <div key={i} className="rounded-lg border border-border bg-card p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground mb-2">{item.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
`;
    return { path, content, type: 'page' };
  }

  private static generateInteractiveHeroVisual(): GeneratedFile {
    const content = `"use client";

import React, { useEffect, useRef } from "react";

export function InteractiveHeroVisual({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let angle = 0;

    const nodes = Array.from({ length: 36 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 36);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return {
        x: Math.cos(theta) * Math.sin(phi),
        y: Math.sin(theta) * Math.sin(phi),
        z: Math.cos(phi),
      };
    });

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 1.4;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 1.4;
    };
    canvas.addEventListener("mousemove", onMove);

    const render = () => {
      const w = (canvas.width = canvas.offsetWidth * (window.devicePixelRatio || 1));
      const h = (canvas.height = canvas.offsetHeight * (window.devicePixelRatio || 1));
      ctx.clearRect(0, 0, w, h);

      const primary = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#3b82f6";
      angle += 0.006;
      const rotY = angle + pointerX * 0.8;
      const rotX = 0.35 + pointerY * 0.6;
      const radius = Math.min(w, h) * 0.34;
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

      ctx.strokeStyle = primary;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius * 0.85) {
            ctx.globalAlpha = Math.max(0.08, 0.35 * (1 - dist / (radius * 0.85)));
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.stroke();
          }
        }
      }

      for (const p of projected) {
        ctx.globalAlpha = Math.max(0.25, (p.z + 1.2) / 2.2);
        ctx.fillStyle = primary;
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
      canvas.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <div className={\`relative w-full h-72 rounded-lg border border-border bg-card overflow-hidden \${className}\`}>
      <canvas ref={canvasRef} className="w-full h-full block cursor-grab" />
      <div className="absolute bottom-3 left-3 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-background/80 border border-border text-primary">
        Interactive 3D Mesh
      </div>
    </div>
  );
}
`;
    return {
      path: 'src/components/InteractiveHeroVisual.tsx',
      content,
      type: 'component',
      description: 'Interactive 3D neural-mesh canvas hero visual',
    };
  }

  private static generateComponentFile(comp: VibeComponent, theme: ThemeBlueprint, blueprint?: VibeBlueprint): GeneratedFile {
    const fileName = `src/components/${this.getComponentFileBase(comp)}.tsx`;
    const iconImports = comp.lucideIcons.length > 0
      ? `import { ${comp.lucideIcons.join(', ')} } from "lucide-react";\n`
      : '';
    const clientDirective = comp.isClientComponent ? '"use client";\n\n' : '';
    const extraImports =
      comp.category === 'hero'
        ? 'import { InteractiveHeroVisual } from "@/components/InteractiveHeroVisual";\n'
        : comp.category === 'navigation'
        ? 'import Link from "next/link";\n'
        : '';
    const body = this.renderComponentTemplate(comp, blueprint);

    const content = `${clientDirective}import React${comp.isClientComponent ? ', { useState }' : ''} from "react";
${iconImports}${extraImports}
export interface ${comp.name}Props {
  className?: string;
}

export function ${comp.name}({ className = "" }: ${comp.name}Props) {
${body}
}
`;
    return { path: fileName, content, type: 'component', description: decodeHtmlEntities(comp.description) };
  }

  private static renderComponentTemplate(comp: VibeComponent, blueprint?: VibeBlueprint): string {
    const snippet = this.parseSnippet(comp);
    const brand = snippet.brand || (blueprint?.name ? decodeHtmlEntities(blueprint.name).split(/[—|,]/)[0].trim() : 'BRAND');
    const heroTitle = snippet.heading || blueprint?.metadata?.title || `${brand} — Digital Platform`;
    const heroDesc = snippet.desc || snippet.body || blueprint?.metadata?.description || '';
    const ctaText = snippet.ctaText || 'Get Started';
    const links: Array<{ text: string; href: string }> = snippet.links || [
      { text: 'Services', href: '#services' },
      { text: 'About', href: '#about' },
      { text: 'Contact', href: '/contact' },
    ];
    const footerText = snippet.footerText || '';

    switch (comp.category) {
      case 'navigation':
        return `  const [isOpen, setIsOpen] = useState(false);
  const links = ${JSON.stringify(links)} as const;
  const logoUrl = ${snippet.logoUrl ? JSON.stringify(snippet.logoUrl) : 'null'};
  const logoSvg = ${snippet.logoSvg ? JSON.stringify(snippet.logoSvg) : 'null'};

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur">
      <div className="container mx-auto flex h-16 items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2.5 text-base font-bold text-foreground tracking-tight">
          {logoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={logoUrl} alt="${brand}" className="h-7 w-auto object-contain" />
          ) : logoSvg ? (
            <span className="inline-flex items-center" dangerouslySetInnerHTML={{ __html: logoSvg }} />
          ) : null}
          <span>${brand}</span>
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-primary transition-colors">
              {link.text}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 rounded-md border border-primary bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
          >
            ${ctaText}
          </Link>
        </div>

        <button
          onClick={() => setIsOpen(!isOpen)}
          className="md:hidden p-1.5 text-muted-foreground hover:text-foreground"
          aria-label="Toggle Navigation"
        >
          {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {isOpen && (
        <div className="md:hidden border-b border-border bg-background px-6 py-4 space-y-2 text-sm">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="block text-foreground hover:text-primary py-1">
              {link.text}
            </a>
          ))}
        </div>
      )}
    </header>
  );`;

      case 'hero': {
        const heroImg = snippet.heroImage?.url ? JSON.stringify(snippet.heroImage.url) : 'null';
        const heroAlt = snippet.heroImage?.alt ? JSON.stringify(snippet.heroImage.alt) : JSON.stringify(brand);
        return `  const heroImageUrl = ${heroImg};

  return (
    <section className={\`relative py-20 md:py-28 border-b border-border bg-background \${className}\`}>
      <div className="container mx-auto px-6 max-w-6xl grid md:grid-cols-12 gap-10 items-center">
        <div className="md:col-span-7">
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-foreground mb-6 leading-tight">
            ${heroTitle.replace(/`/g, '\\`')}
          </h1>

          <p className="text-base md:text-lg text-muted-foreground mb-8 max-w-2xl leading-relaxed">
            ${heroDesc.replace(/`/g, '\\`').slice(0, 240)}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/contact"
              className="inline-flex items-center gap-2 rounded-md border border-primary bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <span>${ctaText}</span>
              <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href="#features"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground hover:border-primary transition-colors"
            >
              Learn More
            </a>
          </div>
        </div>

        <div className="md:col-span-5">
          {heroImageUrl ? (
            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={heroImageUrl} alt={${heroAlt}} className="w-full h-72 object-cover" />
            </div>
          ) : (
            <InteractiveHeroVisual />
          )}
        </div>
      </div>
    </section>
  );`;
      }

      case 'feature': {
        const rawHeading = snippet.heading || `What ${brand} Does`;
        const rawBody = snippet.body || '';
        const extractedItems = Array.isArray(snippet.items) && snippet.items.length > 0
          ? snippet.items.slice(0, 6).map((it: any) => ({
              title: String(it.title || 'Module').slice(0, 90),
              description: String(it.description || '').slice(0, 180),
              image: it.image || null,
              linkText: it.linkText || null,
              linkHref: it.linkHref || null,
            }))
          : [];
        const sectionImg = Array.isArray(snippet.images) && snippet.images[0]?.url
          ? JSON.stringify(snippet.images[0].url)
          : 'null';

        return `  const items = ${JSON.stringify(extractedItems)};
  const sectionImage = ${sectionImg};

  return (
    <section className={\`py-20 border-b border-border \${className}\`}>
      <div className="container mx-auto px-6 max-w-6xl">
        <div className={sectionImage && items.length === 0 ? "grid md:grid-cols-12 gap-10 items-center" : "max-w-2xl mb-12"}>
          <div className={sectionImage && items.length === 0 ? "md:col-span-7" : ""}>
            <div className="text-xs font-semibold uppercase tracking-wider text-primary mb-2">${String(snippet.eyebrow || comp.category).replace(/`/g, '')}</div>
            <h2 className="text-2xl md:text-4xl font-bold text-foreground tracking-tight mb-3">
              ${rawHeading.replace(/`/g, '\\`').slice(0, 100)}
            </h2>
            <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
              ${(rawBody || comp.description).replace(/`/g, '\\`').slice(0, 240)}
            </p>
          </div>
          {sectionImage && items.length === 0 && (
            <div className="md:col-span-5 rounded-lg border border-border bg-card overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sectionImage} alt="${rawHeading.replace(/"/g, '')}" className="w-full h-60 object-cover" />
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="grid md:grid-cols-3 gap-6">
            {items.map((item, i) => (
              <div key={i} className="rounded-lg border border-border bg-card overflow-hidden flex flex-col justify-between">
                {item.image && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={item.image} alt={item.title} className="w-full h-44 object-cover border-b border-border" />
                )}
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground mb-2">{item.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
                  </div>
                  {item.linkText && (
                    <a href={item.linkHref || "#"} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                      <span>{item.linkText}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );`;
      }

      case 'card':
        return `  const tiers = [
    { name: "Starter", price: "$29", desc: "For getting started quickly.", feats: ["Core features", "5 projects", "Email support"] },
    { name: "Pro", price: "$89", popular: true, desc: "For growing teams.", feats: ["All Starter features", "Unlimited projects", "Priority support", "Advanced analytics"] },
    { name: "Enterprise", price: "Custom", desc: "For large organizations.", feats: ["Custom integrations", "Dedicated support", "SLA guarantees", "SSO"] },
  ];

  return (
    <section id="pricing" className="py-20 border-b border-border container mx-auto px-6 max-w-6xl">
      <div className="max-w-2xl mb-12">
        <h2 className="text-3xl font-bold text-foreground tracking-tight mb-2">Plans & Pricing</h2>
        <p className="text-sm text-muted-foreground">Simple, transparent pricing for every scale.</p>
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        {tiers.map((tier, i) => (
          <div
            key={i}
            className={\`rounded-lg border p-6 flex flex-col justify-between \${tier.popular ? "border-primary bg-card" : "border-border bg-card/50"}\`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-base font-semibold text-foreground">{tier.name}</h3>
                {tier.popular && <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-primary/15 text-primary">Popular</span>}
              </div>
              <p className="text-xs text-muted-foreground mb-4">{tier.desc}</p>
              <div className="text-3xl font-bold text-foreground mb-6">{tier.price} <span className="text-xs font-normal text-muted-foreground">/mo</span></div>
              <ul className="space-y-2.5 mb-8 text-xs text-foreground">
                {tier.feats.map((feat, fi) => (
                  <li key={fi} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button className={\`w-full py-2.5 rounded-md text-xs font-semibold transition-opacity \${tier.popular ? "bg-primary text-primary-foreground hover:opacity-90" : "border border-border text-foreground hover:border-primary bg-card"}\`}>
              Get Started
            </button>
          </div>
        ))}
      </div>
    </section>
  );`;

      case 'cta': {
        const ctaHeading = snippet.heading || `Start with ${brand} Today`;
        const ctaBody = snippet.body || 'Ready to get started? Connect with our team.';
        return `  return (
    <section className="py-20 border-b border-border bg-card/40">
      <div className="container mx-auto px-6 max-w-3xl text-center">
        <h2 className="text-3xl font-bold text-foreground mb-3">
          ${ctaHeading.replace(/`/g, '\\`').slice(0, 90)}
        </h2>
        <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
          ${ctaBody.replace(/`/g, '\\`').slice(0, 180)}
        </p>
        <a href="/contact" className="inline-flex items-center gap-2 rounded-md border border-primary bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity">
          <span>${ctaText}</span>
          <ArrowRight className="h-4 w-4" />
        </a>
      </div>
    </section>
  );`;
      }

      case 'footer': {
        const fLinks = Array.isArray(snippet.footerLinks) && snippet.footerLinks.length > 0
          ? snippet.footerLinks.slice(0, 8)
          : [{ text: 'Home', href: '/' }, { text: 'Contact', href: '/contact' }];
        return `  const footerLinks = ${JSON.stringify(fLinks)};
  return (
    <footer className="border-t border-border bg-background py-12 text-xs text-muted-foreground">
      <div className="container mx-auto px-6 max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-6">
        <span className="font-bold text-sm text-foreground">${brand}</span>
        <div className="flex flex-wrap items-center gap-5">
          {footerLinks.map((l: { text: string; href: string }, idx: number) => (
            <a key={idx} href={l.href} className="hover:text-primary transition-colors">
              {l.text}
            </a>
          ))}
        </div>
        <p className="text-muted-foreground">${footerText ? footerText.slice(0, 90).replace(/`/g, '\\`') : `${brand} — All rights reserved`}</p>
      </div>
    </footer>
  );`;
      }

      case 'form':
        return `  const [submitted, setSubmitted] = useState(false);

  return (
    <section id="contact" className="py-20 border-b border-border container mx-auto px-6 max-w-2xl">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-foreground tracking-tight mb-2">${snippet.heading || 'Contact Us'}</h2>
        <p className="text-sm text-muted-foreground">${(snippet.body || 'Get in touch with our team.').slice(0, 140)}</p>
      </div>
      {submitted ? (
        <div className="rounded-lg border border-primary/50 bg-card p-8 text-center">
          <p className="text-sm text-foreground font-semibold mb-1">Message sent!</p>
          <p className="text-xs text-muted-foreground">We&apos;ll get back to you shortly.</p>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }} className="space-y-4">
          <input type="text" required placeholder="Your name" className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary" />
          <input type="email" required placeholder="you@example.com" className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary" />
          <textarea required rows={4} placeholder="Your message..." className="w-full px-3.5 py-2.5 bg-background border border-border rounded-md text-sm text-foreground focus:outline-none focus:border-primary resize-none" />
          <button type="submit" className="inline-flex items-center gap-2 rounded-md border border-primary bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90">
            Send Message
          </button>
        </form>
      )}
    </section>
  );`;

      default:
        return `  return (
    <section className={\`py-14 border-b border-border container mx-auto px-6 max-w-6xl \${className}\`}>
      <div className="rounded-lg border border-border bg-card p-6">
        <h3 className="text-lg font-semibold text-foreground mb-2">${snippet.heading || comp.name}</h3>
        <p className="text-sm text-muted-foreground">${(snippet.body || comp.description).replace(/`/g, '\\`').slice(0, 180)}</p>
      </div>
    </section>
  );`;
    }
  }

  private static generateApiRoute(ep: APIEndpointBlueprint): GeneratedFile {
    const cleanPath = ep.path.replace(/^\/api\//, '').replace(/[^a-zA-Z0-9_/]/g, '');
    const filePath = `src/app/api/${cleanPath}/route.ts`;
    const content = `import { NextResponse } from "next/server";

export async function ${ep.method}() {
  const data = ${JSON.stringify(ep.mockResponse, null, 2)};
  return NextResponse.json(data);
}
`;
    return { path: filePath, content, type: 'api', description: decodeHtmlEntities(ep.description) };
  }

  private static generateReadme(blueprint: VibeBlueprint, projectName: string): string {
    const cleanSource = decodeHtmlEntities(blueprint.sourceTarget);
    return `# ${projectName}

> Reconstructed with **Vibe Swift** using **morluto/rea** reverse-engineering toolkit.

## Target Blueprint
- **Original Target**: \`${cleanSource}\`
- **Detected Frameworks**: ${blueprint.frameworksDetected.join(', ')}
- **Generated Components**: ${blueprint.components.length}
- **Synthesized Routes**: ${blueprint.routes.length}

## Getting Started

\`\`\`bash
npm install && npm run dev
\`\`\`

Open [http://localhost:3000](http://localhost:3000)
`;
  }

  private static toPascalCase(str: string): string {
    return str.replace(/(?:^\w|[A-Z]|\b\w)/g, (l) => l.toUpperCase()).replace(/[\s-_]+/g, '');
  }
}
