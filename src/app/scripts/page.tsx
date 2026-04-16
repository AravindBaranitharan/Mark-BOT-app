"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ScrollText,
  Search,
  Sparkles,
  Edit,
  Eye,
  Download,
  Copy,
  Loader2,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ScriptsSkeleton } from "@/components/layout/skeletons";
interface ScriptItem {
  id: number;
  title: string;
  client: string;
  status: "Draft" | "In Review" | "Final Draft" | "Approved";
  lastModified: string;
  pages: number;
  duration: string;
  team: string;
  version: string;
  content?: string;
}

const PLATFORM_OPTIONS = [
  "Instagram Reel",
  "YouTube Short",
  "YouTube Video",
  "LinkedIn",
  "Facebook",
  "Website",
] as const;

const TONE_OPTIONS = [
  "Professional",
  "Friendly",
  "Bold",
  "Luxury",
  "Conversational",
  "Storytelling",
] as const;

const LANGUAGE_OPTIONS = ["English", "Tamil"] as const;

interface ScriptGeneratorForm {
  title: string;
  clientName: string;
  platform: (typeof PLATFORM_OPTIONS)[number];
  objective: string;
  targetAudience: string;
  tone: (typeof TONE_OPTIONS)[number];
  durationSeconds: number;
  keyPointsText: string;
  callToAction: string;
  language: (typeof LANGUAGE_OPTIONS)[number];
  additionalNotes: string;
}

const initialFormState: ScriptGeneratorForm = {
  title: "",
  clientName: "",
  platform: "Instagram Reel",
  objective: "",
  targetAudience: "",
  tone: "Professional",
  durationSeconds: 45,
  keyPointsText: "",
  callToAction: "",
  language: "English",
  additionalNotes: "",
};

const mockScripts: ScriptItem[] = [
  {
    id: 1,
    title: "Product Launch Commercial",
    client: "TechCorp",
    status: "Final Draft",
    lastModified: "2024-01-14",
    pages: 8,
    duration: "2:30",
    team: "Alpha",
    version: "v3.2",
  },
  {
    id: 2,
    title: "Corporate Training Module 1",
    client: "EduSoft",
    status: "In Review",
    lastModified: "2024-01-13",
    pages: 12,
    duration: "5:45",
    team: "Del",
    version: "v2.1",
  },
  {
    id: 3,
    title: "Social Media Campaign Scripts",
    client: "Fashion Forward",
    status: "Draft",
    lastModified: "2024-01-12",
    pages: 6,
    duration: "1:20",
    team: "Sigma",
    version: "v1.4",
  },
  {
    id: 4,
    title: "Brand Documentary Script",
    client: "Heritage Co.",
    status: "Final Draft",
    lastModified: "2024-01-11",
    pages: 25,
    duration: "12:00",
    team: "Alpha",
    version: "v4.0",
  },
];

const statusColors: Record<ScriptItem["status"], string> = {
  Draft: "bg-secondary text-secondary-foreground",
  "In Review": "bg-primary text-primary-foreground",
  "Final Draft": "bg-secondary text-secondary-foreground",
  Approved: "bg-primary text-primary-foreground",
};

function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function estimatePageCount(script: string): number {
  const words = script
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 130));
}

function toIsoDate(dateInput: Date): string {
  return dateInput.toISOString().slice(0, 10);
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function ScriptsPage() {
  const pathname = usePathname();
  const [scripts, setScripts] = useState<ScriptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [generatedScript, setGeneratedScript] = useState("");
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [form, setForm] = useState<ScriptGeneratorForm>(initialFormState);

  useEffect(() => {
    setLoading(true);

    const timer = setTimeout(() => {
      setScripts(mockScripts);
      setLoading(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [pathname]);

  const updateForm = <T extends keyof ScriptGeneratorForm>(
    field: T,
    value: ScriptGeneratorForm[T]
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleReset = () => {
    setForm(initialFormState);
  };

  const handleCopyScript = async (scriptText: string) => {
    try {
      await navigator.clipboard.writeText(scriptText);
      toast.success("Script copied to clipboard");
    } catch {
      toast.error("Failed to copy script");
    }
  };

  const downloadScript = (scriptText: string, title: string) => {
    const filename = `${toSlug(title) || "generated-script"}.txt`;
    const file = new Blob([scriptText], { type: "text/plain;charset=utf-8" });
    const fileUrl = URL.createObjectURL(file);

    const link = document.createElement("a");
    link.href = fileUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(fileUrl);
    toast.success("Script downloaded");
  };

  const handleGenerateScript = async () => {
    if (
      !form.title.trim() ||
      !form.clientName.trim() ||
      !form.objective.trim() ||
      !form.targetAudience.trim() ||
      !form.callToAction.trim() ||
      !form.language.trim()
    ) {
      toast.error("Please fill all required fields before generating");
      return;
    }

    const keyPoints = form.keyPointsText
      .split("\n")
      .map((point) => point.trim())
      .filter(Boolean);

    if (keyPoints.length === 0) {
      toast.error("Add at least one key point");
      return;
    }

    setGenerating(true);

    try {
      const response = await fetch("/api/scripts/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: form.title,
          clientName: form.clientName,
          platform: form.platform,
          objective: form.objective,
          targetAudience: form.targetAudience,
          tone: form.tone,
          durationSeconds: form.durationSeconds,
          keyPoints,
          callToAction: form.callToAction,
          language: form.language,
          additionalNotes: form.additionalNotes || undefined,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const errorMessage =
          result && typeof result.error === "string"
            ? result.error
            : "Failed to generate script";
        toast.error(errorMessage);
        return;
      }

      if (
        !result ||
        typeof result !== "object" ||
        !("data" in result) ||
        !result.data ||
        typeof result.data !== "object" ||
        typeof result.data.script !== "string"
      ) {
        toast.error("Received an invalid response from the server");
        return;
      }

      const scriptText = result.data.script.trim();
      const scriptGeneratedAt =
        typeof result.data.generatedAt === "string"
          ? result.data.generatedAt
          : new Date().toISOString();

      setGeneratedScript(scriptText);
      setGeneratedAt(scriptGeneratedAt);
      setScripts((prevScripts) => [
        {
          id: Date.now(),
          title: form.title,
          client: form.clientName,
          status: "Draft",
          lastModified: toIsoDate(new Date()),
          pages: estimatePageCount(scriptText),
          duration: formatDuration(form.durationSeconds),
          team: "AI Studio",
          version: "v1.0",
          content: scriptText,
        },
        ...prevScripts,
      ]);

      toast.success("Script generated");
    } catch {
      toast.error("Something went wrong while generating the script");
    } finally {
      setGenerating(false);
    }
  };

  const filteredScripts = scripts.filter(
    (script) =>
      script.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      script.client.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const aiDraftCount = scripts.filter((script) => script.team === "AI Studio").length;

  return (
    <DashboardLayout loading={loading} skeleton={<ScriptsSkeleton />}>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white">
              AI Script Generator
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Generate ready-to-record marketing scripts and keep drafts in one place.
            </p>
          </div>
          <Badge variant="outline" className="w-fit">
            Beta
          </Badge>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <Card className="xl:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5" />
                Script Inputs
              </CardTitle>
              <CardDescription>
                Fill campaign details, then generate a script draft.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="script-title">Script Title</Label>
                  <Input
                    id="script-title"
                    placeholder="Example: Summer Offer Launch"
                    value={form.title}
                    onChange={(event) => updateForm("title", event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="client-name">Client / Brand</Label>
                  <Input
                    id="client-name"
                    placeholder="Example: Wynza Fitness"
                    value={form.clientName}
                    onChange={(event) =>
                      updateForm("clientName", event.target.value)
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Platform</Label>
                  <Select
                    value={form.platform}
                    onValueChange={(value) =>
                      updateForm("platform", value as ScriptGeneratorForm["platform"])
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select platform" />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORM_OPTIONS.map((platform) => (
                        <SelectItem key={platform} value={platform}>
                          {platform}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tone</Label>
                  <Select
                    value={form.tone}
                    onValueChange={(value) =>
                      updateForm("tone", value as ScriptGeneratorForm["tone"])
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select tone" />
                    </SelectTrigger>
                    <SelectContent>
                      {TONE_OPTIONS.map((tone) => (
                        <SelectItem key={tone} value={tone}>
                          {tone}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="duration-seconds">Duration (seconds)</Label>
                  <Input
                    id="duration-seconds"
                    type="number"
                    min={15}
                    max={600}
                    value={form.durationSeconds}
                    onChange={(event) => {
                      const parsedValue = Number(event.target.value);
                      if (Number.isNaN(parsedValue)) {
                        return;
                      }
                      updateForm(
                        "durationSeconds",
                        Math.max(15, Math.min(600, parsedValue))
                      );
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="objective">Objective</Label>
                <Input
                  id="objective"
                  placeholder="Example: Drive lead form submissions for April campaign"
                  value={form.objective}
                  onChange={(event) => updateForm("objective", event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="target-audience">Target Audience</Label>
                <Input
                  id="target-audience"
                  placeholder="Example: Business owners 25-40 in Bangalore"
                  value={form.targetAudience}
                  onChange={(event) =>
                    updateForm("targetAudience", event.target.value)
                  }
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="call-to-action">Call to Action</Label>
                  <Input
                    id="call-to-action"
                    placeholder="Example: Book a free strategy call today"
                    value={form.callToAction}
                    onChange={(event) =>
                      updateForm("callToAction", event.target.value)
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Language</Label>
                  <Select
                    value={form.language}
                    onValueChange={(value) =>
                      updateForm("language", value as ScriptGeneratorForm["language"])
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select language" />
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGE_OPTIONS.map((language) => (
                        <SelectItem key={language} value={language}>
                          {language === "Tamil" ? "Tamil (Tanglish)" : language}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {form.language === "Tamil" && (
                    <p className="text-xs text-muted-foreground">
                      Tamil output will be generated in Tanglish (Tamil words in English letters).
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="key-points">
                  Key Points (one point per line)
                </Label>
                <Textarea
                  id="key-points"
                  rows={5}
                  placeholder={
                    "Highlight 3x ROI in first month\nMention 24-hour setup support\nInclude limited-time discount"
                  }
                  value={form.keyPointsText}
                  onChange={(event) =>
                    updateForm("keyPointsText", event.target.value)
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="additional-notes">Additional Notes (optional)</Label>
                <Textarea
                  id="additional-notes"
                  rows={3}
                  placeholder="Any compliance lines, specific words to avoid, or special messaging constraints."
                  value={form.additionalNotes}
                  onChange={(event) =>
                    updateForm("additionalNotes", event.target.value)
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={handleGenerateScript}
                  disabled={generating}
                  className="min-w-44"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 mr-2" />
                      Generate Script
                    </>
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleReset}
                  disabled={generating}
                >
                  Reset Inputs
                </Button>
                <p className="text-xs text-muted-foreground">
                  Requires `OPENAI_API_KEY` in server environment.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Generated Output</CardTitle>
              <CardDescription>
                Review, copy, or download your latest AI-generated script.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {generating && (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  <Loader2 className="h-5 w-5 mx-auto mb-2 animate-spin" />
                  Building your script draft...
                </div>
              )}

              {!generating && generatedScript && (
                <>
                  <div className="rounded-md border p-4 max-h-[460px] overflow-y-auto bg-muted/20">
                    <pre className="whitespace-pre-wrap text-sm leading-6 font-sans">
                      {generatedScript}
                    </pre>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      Generated{" "}
                      {generatedAt
                        ? new Date(generatedAt).toLocaleString()
                        : "just now"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopyScript(generatedScript)}
                      >
                        <Copy className="h-4 w-4 mr-1" />
                        Copy
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          downloadScript(generatedScript, form.title || "script")
                        }
                      >
                        <Download className="h-4 w-4 mr-1" />
                        Download
                      </Button>
                    </div>
                  </div>
                </>
              )}

              {!generating && !generatedScript && (
                <div className="rounded-md border border-dashed p-6 text-center">
                  <Sparkles className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
                  <h3 className="text-sm font-medium">No generated script yet</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Fill inputs and click Generate Script to create your first draft.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              placeholder="Search scripts by title or client..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex gap-2">
            <Badge variant="outline" className="px-3 py-1">
              Total Scripts: {scripts.length}
            </Badge>
            <Badge variant="outline" className="px-3 py-1">
              AI Drafts: {aiDraftCount}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredScripts.map((script) => (
            <Card key={script.id} className="hover:shadow-lg transition-shadow">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="text-base sm:text-lg mb-1">
                      {script.title}
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      {script.client}
                    </CardDescription>
                  </div>
                  <Badge className={statusColors[script.status]}>
                    {script.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Pages:</span>
                    <span className="font-medium">{script.pages}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Duration:</span>
                    <span className="font-medium">{script.duration}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Team:</span>
                    <span className="font-medium">{script.team}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Version:</span>
                    <span className="font-medium">{script.version}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Modified:</span>
                    <span className="font-medium">{script.lastModified}</span>
                  </div>

                  <div className="flex gap-2 pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        if (script.content) {
                          setGeneratedScript(script.content);
                          setGeneratedAt(new Date().toISOString());
                          toast.success("Loaded script in output panel");
                          return;
                        }
                        toast.info("Detailed viewer for legacy scripts is coming soon");
                      }}
                    >
                      <Eye className="h-4 w-4 mr-1" />
                      View
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() =>
                        toast.info(
                          "Inline editing for library scripts will be added next"
                        )
                      }
                    >
                      <Edit className="h-4 w-4 mr-1" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (script.content) {
                          downloadScript(script.content, script.title);
                          return;
                        }
                        toast.info("Download is available for generated drafts");
                      }}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {filteredScripts.length === 0 && (
          <div className="text-center py-12">
            <ScrollText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No scripts found
            </h3>
            <p className="text-gray-600">
              {searchTerm
                ? "Try adjusting your search terms."
                : "Generate your first AI script to get started."}
            </p>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
