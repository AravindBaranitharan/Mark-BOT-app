import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requirePermission } from "@/lib/rbac/guard";

const languageSchema = z.enum(["English", "Tamil", "Hindi", "Telugu"]);
const indicUnicodeRegex = /[\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]/;

const generateScriptSchema = z.object({
  title: z.string().min(3, "Title is required").max(120),
  clientName: z.string().min(2, "Client name is required").max(120),
  platform: z.enum([
    "Instagram Reel",
    "YouTube Short",
    "YouTube Video",
    "LinkedIn",
    "Facebook",
    "Website",
  ]),
  objective: z.string().min(3, "Objective is required").max(200),
  targetAudience: z.string().min(3, "Target audience is required").max(200),
  tone: z.string().min(2, "Tone is required").max(80),
  durationSeconds: z.number().int().min(15).max(600),
  keyPoints: z.array(z.string().min(1).max(180)).min(1).max(8),
  callToAction: z.string().min(3, "Call to action is required").max(200),
  language: languageSchema.default("English"),
  additionalNotes: z.string().max(1200).optional(),
  shootContext: z
    .object({
      title: z.string().max(160),
      date: z.string().max(80).optional(),
      status: z.string().max(60).optional(),
      location: z.string().max(160).optional().nullable(),
      shootType: z.string().max(80).optional().nullable(),
      duration: z.string().max(80).optional().nullable(),
      timeSlot: z.string().max(80).optional().nullable(),
    })
    .optional(),
  enhancementKind: z
    .enum([
      "fresh",
      "custom",
      "shorter",
      "longer",
      "tone",
      "shoot-ready",
    ])
    .default("fresh"),
  enhancementInstruction: z.string().max(1600).optional(),
  clientId: z.string().min(1).max(40).optional(),
  previousOutputs: z
    .array(
      z.object({
        title: z.string().max(160),
        version: z.string().max(40).optional(),
        status: z.string().max(40).optional(),
        content: z.string().max(12000),
      }),
    )
    .max(8)
    .optional(),
});

type GenerateScriptInput = z.infer<typeof generateScriptSchema>;

function estimateTargetWords(durationSeconds: number): number {
  // Average conversational ad pace: around 140 words / minute.
  return Math.round((durationSeconds / 60) * 140);
}

function containsIndicUnicode(text: string): boolean {
  return indicUnicodeRegex.test(text);
}

function getLanguageInstructions(
  language: GenerateScriptInput["language"]
): string[] {
  if (language === "Tamil") {
    return [
      "- Language mode: Tamil in Tanglish format.",
      "- Write Tamil speech using English letters only (Roman script).",
      "- Do not use Tamil Unicode script characters.",
      "- Keep phrasing conversational and creator-friendly for spoken delivery.",
    ];
  }

  if (language === "Hindi") {
    return [
      "- Language mode: Hindi in Hinglish format.",
      "- Write Hindi speech using English letters only (Roman script).",
      "- Do not use Devanagari/Hindi Unicode script characters.",
      "- Keep the rhythm natural for Indian short-form video delivery.",
      "- Use simple spoken Hindi words mixed with clear English where it sounds natural.",
    ];
  }

  if (language === "Telugu") {
    return [
      "- Language mode: Telugu in Teglish format.",
      "- Write Telugu speech using English letters only (Roman script).",
      "- Do not use Telugu Unicode script characters.",
      "- Keep the phrasing natural, conversational, and easy for a Telugu speaker to record.",
      "- Use English brand/product terms as-is where they are commonly spoken that way.",
    ];
  }

  return [
    "- Language mode: English.",
    "- Use clear, conversational English suitable for video voice-over.",
  ];
}

function buildPrompt(data: GenerateScriptInput): string {
  const targetWords = estimateTargetWords(data.durationSeconds);
  const notes = data.additionalNotes?.trim();
  const languageInstructions = getLanguageInstructions(data.language);
  const previousOutputs = data.previousOutputs ?? [];
  const shootContext = data.shootContext;
  const enhancementInstruction = data.enhancementInstruction?.trim();
  const isEnhancement = data.enhancementKind !== "fresh" && previousOutputs.length > 0;
  const enhancementKindLabel: Record<GenerateScriptInput["enhancementKind"], string> = {
    fresh: "Fresh draft",
    custom: "Custom revision",
    shorter: "Shorter revision",
    longer: "Expanded revision",
    tone: "Tone revision",
    "shoot-ready": "Shoot-ready finalization",
  };

  return [
    isEnhancement
      ? "Create the next improved version of this marketing video script."
      : "Create a production-ready marketing video script.",
    "",
    "Campaign context:",
    `- Title: ${data.title}`,
    `- Client/Brand: ${data.clientName}`,
    `- Platform: ${data.platform}`,
    `- Objective: ${data.objective}`,
    `- Target audience: ${data.targetAudience}`,
    `- Tone: ${data.tone}`,
    `- Duration target: ${data.durationSeconds} seconds (~${targetWords} words)`,
    `- Call to action: ${data.callToAction}`,
    `- Key points: ${data.keyPoints.join("; ")}`,
    shootContext ? "" : "",
    shootContext ? "Booked shoot context:" : "",
    shootContext ? `- Shoot title: ${shootContext.title}` : "",
    shootContext?.date ? `- Shoot date/time: ${shootContext.date}` : "",
    shootContext?.status ? `- Shoot status: ${shootContext.status}` : "",
    shootContext?.location ? `- Location: ${shootContext.location}` : "",
    shootContext?.shootType ? `- Shoot type: ${shootContext.shootType}` : "",
    shootContext?.duration ? `- Shoot duration: ${shootContext.duration}` : "",
    shootContext?.timeSlot ? `- Time slot: ${shootContext.timeSlot}` : "",
    shootContext
      ? "- The script must fit this already-booked shoot schedule and be practical for that production day."
      : "",
    ...languageInstructions,
    notes ? `- Additional notes: ${notes}` : "",
    "",
    isEnhancement ? "Previous output context:" : "",
    ...previousOutputs.flatMap((output, index) => [
      isEnhancement
        ? `Output ${index + 1}${output.version ? ` (${output.version})` : ""}${output.status ? ` - ${output.status}` : ""}: ${output.title}`
        : "",
      isEnhancement ? output.content : "",
    ]),
    isEnhancement ? "" : "",
    isEnhancement ? "Enhancement request:" : "",
    isEnhancement ? `- Enhancement kind: ${enhancementKindLabel[data.enhancementKind]}` : "",
    enhancementInstruction ? `- User instruction: ${enhancementInstruction}` : "",
    data.enhancementKind === "shorter"
      ? "- Make the script tighter and faster while preserving core message, CTA, and brand context."
      : "",
    data.enhancementKind === "longer"
      ? "- Add more detail, stronger transitions, and richer shot direction without becoming repetitive."
      : "",
    data.enhancementKind === "tone"
      ? "- Keep the same structure and message, but adapt the tone according to the user instruction."
      : "",
    data.enhancementKind === "shoot-ready"
      ? "- Produce a polished final script that is ready for a shoot: clear spoken lines, practical shot suggestions, and no unresolved placeholders."
      : "",
    "",
    "Personalization requirements:",
    `- Speak directly to ${data.targetAudience} and reflect their real pain points/motivations.`,
    `- Make ${data.clientName} feel like the natural solution for this audience.`,
    `- Align every section with the objective: ${data.objective}.`,
    "- Keep delivery human, emotionally relevant, and specific instead of generic ad copy.",
    "- Make every line useful for production: no filler, no vague claims, and no unresolved placeholders.",
    "",
    "Output requirements:",
    "1. Use this structure exactly:",
    "   - Hook",
    "   - Script Body",
    "   - Closing CTA",
    "   - Shot Suggestions (5 bullets max)",
    "2. Keep language clear and natural for spoken delivery.",
    "3. Keep total script length close to the target duration.",
    "4. Avoid placeholder text and avoid markdown tables.",
    "5. Keep the output ready for a writer, director, and editor to understand without extra explanation.",
    isEnhancement
      ? "6. Preserve useful context from previous outputs, but return only the new improved script."
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function extractResponseText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "";
  }

  const outputText = (payload as { output_text?: unknown }).output_text;
  if (typeof outputText === "string" && outputText.trim().length > 0) {
    return outputText.trim();
  }

  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) {
    return "";
  }

  const textChunks: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) {
      continue;
    }

    for (const contentPart of content) {
      if (!contentPart || typeof contentPart !== "object") {
        continue;
      }

      const text = (contentPart as { text?: unknown }).text;
      if (typeof text === "string" && text.trim().length > 0) {
        textChunks.push(text.trim());
      }
    }
  }

  return textChunks.join("\n\n").trim();
}

function extractApiErrorMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") {
    return null;
  }

  const message = (error as { message?: unknown }).message;
  if (typeof message === "string" && message.trim().length > 0) {
    return message.trim();
  }

  return null;
}

async function rewriteIndicToRoman(params: {
  apiKey: string;
  model: string;
  script: string;
  language: GenerateScriptInput["language"];
}): Promise<string | null> {
  const mode =
    params.language === "Tamil"
      ? "Tanglish"
      : params.language === "Hindi"
        ? "Hinglish"
        : "Teglish";

  const rewriteResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      max_output_tokens: 1600,
      input: [
        {
          role: "system",
          content:
            `You transliterate ${params.language} video scripts into ${mode}. Preserve meaning and structure, keep natural spoken style, and output only Roman letters.`,
        },
        {
          role: "user",
          content: [
            `Rewrite the following script into ${mode}.`,
            "Rules:",
            "- Keep the same section headings and flow.",
            "- Keep all brand names and numbers unchanged.",
            "- Do not use Indic script characters.",
            "",
            params.script,
          ].join("\n"),
        },
      ],
    }),
  });

  const payload = (await rewriteResponse.json()) as unknown;

  if (!rewriteResponse.ok) {
    logger.error(
      "Romanized language rewrite request failed:",
      extractApiErrorMessage(payload) || "Unknown rewrite error"
    );
    return null;
  }

  const rewritten = extractResponseText(payload);
  return rewritten || null;
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const permError = requirePermission(session.user.role, "MANAGE_SCRIPTS");
    if (permError) return permError;

    const body = await request.json();
    const parsed = generateScriptSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request data", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "AI script generation is not configured. Please add OPENAI_API_KEY to your environment variables.",
        },
        { status: 503 }
      );
    }

    const model = process.env.OPENAI_SCRIPT_MODEL || "gpt-4o-mini";

    // Look up the client's voice style guide if a clientId was provided.
    // Falls back silently when the client has no trained profile.
    let styleGuide: string | null = null;
    if (parsed.data.clientId) {
      try {
        const voiceModel = (prisma as unknown as {
          clientVoiceProfile: {
            findUnique: (args: unknown) => Promise<{ styleGuide: string | null } | null>;
          };
        }).clientVoiceProfile;
        const profile = await voiceModel.findUnique({
          where: { clientId: parsed.data.clientId },
          select: { styleGuide: true },
        });
        if (profile?.styleGuide && profile.styleGuide.trim().length > 0) {
          styleGuide = profile.styleGuide.trim();
        }
      } catch (err) {
        logger.error("voice profile lookup failed (continuing without style)", err);
      }
    }

    const systemBase =
      "You are a senior ad copywriter for short-form and long-form video campaigns. Produce high-converting scripts that are direct, brand-safe, and easy for creators to record.";
    const systemContent = styleGuide
      ? `${systemBase}\n\nIMPORTANT — voice match: this script must sound like the creator's own voice. Follow this style guide strictly:\n\n${styleGuide}`
      : systemBase;

    const openAiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.8,
        max_output_tokens: 1400,
        input: [
          {
            role: "system",
            content: systemContent,
          },
          {
            role: "user",
            content: buildPrompt(parsed.data),
          },
        ],
      }),
    });

    const payload = (await openAiResponse.json()) as unknown;

    if (!openAiResponse.ok) {
      const message =
        extractApiErrorMessage(payload) || "Failed to generate script";
      return NextResponse.json(
        { error: `OpenAI request failed: ${message}` },
        { status: 502 }
      );
    }

    const script = extractResponseText(payload);
    if (!script) {
      return NextResponse.json(
        { error: "OpenAI response did not include script text" },
        { status: 502 }
      );
    }

    let finalScript = script;

    if (parsed.data.language !== "English" && containsIndicUnicode(finalScript)) {
      const romanRewrite = await rewriteIndicToRoman({
        apiKey,
        model,
        script: finalScript,
        language: parsed.data.language,
      });

      if (romanRewrite) {
        finalScript = romanRewrite;
      }
    }

    if (parsed.data.language !== "English" && containsIndicUnicode(finalScript)) {
      return NextResponse.json(
        {
          error:
            "Unable to enforce English-letter output right now. Please retry generation.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        script: finalScript,
        model,
        generatedAt: new Date().toISOString(),
        voiceApplied: Boolean(styleGuide),
      },
    });
  } catch (error) {
    logger.error("Error generating script:", error);
    return NextResponse.json(
      { error: "Failed to generate script" },
      { status: 500 }
    );
  }
}
