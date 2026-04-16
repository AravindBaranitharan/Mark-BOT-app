import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth/config";
import { logger } from "@/lib/logger";

const languageSchema = z.enum(["English", "Tamil"]);
const tamilUnicodeRegex = /[\u0B80-\u0BFF]/;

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
});

type GenerateScriptInput = z.infer<typeof generateScriptSchema>;

function estimateTargetWords(durationSeconds: number): number {
  // Average conversational ad pace: around 140 words / minute.
  return Math.round((durationSeconds / 60) * 140);
}

function containsTamilUnicode(text: string): boolean {
  return tamilUnicodeRegex.test(text);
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

  return [
    "- Language mode: English.",
    "- Use clear, conversational English suitable for video voice-over.",
  ];
}

function buildPrompt(data: GenerateScriptInput): string {
  const targetWords = estimateTargetWords(data.durationSeconds);
  const notes = data.additionalNotes?.trim();
  const languageInstructions = getLanguageInstructions(data.language);

  return [
    "Create a production-ready marketing video script.",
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
    ...languageInstructions,
    notes ? `- Additional notes: ${notes}` : "",
    "",
    "Personalization requirements:",
    `- Speak directly to ${data.targetAudience} and reflect their real pain points/motivations.`,
    `- Make ${data.clientName} feel like the natural solution for this audience.`,
    `- Align every section with the objective: ${data.objective}.`,
    "- Keep delivery human, emotionally relevant, and specific instead of generic ad copy.",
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

async function rewriteTamilToTanglish(params: {
  apiKey: string;
  model: string;
  script: string;
}): Promise<string | null> {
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
            "You transliterate Tamil video scripts into Tanglish. Preserve meaning and structure, keep natural spoken style, and output only Roman letters (no Tamil Unicode).",
        },
        {
          role: "user",
          content: [
            "Rewrite the following script into Tanglish.",
            "Rules:",
            "- Keep the same section headings and flow.",
            "- Keep all brand names and numbers unchanged.",
            "- Do not use Tamil script characters.",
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
      "Tanglish rewrite request failed:",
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
            content:
              "You are a senior ad copywriter for short-form and long-form video campaigns. Produce high-converting scripts that are direct, brand-safe, and easy for creators to record.",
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

    if (parsed.data.language === "Tamil" && containsTamilUnicode(finalScript)) {
      const tanglishRewrite = await rewriteTamilToTanglish({
        apiKey,
        model,
        script: finalScript,
      });

      if (tanglishRewrite) {
        finalScript = tanglishRewrite;
      }
    }

    if (parsed.data.language === "Tamil" && containsTamilUnicode(finalScript)) {
      return NextResponse.json(
        {
          error:
            "Unable to enforce Tanglish output right now. Please retry generation.",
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
