"""Prompt builder for personalized bilingual (English/Tamil Tanglish) script generation."""

from dataclasses import dataclass
from typing import List, Optional, Literal

Language = Literal["English", "Tamil"]


@dataclass
class ScriptPromptInput:
    title: str
    client_name: str
    platform: str
    objective: str
    target_audience: str
    tone: str
    duration_seconds: int
    key_points: List[str]
    call_to_action: str
    language: Language = "English"
    additional_notes: Optional[str] = None


def estimate_target_words(duration_seconds: int) -> int:
    # Average spoken ad pace: around 140 words per minute.
    return round((duration_seconds / 60) * 140)


def language_instructions(language: Language) -> List[str]:
    if language == "Tamil":
        return [
            "- Language mode: Tamil in Tanglish format.",
            "- Write Tamil speech in English letters only (Roman script).",
            "- Do not use Tamil Unicode script characters.",
            "- Keep it conversational and easy for creators to speak on camera.",
        ]

    return [
        "- Language mode: English.",
        "- Use clear, conversational English suitable for video voice-over.",
    ]


def build_personalized_prompt(data: ScriptPromptInput) -> str:
    target_words = estimate_target_words(data.duration_seconds)
    lines = [
        "Create a production-ready marketing video script.",
        "",
        "Campaign context:",
        f"- Title: {data.title}",
        f"- Client/Brand: {data.client_name}",
        f"- Platform: {data.platform}",
        f"- Objective: {data.objective}",
        f"- Target audience: {data.target_audience}",
        f"- Tone: {data.tone}",
        f"- Duration target: {data.duration_seconds} seconds (~{target_words} words)",
        f"- Call to action: {data.call_to_action}",
        f"- Key points: {'; '.join(data.key_points)}",
        *language_instructions(data.language),
    ]

    if data.additional_notes:
        lines.append(f"- Additional notes: {data.additional_notes.strip()}")

    lines.extend(
        [
            "",
            "Personalization requirements:",
            f"- Speak directly to {data.target_audience} and reflect real pain points/motivations.",
            f"- Make {data.client_name} feel like the natural solution for this audience.",
            f"- Align every section with the objective: {data.objective}.",
            "- Keep delivery human, emotionally relevant, and specific instead of generic ad copy.",
            "",
            "Output requirements:",
            "1. Use this structure exactly:",
            "   - Hook",
            "   - Script Body",
            "   - Closing CTA",
            "   - Shot Suggestions (5 bullets max)",
            "2. Keep language clear and natural for spoken delivery.",
            "3. Keep script length close to the target duration.",
            "4. Avoid placeholder text and markdown tables.",
        ]
    )

    return "\n".join(lines)


if __name__ == "__main__":
    sample = ScriptPromptInput(
        title="Tamil Lead Gen Campaign",
        client_name="Wynza Digital",
        platform="Instagram Reel",
        objective="Drive qualified leads",
        target_audience="SMB owners in Chennai",
        tone="Friendly",
        duration_seconds=45,
        key_points=["Fast setup", "Affordable pricing", "Dedicated support"],
        call_to_action="DM now to book a free consultation",
        language="Tamil",
        additional_notes="Keep it modern and avoid formal words.",
    )
    print(build_personalized_prompt(sample))
