import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantUser } from "@/lib/auth/tenant";
import { requirePermission } from "@/lib/rbac/guard";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const profileModel = prisma as unknown as {
  clientVoiceProfile: {
    findUnique: (args: unknown) => Promise<
      | {
          id: string;
          samples: Array<{ title: string | null; content: string }>;
        }
      | null
    >;
    update: (args: unknown) => Promise<unknown>;
  };
};

function buildExtractionPrompt(
  samples: Array<{ title: string | null; content: string }>,
): string {
  const labeled = samples
    .map((s, i) => {
      const heading = s.title ? `Sample ${i + 1} — ${s.title}` : `Sample ${i + 1}`;
      return `=== ${heading} ===\n${s.content.trim()}`;
    })
    .join("\n\n");

  return [
    "You are a brand-voice analyst. Read the creator's video scripts below and write a compact, prompt-ready style guide that another AI can use to generate new scripts in this exact same voice.",
    "",
    "The style guide must capture:",
    "- Overall tone (5 short adjectives)",
    "- Signature phrases this creator actually uses (quote them exactly)",
    "- Things this creator avoids (formal corporate phrasing, hype-y influencer cliches, etc — be specific)",
    "- How they hook viewers in the first 3 seconds (describe the pattern)",
    "- How they structure the body (pacing, transitions)",
    "- How they close / CTA pattern",
    "- Average sentence length (short/medium/long) and rhythm",
    "- Language register (English / Hinglish / Tanglish / etc), and any code-switching habits",
    "",
    "Rules:",
    "- Write in second person addressed to the future script-writing AI: \"You should... You must not...\"",
    "- Be concrete and quote actual phrases when describing signature style.",
    "- Stay under 400 words. Tight is better than complete.",
    "- Do not use markdown headings, bullets only where useful, plain text otherwise.",
    "- Do not include preamble like \"Here is the style guide\" — just output the guide.",
    "",
    "Creator's scripts:",
    "",
    labeled,
  ].join("\n");
}

function extractResponseText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";

  const outputText = (payload as { output_text?: unknown }).output_text;
  if (typeof outputText === "string" && outputText.trim()) {
    return outputText.trim();
  }

  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) return "";

  const chunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string" && text.trim()) chunks.push(text.trim());
    }
  }
  return chunks.join("\n\n").trim();
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const ctx = await requireTenantUser();
  if (ctx instanceof NextResponse) return ctx;

  const permError = requirePermission(ctx.role, "MANAGE_CLIENT_VOICE_PROFILE");
  if (permError) return permError;

  const { id: clientId } = await params;

  const profile = await profileModel.clientVoiceProfile.findUnique({
    where: { clientId },
    include: {
      samples: {
        orderBy: { createdAt: "desc" },
        select: { title: true, content: true },
        take: 20,
      },
    },
  });

  if (!profile) {
    return NextResponse.json(
      { error: "Upload at least one sample first" },
      { status: 400 },
    );
  }

  if (profile.samples.length < 1) {
    return NextResponse.json(
      { error: "Upload at least one sample first" },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "OPENAI_API_KEY not configured" },
      { status: 503 },
    );
  }

  const model = process.env.OPENAI_SCRIPT_MODEL || "gpt-4o-mini";

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_output_tokens: 900,
        input: [
          {
            role: "system",
            content:
              "You analyze creator scripts and produce concise, actionable style guides that another AI can follow.",
          },
          { role: "user", content: buildExtractionPrompt(profile.samples) },
        ],
      }),
    });

    const payload = (await response.json()) as unknown;

    if (!response.ok) {
      const msg =
        (payload as { error?: { message?: string } })?.error?.message ||
        "Style extraction failed";
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    const styleGuide = extractResponseText(payload);
    if (!styleGuide) {
      return NextResponse.json(
        { error: "Empty style guide returned" },
        { status: 502 },
      );
    }

    await profileModel.clientVoiceProfile.update({
      where: { id: profile.id },
      data: { styleGuide, lastTrainedAt: new Date() },
    });

    return NextResponse.json({
      styleGuide,
      lastTrainedAt: new Date().toISOString(),
    });
  } catch (err) {
    logger.error("voice profile training failed", err);
    return NextResponse.json(
      { error: "Style extraction failed" },
      { status: 500 },
    );
  }
}
