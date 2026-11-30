import { defaultEngine, VibeBlueprint, VibeComponent, GeneratedProject } from '@vibe-swift/core';
import { THEME_PALETTES, ThemePresetKey } from './theme-palettes';

export interface MutationResult {
  updatedBlueprint: VibeBlueprint;
  updatedFiles: Record<string, string>;
  themePreset?: ThemePresetKey;
  summaryMessage: string;
  patches: {
    name?: string;
    metadata?: { title?: string; description?: string };
    theme?: any;
    themePreset?: string;
    ctaText?: string;
    components?: VibeComponent[];
  };
}

export function applyPromptMutations(
  prompt: string,
  blueprint: VibeBlueprint,
  brandParams?: {
    brandName?: string;
    headline?: string;
    description?: string;
    ctaText?: string;
    themePreset?: string;
  }
): MutationResult {
  const p = prompt.toLowerCase();
  const changes: string[] = [];
  const patches: MutationResult['patches'] = {};

  let updatedBlueprint: VibeBlueprint = {
    ...blueprint,
    metadata: { ...blueprint.metadata },
    theme: {
      ...blueprint.theme,
      colors: { ...blueprint.theme.colors },
    },
    components: [...blueprint.components],
    routes: [...blueprint.routes],
  };

  let detectedPreset: ThemePresetKey | undefined = undefined;

  // 1. Detect Color / Theme Mutation
  if (/\b(blue|sapphire|cobalt|navy|azure|sky|ocean)\b/.test(p)) {
    detectedPreset = 'blue';
  } else if (/\b(emerald|green|jade|mint|forest)\b/.test(p)) {
    detectedPreset = 'emerald';
  } else if (/\b(purple|violet|amethyst|indigo|fuchsia|magenta)\b/.test(p)) {
    detectedPreset = 'purple';
  } else if (/\b(amber|orange|gold|golden|warm|yellow)\b/.test(p)) {
    detectedPreset = 'amber';
  } else if (/\b(cyan|teal|aqua|turquoise)\b/.test(p)) {
    detectedPreset = 'cyan';
  } else if (/\b(rose|red|crimson|ruby)\b/.test(p)) {
    detectedPreset = 'rose';
  } else if (/\b(obsidian|monochrome|black\s*and\s*white|pitch\s*black|true\s*black|dark\s*mono)\b/.test(p)) {
    detectedPreset = 'obsidian';
  } else if (/\b(graphite|charcoal|grey|gray)\b/.test(p)) {
    detectedPreset = 'graphite';
  } else if (/\b(titanium|slate)\b/.test(p)) {
    detectedPreset = 'titanium';
  } else if (/\b(zinc|silver|white)\b/.test(p)) {
    detectedPreset = 'zinc';
  }

  if (detectedPreset && THEME_PALETTES[detectedPreset]) {
    const palette = THEME_PALETTES[detectedPreset];
    updatedBlueprint.theme.colors = { ...palette.colors };
    patches.theme = { colors: { ...palette.colors } };
    patches.themePreset = detectedPreset;
    changes.push(`Applied ${palette.label} (${detectedPreset}) color palette with primary accent ${palette.colors.primary}`);
  }

  // 2. Detect Brand Name Mutation
  const brandMatch =
    prompt.match(/(?:change|set|rename|update)\s+(?:the\s+)?(?:brand(?:\s+name)?|company(?:\s+name)?|project(?:\s+name)?|app(?:\s+name)?|name)\s+(?:to\s+|as\s+|:\s*)(["']?)([^"'\n\r.,;]+?)\1(?=\s+and\b|\s+with\b|[.,;]|$)/i) ||
    prompt.match(/rename\s+(?:to\s+)(["']?)([^"'\n\r.,;]+?)\1(?=\s+and\b|\s+with\b|[.,;]|$)/i) ||
    prompt.match(/(?:brand|company)\s*(?:name)?:\s*(["']?)([^"'\n\r.,;]+?)\1(?=\s+and\b|\s+with\b|[.,;]|$)/i);
  if (brandMatch && (brandMatch[2] || brandMatch[1])?.trim()) {
    const newBrand = (brandMatch[2] || brandMatch[1]).trim();
    updatedBlueprint.name = newBrand;
    patches.name = newBrand;
    changes.push(`Updated brand name to "${newBrand}"`);
  }

  // 3. Detect Headline / Title Mutation
  const headlineMatch =
    prompt.match(/(?:change|set|update|make)\s+(?:the\s+)?(?:headline|title|heading|hero\s+title|hero\s+text)\s+(?:to\s+|as\s+|say\s+|:\s*)(["']?)([^"'\n\r]+?)\1(?=\s+and\b|\s+with\b|[.;]|$)/i) ||
    prompt.match(/(?:headline|title):\s*(["']?)([^"'\n\r]+?)\1(?=\s+and\b|\s+with\b|[.;]|$)/i);
  if (headlineMatch && headlineMatch[2]?.trim()) {
    const newHeadline = headlineMatch[2].trim();
    updatedBlueprint.metadata.title = newHeadline;
    patches.metadata = { ...patches.metadata, title: newHeadline };
    changes.push(`Updated headline to "${newHeadline}"`);
  }

  // 4. Detect Description / Subtitle Mutation
  const descMatch =
    prompt.match(/(?:change|set|update|make)\s+(?:the\s+)?(?:description|subtitle|summary)\s+(?:to\s+|as\s+|say\s+|:\s*)(["']?)([^"'\n\r]+?)\1(?=\s+and\b|\s+with\b|[.;]|$)/i) ||
    prompt.match(/(?:description|subtitle):\s*(["']?)([^"'\n\r]+?)\1(?=\s+and\b|\s+with\b|[.;]|$)/i);
  if (descMatch && descMatch[2]?.trim()) {
    const newDesc = descMatch[2].trim();
    updatedBlueprint.metadata.description = newDesc;
    patches.metadata = { ...patches.metadata, description: newDesc };
    changes.push(`Updated description to "${newDesc}"`);
  }

  // 5. Detect CTA Button Text Mutation
  const ctaMatch =
    prompt.match(/(?:change|set|update|make)\s+(?:the\s+)?(?:cta|button|action\s+button)\s+(?:text\s+)?(?:to\s+|as\s+|say\s+|:\s*)(["']?)([^"'\n\r.,;]+?)\1(?=\s+and\b|\s+with\b|[.,;]|$)/i) ||
    prompt.match(/(?:button|cta)\s+(?:say|text|label)?:\s*(["']?)([^"'\n\r.,;]+?)\1(?=\s+and\b|\s+with\b|[.,;]|$)/i);
  if (ctaMatch && (ctaMatch[2] || ctaMatch[1])?.trim()) {
    const newCta = (ctaMatch[2] || ctaMatch[1]).trim();
    patches.ctaText = newCta;
    changes.push(`Updated primary CTA button text to "${newCta}"`);
  }

  // 6. Detect Section Additions
  if (/\badd\s+(?:a\s+)?(?:pricing|plans|tier)\b/.test(p)) {
    const hasPricing = updatedBlueprint.components.some((c) => c.name.toLowerCase().includes('pricing'));
    if (!hasPricing) {
      const pricingComp: VibeComponent = {
        id: 'comp-pricing-matrix',
        name: 'PricingMatrix',
        category: 'card',
        description: 'Tiered subscription modules with technical checklists and deploy actions.',
        props: [{ name: 'className', type: 'string', defaultValue: '""', required: false }],
        state: [],
        jsxTree: { tag: 'section', className: 'py-20 container mx-auto px-6' },
        tailwindClasses: ['py-20', 'container', 'mx-auto', 'px-6'],
        lucideIcons: ['Check', 'ArrowRight'],
        isClientComponent: false,
      };
      updatedBlueprint.components.push(pricingComp);
      changes.push('Added PricingMatrix subscription component to architecture');
    }
  }

  if (/\badd\s+(?:a\s+)?(?:contact|form|inquiry)\b/.test(p)) {
    const hasContact = updatedBlueprint.components.some((c) => c.name.toLowerCase().includes('contact'));
    if (!hasContact) {
      const contactComp: VibeComponent = {
        id: 'comp-contact-section',
        name: 'ContactSection',
        category: 'form',
        description: 'Interactive contact and enterprise consultation form with form validation.',
        props: [{ name: 'className', type: 'string', defaultValue: '""', required: false }],
        state: [{ name: 'submitted', type: 'boolean', initialValue: 'false' }],
        jsxTree: { tag: 'section', className: 'py-20 container mx-auto px-6 max-w-2xl' },
        tailwindClasses: ['py-20', 'container', 'mx-auto', 'px-6'],
        lucideIcons: ['Mail', 'Send', 'CheckCircle'],
        isClientComponent: true,
      };
      updatedBlueprint.components.push(contactComp);
      changes.push('Added ContactSection component with form handlers');
    }
  }

  if (/\badd\s+(?:a\s+)?(?:faq|questions)\b/.test(p)) {
    const hasFaq = updatedBlueprint.components.some((c) => c.name.toLowerCase().includes('faq'));
    if (!hasFaq) {
      const faqComp: VibeComponent = {
        id: 'comp-faq-accordion',
        name: 'FaqAccordion',
        category: 'custom',
        description: 'Frequently Asked Questions accordion component with expandable answers.',
        props: [{ name: 'className', type: 'string', defaultValue: '""', required: false }],
        state: [{ name: 'activeIndex', type: 'number', initialValue: '-1' }],
        jsxTree: { tag: 'section', className: 'py-16 container mx-auto px-6 max-w-3xl' },
        tailwindClasses: ['py-16', 'container', 'mx-auto', 'px-6'],
        lucideIcons: ['ChevronDown', 'HelpCircle'],
        isClientComponent: true,
      };
      updatedBlueprint.components.push(faqComp);
      changes.push('Added FaqAccordion component with interactive disclosures');
    }
  }

  if (/\badd\s+(?:a\s+)?(?:testimonial|testimonials|reviews|social\s*proof)\b/.test(p)) {
    const hasSocial = updatedBlueprint.components.some((c) => c.name.toLowerCase().includes('social') || c.name.toLowerCase().includes('testimonial'));
    if (!hasSocial) {
      const socialComp: VibeComponent = {
        id: 'comp-testimonials',
        name: 'TestimonialsSection',
        category: 'feature',
        description: 'Customer social proof, case studies, and verified deployment metrics.',
        props: [{ name: 'className', type: 'string', defaultValue: '""', required: false }],
        state: [],
        jsxTree: { tag: 'section', className: 'py-16 container mx-auto px-6' },
        tailwindClasses: ['py-16', 'container', 'mx-auto', 'px-6'],
        lucideIcons: ['Star', 'Quote'],
        isClientComponent: false,
      };
      updatedBlueprint.components.push(socialComp);
      changes.push('Added TestimonialsSection component to architecture');
    }
  }

  // 6b. Detect Section Removals
  const removeTargets: Array<{ regex: RegExp; matchFn: (c: VibeComponent) => boolean; label: string }> = [
    { regex: /\b(?:remove|delete|hide)\s+(?:the\s+)?(?:pricing|plans|tier)\b/, matchFn: (c) => c.category === 'card' || c.name.toLowerCase().includes('pricing'), label: 'PricingMatrix' },
    { regex: /\b(?:remove|delete|hide)\s+(?:the\s+)?(?:contact|form)\b/, matchFn: (c) => c.category === 'form' || c.name.toLowerCase().includes('contact'), label: 'ContactSection' },
    { regex: /\b(?:remove|delete|hide)\s+(?:the\s+)?(?:faq|questions)\b/, matchFn: (c) => c.name.toLowerCase().includes('faq'), label: 'FaqAccordion' },
    { regex: /\b(?:remove|delete|hide)\s+(?:the\s+)?(?:cta|call\s*to\s*action)\b/, matchFn: (c) => c.category === 'cta', label: 'CallToAction' },
  ];

  for (const rt of removeTargets) {
    if (rt.regex.test(p)) {
      const before = updatedBlueprint.components.length;
      updatedBlueprint.components = updatedBlueprint.components.filter((c) => !rt.matchFn(c));
      if (updatedBlueprint.components.length < before) {
        changes.push(`Removed ${rt.label} section from layout`);
      }
    }
  }

  updatedBlueprint.summaryStats = {
    ...updatedBlueprint.summaryStats,
    totalComponents: updatedBlueprint.components.length,
  };
  patches.components = updatedBlueprint.components;

  // 7. Always update summary description with user prompt if no direct changes matched
  if (changes.length === 0) {
    updatedBlueprint.metadata.description = `${updatedBlueprint.metadata.description} [Refinement: ${prompt.slice(0, 60)}]`;
    patches.metadata = { description: updatedBlueprint.metadata.description };
    changes.push(`Applied prompt refinement pass: "${prompt.slice(0, 80)}"`);
  }

  // 8. Re-generate all Next.js + Tailwind project files with updated blueprint
  const cleanProjectName = (updatedBlueprint.name || 'vibe-clone')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');

  const generatedProj: GeneratedProject = defaultEngine.generateProject(updatedBlueprint, {
    projectName: cleanProjectName,
  });

  const updatedFiles: Record<string, string> = {};
  for (const f of generatedProj.files) {
    updatedFiles[f.path] = f.content;
  }

  const summaryMessage = changes.join('. ') + '.';

  return {
    updatedBlueprint,
    updatedFiles,
    themePreset: detectedPreset,
    summaryMessage,
    patches,
  };
}
