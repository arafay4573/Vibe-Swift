import { NextRequest, NextResponse } from 'next/server';
import { defaultEngine, VibeBlueprint } from '@vibe-swift/core';
import { applyPromptMutations } from '@/lib/prompt-mutator';
import { THEME_PALETTES, ThemePresetKey } from '@/lib/theme-palettes';

export const runtime = 'nodejs';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatBuildRequest {
  target?: string;
  evidence?: unknown;
  blueprint?: VibeBlueprint;
  currentFiles?: Record<string, string>;
  conversationHistory?: ChatMessage[];
  prompt: string;
  brandParams?: {
    brandName?: string;
    headline?: string;
    description?: string;
    ctaText?: string;
    themePreset?: string;
  };
}

function isValidGoogleApiKey(key?: string): boolean {
  if (!key) return false;
  // Google Gemini API keys start with "AIzaSy" and are at least 30 characters
  return key.startsWith('AIza') && key.length >= 30;
}

function buildSystemPrompt(blueprint: VibeBlueprint, currentFiles: Record<string, string>): string {
  const filesSummary = Object.entries(currentFiles)
    .slice(0, 8)
    .map(([path, content]) => `### ${path}\n\`\`\`tsx\n${content.slice(0, 600)}\n\`\`\``)
    .join('\n\n');

  return `You are Vibe Swift, an AI-powered website reverse-engineering and cloning studio engine built by The Swifters. You help users iteratively refine and customize a synthesized Next.js + Tailwind CSS clone of a target website.

## Current Blueprint
Name: ${blueprint.name}
Title: ${blueprint.metadata.title}
Description: ${blueprint.metadata.description}
Components: ${blueprint.components.map((c) => c.name).join(', ')}
Routes: ${blueprint.routes.map((r) => r.path).join(', ')}
Theme Colors: ${JSON.stringify(blueprint.theme?.colors ?? {}, null, 2)}

## Current Generated Files (truncated)
${filesSummary}

## Your Role
- Understand the user's natural language instruction about how to modify the cloned website.
- If the user asks for color/theme changes (e.g. "blue themed", "emerald", "dark"), update theme colors, primary accents, buttons, and badges.
- Return a JSON response with:
  1. \`assistantMessage\` - a brief, clear summary (1-3 sentences) of what changes you made and why
  2. \`updatedFiles\` - an object where keys are file paths (e.g. "app/page.tsx", "app/globals.css", "tailwind.config.ts") and values are the updated file content
  3. \`blueprintPatches\` - partial object to merge into the blueprint (e.g. { "metadata": { "title": "New Title" }, "theme": { "colors": { ... } }, "themePreset": "blue" })

## Output Format
Respond ONLY with valid JSON in this exact format:
{
  "assistantMessage": "...",
  "updatedFiles": { "app/page.tsx": "...", "app/globals.css": "..." },
  "blueprintPatches": { ... }
}`;
}

async function callGemini(systemPrompt: string, history: ChatMessage[], userPrompt: string, apiKey: string): Promise<string> {
  const contents = [
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: userPrompt }] },
  ];

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 8192,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (response.ok) {
        const data = await response.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      } else {
        const errText = await response.text();
        lastError = new Error(`Gemini ${model} returned ${response.status}: ${errText.slice(0, 150)}`);
      }
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError || new Error('All Gemini model invocations failed');
}

export async function POST(req: NextRequest) {
  try {
    const body: ChatBuildRequest = await req.json();
    const { blueprint, currentFiles = {}, conversationHistory = [], prompt, brandParams } = body;

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }

    if (!blueprint) {
      return NextResponse.json({ error: 'Blueprint is required' }, { status: 400 });
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
    const geminiValidFormat = isValidGoogleApiKey(geminiKey);
    const openaiValidFormat = Boolean(openaiKey && openaiKey.startsWith('sk-') && openaiKey.length > 20);
    const anthropicValidFormat = Boolean(anthropicKey && anthropicKey.startsWith('sk-ant-') && anthropicKey.length > 20);

    const enrichedPrompt = brandParams
      ? `Brand Context: Name="${brandParams.brandName}", Headline="${brandParams.headline}", CTA="${brandParams.ctaText}", Theme="${brandParams.themePreset}"\n\nUser Instruction: ${prompt}`
      : prompt;
    const systemPrompt = buildSystemPrompt(blueprint, currentFiles);

    let llmResponseText: string | null = null;
    let llmErrorNote = '';

    // 1. Try Gemini if configured with standard AIza... key
    if (geminiKey && geminiValidFormat) {
      try {
        llmResponseText = await callGemini(systemPrompt, conversationHistory, enrichedPrompt, geminiKey);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('[chat-build] Gemini API call failed:', msg);
        llmErrorNote = `Gemini API error (${msg.slice(0, 80)})`;
      }
    } else if (openaiValidFormat && openaiKey) {
      // 2. Try OpenAI if configured
      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              ...conversationHistory.map((m) => ({ role: m.role, content: m.content })),
              { role: 'user', content: enrichedPrompt },
            ],
          }),
        });
        if (res.ok) {
          const data = await res.json();
          llmResponseText = data?.choices?.[0]?.message?.content || null;
        } else {
          llmErrorNote = `OpenAI API returned ${res.status}`;
        }
      } catch (err: unknown) {
        llmErrorNote = `OpenAI API error: ${err instanceof Error ? err.message : String(err)}`;
      }
    } else if (anthropicValidFormat && anthropicKey) {
      // 3. Try Anthropic if configured
      try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-3-5-sonnet-latest',
            max_tokens: 4096,
            system: systemPrompt,
            messages: [
              ...conversationHistory.map((m) => ({ role: m.role, content: m.content })),
              { role: 'user', content: enrichedPrompt },
            ],
          }),
        });
        if (res.ok) {
          const data = await res.json();
          llmResponseText = data?.content?.[0]?.text || null;
        } else {
          llmErrorNote = `Anthropic API returned ${res.status}`;
        }
      } catch (err: unknown) {
        llmErrorNote = `Anthropic API error: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    if (llmResponseText) {
      try {
        const parsed = JSON.parse(llmResponseText);
        const mutation = applyPromptMutations(
          prompt,
          {
            ...blueprint,
            ...(parsed.blueprintPatches || {}),
          },
          brandParams
        );

        return NextResponse.json({
          success: true,
          assistantMessage: parsed.assistantMessage || mutation.summaryMessage,
          updatedFiles: {
            ...mutation.updatedFiles,
            ...(parsed.updatedFiles || {}),
          },
          blueprintPatches: {
            ...mutation.patches,
            ...(parsed.blueprintPatches || {}),
            themePreset: mutation.themePreset || parsed.blueprintPatches?.themePreset,
          },
          themePreset: mutation.themePreset,
          fallback: false,
        });
      } catch (parseErr) {
        console.warn('[chat-build] Failed to parse LLM JSON output, using deterministic mutation engine.');
        llmErrorNote = 'LLM response was not valid JSON';
      }
    }

    // Built-in Deterministic Studio Mutation Engine
    const mutation = applyPromptMutations(prompt, blueprint, brandParams);

    const tokenDiagnostic = llmErrorNote
      ? ` (${llmErrorNote}; applied via Studio Deterministic Engine)`
      : !geminiKey && !openaiKey && !anthropicKey
      ? ' (No LLM API key configured; applied via Studio Deterministic Engine)'
      : geminiKey && !geminiValidFormat
      ? ' (Configured GEMINI_API_KEY uses non-AIza token format; applied via Studio Deterministic Engine)'
      : ' (Applied via Studio Deterministic Engine)';

    return NextResponse.json({
      success: true,
      assistantMessage: `${mutation.summaryMessage}${tokenDiagnostic}`,
      updatedFiles: mutation.updatedFiles,
      blueprintPatches: {
        ...mutation.patches,
        themePreset: mutation.themePreset,
      },
      themePreset: mutation.themePreset,
      fallback: true,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Chat build failed';
    console.error('[chat-build] Error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
