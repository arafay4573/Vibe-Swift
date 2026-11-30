import { VibeBlueprint, VibeComponent, ThemeBlueprint, RouteBlueprint, APIEndpointBlueprint } from '../types/blueprint.js';
import { CloneOptions, GeneratedFile, GeneratedProject } from '../types/synthesis.js';
import { decodeHtmlEntities } from '../utils/html-decoder.js';
import type { PageContent } from '../rea/rea-runner.js';

export class CodeGenerator {
  static generate(blueprint: VibeBlueprint, options: CloneOptions = {}): GeneratedProject {
    const rawProjectName = options.projectName || blueprint.name;
    const cleanProjectName = decodeHtmlEntities(rawProjectName)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    const files: GeneratedFile[] = [];

    // Extract page content if available
    const pageContent = (blueprint as any)._pageContent as PageContent | undefined;

    files.push(this.generatePackageJson(cleanProjectName));
    files.push(this.generateTsConfig());
    files.push(this.generateTailwindConfig(blueprint.theme));
    files.push(this.generatePostcssConfig());
    files.push(this.generateGlobalsCss(blueprint.theme));
    files.push(this.generateRootLayout(blueprint));
    files.push(this.generateHomePage(blueprint));

    for (const route of blueprint.routes) {
      if (route.path !== '/') {
        files.push(this.generateRoutePage(route, blueprint));
      }
    }

    for (const comp of blueprint.components) {
      files.push(this.generateComponentFile(comp, blueprint.theme, blueprint));
    }

    if (options.includeMockApi !== false && blueprint.apiEndpoints.length > 0) {
      for (const ep of blueprint.apiEndpoints) {
        files.push(this.generateApiRoute(ep));
      }
    }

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
    "paths": { "@/*": ["./*"] }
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
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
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
    --radius: ${theme.borderRadius || '0.375rem'};
  }
}

body {
  color: var(--foreground);
  background-color: var(--background);
  font-family: ${theme.typography.fontSans};
}

/* Utility: styled primary button using theme tokens */
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius);
  border: 1px solid var(--primary);
  background-color: var(--primary);
  color: var(--primary-foreground);
  font-size: 0.75rem;
  font-weight: 500;
  transition: opacity 0.15s ease, transform 0.15s ease;
  cursor: pointer;
}
.btn-primary:hover { opacity: 0.9; transform: translateY(-1px); }

.btn-secondary {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background-color: var(--card);
  color: var(--foreground);
  font-size: 0.75rem;
  font-weight: 500;
  transition: border-color 0.15s ease;
  cursor: pointer;
}
.btn-secondary:hover { border-color: var(--primary); }
`;
    return { path: 'app/globals.css', content, type: 'style' };
  }

  private static generateRootLayout(blueprint: VibeBlueprint): GeneratedFile {
    const cleanTitle = decodeHtmlEntities(blueprint.metadata.title);
    const cleanDesc = decodeHtmlEntities(blueprint.metadata.description);

    const content = `import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "${cleanTitle.replace(/"/g, '\\"')}",
  description: "${cleanDesc.replace(/"/g, '\\"')}",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
    return (
      <html lang="en" className="dark">
        <body className={\`\${inter.className} min-h-screen flex flex-col bg-background text-foreground antialiased\`}>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </body>
      </html>
    );
}
`;
    return { path: 'app/layout.tsx', content, type: 'layout' };
  }

  private static generateHomePage(blueprint: VibeBlueprint): GeneratedFile {
    const comps = blueprint.components.filter(c => c.name !== 'Navbar' && c.name !== 'Footer');
    const imports = comps.map(c => `import { ${c.name} } from "@/components/${this.toKebabCase(c.name)}";`).join('\n');
    const jsxElements = comps.map(c => `      <${c.name} />`).join('\n');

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
    return { path: 'app/page.tsx', content, type: 'page' };
  }

  private static generateRoutePage(route: RouteBlueprint, blueprint: VibeBlueprint): GeneratedFile {
    const segment = route.path.replace(/^\//, '');
    const path = `app/${segment}/page.tsx`;
    const relevantComps = blueprint.components.filter(c =>
      route.componentIds.includes(c.id) && c.name !== 'Navbar' && c.name !== 'Footer'
    );
    const imports = relevantComps.map(c => `import { ${c.name} } from "@/components/${this.toKebabCase(c.name)}";`).join('\n');
    const elements = relevantComps.map(c => `      <${c.name} />`).join('\n');
    const cleanTitle = decodeHtmlEntities(route.title).replace(/"/g, '\\"');
    const cleanDesc = decodeHtmlEntities(route.description).replace(/"/g, '\\"');

    const content = `import React from "react";
import type { Metadata } from "next";
${imports}

export const metadata: Metadata = {
  title: "${cleanTitle}",
  description: "${cleanDesc}",
};

export default function ${this.toPascalCase(route.name)}Page() {
  return (
    <div className="container mx-auto px-6 py-16 flex flex-col gap-10">
      <div className="border-b border-zinc-800 pb-6 max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight text-white mb-2">${cleanTitle}</h1>
        <p className="text-sm text-zinc-400">${cleanDesc}</p>
      </div>
${elements}
    </div>
  );
}
`;
    return { path, content, type: 'page' };
  }

  private static generateComponentFile(comp: VibeComponent, theme: ThemeBlueprint, blueprint?: VibeBlueprint): GeneratedFile {
    const fileName = `components/${this.toKebabCase(comp.name)}.tsx`;
    const iconImports = comp.lucideIcons.length > 0
      ? `import { ${comp.lucideIcons.join(', ')} } from "lucide-react";\n`
      : '';
    const clientDirective = comp.isClientComponent ? '"use client";\n\n' : '';
    const body = this.renderComponentTemplate(comp, blueprint);

    const content = `${clientDirective}import React${comp.isClientComponent ? ', { useState }' : ''} from "react";
${iconImports}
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
    // Parse real content from rawSnippet if available
    let snippet: Record<string, any> = {};
    try {
      if (comp.rawSnippet) snippet = JSON.parse(comp.rawSnippet);
    } catch {}

    const brand = snippet.brand || (blueprint?.name ? decodeHtmlEntities(blueprint.name).split(/[—|,]/)[0].trim() : 'BRAND');
    const heroTitle = snippet.heading || blueprint?.metadata?.title || `${brand} — Your Solution`;
    const heroDesc = snippet.desc || snippet.body || blueprint?.metadata?.description || 'Your next-generation platform starts here.';
    const ctaText = snippet.ctaText || 'Get Started';
    const links: Array<{ text: string; href: string }> = snippet.links || [
      { text: 'Services', href: '#services' },
      { text: 'About', href: '#about' },
      { text: 'Contact', href: '/contact' },
    ];
    const footerText = snippet.footerText || '';

    // Real component metrics from blueprint
    const compCount = blueprint?.summaryStats?.totalComponents || 8;
    const routeCount = blueprint?.summaryStats?.totalRoutes || 3;
    const classesCount = blueprint?.summaryStats?.totalTailwindClasses || 120;
    const apiCount = blueprint?.summaryStats?.totalEndpoints || 2;

    switch (comp.category) {
      case 'navigation':
        return `  const [isOpen, setIsOpen] = useState(false);
  const links = ${JSON.stringify(links)} as const;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur">
      <div className="container mx-auto flex h-14 items-center justify-between px-6">
        <a href="/" className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground tracking-wider uppercase">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span>${brand}</span>
        </a>

        <nav className="hidden md:flex items-center gap-6 text-xs text-muted-foreground">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="hover:text-primary transition-colors">
              {link.text}
            </a>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <a
            href="/contact"
            className="inline-flex items-center gap-2 rounded border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            ${ctaText}
          </a>
        </div>

        <button
          onClick={() => setIsOpen(!isOpen)}
          className="md:hidden p-1.5 text-muted-foreground hover:text-foreground"
          aria-label="Toggle Navigation"
        >
          {isOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {isOpen && (
        <div className="md:hidden border-b border-border bg-background px-6 py-4 space-y-2 text-xs">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="block text-foreground hover:text-primary py-1">
              {link.text}
            </a>
          ))}
        </div>
      )}
    </header>
  );`;

      case 'hero':
        return `  return (
    <section className="relative py-24 md:py-32 border-b border-border bg-background">
      <div className="container mx-auto px-6 max-w-5xl">
        <div className="inline-flex items-center gap-2 rounded border border-border bg-card px-2.5 py-1 text-xs font-mono text-primary mb-6">
          <Terminal className="h-3.5 w-3.5 text-primary" />
          <span>Reverse-engineered by Vibe Swift • morluto/rea</span>
        </div>

        <h1 className="text-4xl md:text-6xl font-semibold tracking-tight text-foreground mb-6 leading-tight max-w-4xl">
          ${heroTitle.replace(/`/g, '\\`')}
        </h1>

        <p className="text-base text-muted-foreground mb-8 max-w-2xl leading-relaxed">
          ${heroDesc.replace(/`/g, '\\`').slice(0, 200)}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/contact"
            className="inline-flex items-center gap-2 rounded border border-primary bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <span>${ctaText}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
          <a
            href="#features"
            className="inline-flex items-center gap-2 rounded border border-border bg-card px-4 py-2 text-xs font-medium text-foreground hover:border-primary transition-colors"
          >
            Learn More
          </a>
        </div>
      </div>
    </section>
  );`;

      case 'metric': {
        return `  const stats = [
    { label: "Components Synthesized", value: "${compCount} Modules", note: "Extracted from target" },
    { label: "Routes Mapped", value: "${routeCount} Routes", note: "App Router pages" },
    { label: "Tailwind Classes", value: "${classesCount}+", note: "Utility classes" },
    { label: "API Endpoints", value: "${apiCount} Handlers", note: "Network traces" },
  ];

  return (
    <section className="py-12 border-b border-border bg-card/60">
      <div className="container mx-auto px-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {stats.map((stat, i) => (
            <div key={i} className="border-l border-border pl-4">
              <div className="text-2xl font-semibold text-primary tracking-tight font-mono">{stat.value}</div>
              <div className="text-xs text-foreground mt-1">{stat.label}</div>
              <div className="text-[10px] text-muted-foreground font-mono mt-0.5">{stat.note}</div>
            </div>
          ))}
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
              title: String(it.title || 'Module').slice(0, 80),
              description: String(it.description || '').slice(0, 160),
            }))
          : blueprint?.components
              ?.filter(c => !['navigation', 'hero', 'footer', 'metric'].includes(c.category))
              ?.slice(0, 3)
              ?.map(c => ({ title: c.name.replace(/([A-Z])/g, ' $1').trim(), description: c.description.slice(0, 100) }))
          || [
            { title: 'Core Feature', description: 'Primary capability synthesized from target architecture.' },
            { title: 'Integration Layer', description: 'Seamless connectivity across your existing stack.' },
            { title: 'Automation Pipeline', description: 'End-to-end workflow automation with zero config.' },
          ];

        return `  const features = ${JSON.stringify(extractedItems)};

  return (
    <section id="features" className="py-20 border-b border-border container mx-auto px-6">
      <div className="max-w-2xl mb-12">
        <div className="text-[10px] font-mono uppercase tracking-widest text-primary mb-2">${String(snippet.eyebrow || 'CAPABILITIES')}</div>
        <h2 className="text-2xl font-semibold text-foreground tracking-tight mb-2">
          ${rawHeading.replace(/`/g, '\\`').slice(0, 80)}
        </h2>
        <p className="text-xs text-muted-foreground">
          ${(rawBody || 'Synthesized architecture modules extracted from the target website.').replace(/`/g, '\\`').slice(0, 200)}
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {features.map((f, i) => (
          <div key={i} className="rounded border border-border bg-card p-6 flex flex-col">
            <div className="text-xs font-mono text-primary mb-3">0{i + 1}</div>
            <h3 className="text-sm font-semibold text-foreground mb-2">{f.title}</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">{f.description}</p>
          </div>
        ))}
      </div>
    </section>
  );`;
      }

      case 'card': // Pricing
        return `  const tiers = [
    { name: "Starter", price: "$29", desc: "For getting started quickly.", feats: ["Core features", "5 projects", "Email support"] },
    { name: "Pro", price: "$89", popular: true, desc: "For growing teams.", feats: ["All Starter features", "Unlimited projects", "Priority support", "Advanced analytics"] },
    { name: "Enterprise", price: "Custom", desc: "For large organizations.", feats: ["Custom integrations", "Dedicated support", "SLA guarantees", "SSO"] },
  ];

  return (
    <section id="pricing" className="py-20 border-b border-border container mx-auto px-6">
      <div className="max-w-2xl mb-12">
        <h2 className="text-2xl font-semibold text-foreground tracking-tight mb-2">Plans & Pricing</h2>
        <p className="text-xs text-muted-foreground">Simple, transparent pricing for every scale.</p>
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        {tiers.map((tier, i) => (
          <div
            key={i}
            className={\`rounded border p-6 flex flex-col justify-between \${tier.popular ? "border-primary bg-card" : "border-border bg-card/50"}\`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-foreground">{tier.name}</h3>
                {tier.popular && <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-primary/40 bg-primary/10 text-primary">Popular</span>}
              </div>
              <p className="text-xs text-muted-foreground mb-4">{tier.desc}</p>
              <div className="text-3xl font-semibold text-foreground font-mono mb-6">{tier.price} <span className="text-xs font-normal text-muted-foreground">/mo</span></div>
              <ul className="space-y-2.5 mb-8 text-xs text-foreground">
                {tier.feats.map((feat, fi) => (
                  <li key={fi} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button className={\`w-full py-2 rounded text-xs font-medium transition-colors \${tier.popular ? "bg-primary text-primary-foreground hover:opacity-90" : "border border-border text-foreground hover:border-primary bg-card"}\`}>
              Get Started
            </button>
          </div>
        ))}
      </div>
    </section>
  );`;

      case 'cta': {
        const ctaHeading = snippet.heading || `Start with ${brand} Today`;
        const ctaBody = snippet.body || 'Ready to get started? Join thousands of satisfied customers.';
        return `  return (
    <section className="py-20 border-b border-border bg-background">
      <div className="container mx-auto px-6 max-w-3xl text-center">
        <h2 className="text-2xl font-semibold text-foreground mb-3">
          ${ctaHeading.replace(/`/g, '\\`').slice(0, 80)}
        </h2>
        <p className="text-xs text-muted-foreground mb-6 leading-relaxed">
          ${ctaBody.replace(/`/g, '\\`').slice(0, 160)}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <a href="/contact" className="inline-flex items-center gap-2 rounded border border-primary bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity">
            <span>${ctaText}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </section>
  );`;
      }

      case 'footer': {
        const fLinks = Array.isArray(snippet.footerLinks) && snippet.footerLinks.length > 0
          ? snippet.footerLinks.slice(0, 6)
          : [{ text: 'Home', href: '/' }, { text: 'Contact', href: '/contact' }];
        return `  const footerLinks = ${JSON.stringify(fLinks)};
  return (
    <footer className="border-t border-border bg-background py-10 text-xs text-muted-foreground">
      <div className="container mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono">
        <div className="flex items-center gap-2 text-foreground">
          <span className="font-semibold">${brand}</span>
        </div>
        <p className="text-muted-foreground">${footerText ? footerText.slice(0, 80).replace(/`/g, '\\`') : `${brand} — Powered by Vibe Swift • morluto/rea`}</p>
        <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
          {footerLinks.map((l: { text: string; href: string }, idx: number) => (
            <a key={idx} href={l.href} className="hover:text-primary transition-colors">
              {l.text}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );`;
      }

      case 'form': // Contact section
        return `  const [submitted, setSubmitted] = useState(false);

  return (
    <section id="contact" className="py-20 border-b border-border container mx-auto px-6 max-w-2xl">
      <div className="mb-10">
        <h2 className="text-2xl font-semibold text-foreground tracking-tight mb-2">${snippet.heading || 'Contact Us'}</h2>
        <p className="text-xs text-muted-foreground">${(snippet.body || 'Get in touch with our team.').slice(0, 120)}</p>
      </div>
      {submitted ? (
        <div className="rounded border border-primary/50 bg-card p-8 text-center">
          <p className="text-sm text-foreground font-semibold mb-1">Message sent!</p>
          <p className="text-xs text-muted-foreground">We'll get back to you shortly.</p>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); setSubmitted(true); }} className="space-y-4">
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Name</label>
            <input type="text" required placeholder="Your name" className="w-full px-3 py-2 bg-background border border-border rounded text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors" />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Email</label>
            <input type="email" required placeholder="you@example.com" className="w-full px-3 py-2 bg-background border border-border rounded text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors" />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1.5">Message</label>
            <textarea required rows={4} placeholder="Your message..." className="w-full px-3 py-2 bg-background border border-border rounded text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary transition-colors resize-none" />
          </div>
          <button type="submit" className="inline-flex items-center gap-2 rounded border border-primary bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity">
            Send Message
          </button>
        </form>
      )}
    </section>
  );`;

      default:
        return `  return (
    <section className={\`py-10 container mx-auto px-6 \${className}\`}>
      <div className="rounded border border-border bg-card p-5">
        <h3 className="text-sm font-semibold text-foreground mb-1 font-mono">${comp.name}</h3>
        <p className="text-xs text-muted-foreground">${comp.description.replace(/`/g, '\\`').slice(0, 120)}</p>
      </div>
    </section>
  );`;
    }
  }

  private static generateApiRoute(ep: APIEndpointBlueprint): GeneratedFile {
    const cleanPath = ep.path.replace(/^\/api\//, '').replace(/[^a-zA-Z0-9_/]/g, '');
    const filePath = `app/api/${cleanPath}/route.ts`;
    const content = `import { NextResponse } from "next/server";

export async function ${ep.method}() {
  const data = ${JSON.stringify(ep.mockResponse, null, 2)};
  return NextResponse.json(data);
}
`;
    return { path: filePath, content, type: 'api', description: decodeHtmlEntities(ep.description) };
  }

  private static generateReadme(blueprint: VibeBlueprint, projectName: string): string {
    const cleanTitle = decodeHtmlEntities(blueprint.metadata.title);
    const cleanSource = decodeHtmlEntities(blueprint.sourceTarget);
    return `# ${projectName}

> Reconstructed with **Vibe Swift** using **morluto/rea** reverse-engineering toolkit.

## Target Blueprint
- **Original Target**: \`${cleanSource}\`
- **Detected Frameworks**: ${blueprint.frameworksDetected.join(', ')}
- **Generated Components**: ${blueprint.components.length}
- **Synthesized Routes**: ${blueprint.routes.length}
- **Theme**: The Swifters Studio Black & Grey Theme

## Getting Started

\`\`\`bash
npm install && npm run dev
\`\`\`

Open [http://localhost:3000](http://localhost:3000)

## Components

${blueprint.components.map(c => `- \`${c.name}\` (${c.category}): ${decodeHtmlEntities(c.description)}`).join('\n')}
`;
  }

  private static toKebabCase(str: string): string {
    return str.replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();
  }

  private static toPascalCase(str: string): string {
    return str.replace(/(?:^\w|[A-Z]|\b\w)/g, l => l.toUpperCase()).replace(/[\s-_]+/g, '');
  }
}
