"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ScrollText,
  Search,
  Sparkles,
  Edit,
  Eye,
  Download,
  Copy,
  Loader2,
  Trash2,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ScriptsSkeleton } from "@/components/layout/skeletons";

interface ScriptItem {
  id: string;
  title: string;
  clientName: string;
  content: string;
  status: "Draft" | "In Review" | "Final Draft" | "Approved";
  platform?: string;
  tone?: string;
  language?: string;
  durationSec?: number;
  team: string;
  version: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: string; name: string };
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

const SCRIPT_STATUS_OPTIONS = ["Draft", "In Review", "Final Draft", "Approved"] as const;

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

const statusColors: Record<string, string> = {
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
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 130));
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function ScriptsPage() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const [scripts, setScripts] = useState<ScriptItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [generatedScript, setGeneratedScript] = useState("");
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [form, setForm] = useState<ScriptGeneratorForm>(initialFormState);

  // Edit dialog state
  const [editScript, setEditScript] = useState<ScriptItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editClientName, setEditClientName] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [editVersion, setEditVersion] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // View dialog state
  const [viewScript, setViewScript] = useState<ScriptItem | null>(null);

  const fetchScripts = useCallback(async () => {
    try {
      const res = await fetch("/api/scripts");
      const data = await res.json();
      if (data.success) setScripts(data.data || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session?.user?.id) return;
    setLoading(true);
    fetchScripts();
  }, [session?.user?.id, pathname, fetchScripts]);

  const updateForm = <T extends keyof ScriptGeneratorForm>(
    field: T,
    value: ScriptGeneratorForm[T],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => setForm(initialFormState);

  const handleCopyScript = async (scriptText: string) => {
    try {
      await navigator.clipboard.writeText(scriptText);
      toast.success("Script copied to clipboard");
    } catch {
      toast.error("Failed to copy script");
    }
  };

  const downloadScript = (scriptText: string, title: string) => {
    const filename = `${toSlug(title) || "script"}.txt`;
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
      !form.callToAction.trim()
    ) {
      toast.error("Please fill all required fields before generating");
      return;
    }

    const keyPoints = form.keyPointsText
      .split("\n")
      .map((p) => p.trim())
      .filter(Boolean);

    if (keyPoints.length === 0) {
      toast.error("Add at least one key point");
      return;
    }

    setGenerating(true);

    try {
      const response = await fetch("/api/scripts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
        toast.error(result?.error || "Failed to generate script");
        return;
      }

      if (!result?.data?.script || typeof result.data.script !== "string") {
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

      // Save to DB
      try {
        const saveRes = await fetch("/api/scripts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title,
            clientName: form.clientName,
            content: scriptText,
            status: "Draft",
            platform: form.platform,
            tone: form.tone,
            language: form.language,
            durationSec: form.durationSeconds,
            team: "AI Studio",
            version: "v1.0",
          }),
        });
        const saveData = await saveRes.json();
        if (saveData.success) {
          setScripts((prev) => [saveData.data, ...prev]);
          toast.success("Script generated and saved");
        } else {
          toast.success("Script generated");
        }
      } catch {
        toast.success("Script generated");
      }
    } catch {
      toast.error("Something went wrong while generating the script");
    } finally {
      setGenerating(false);
    }
  };

  function openEdit(script: ScriptItem) {
    setEditScript(script);
    setEditTitle(script.title);
    setEditClientName(script.clientName);
    setEditContent(script.content);
    setEditStatus(script.status);
    setEditVersion(script.version);
  }

  async function handleSaveEdit() {
    if (!editScript || !editTitle.trim() || !editContent.trim()) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/scripts/${editScript.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          clientName: editClientName.trim(),
          content: editContent.trim(),
          status: editStatus,
          version: editVersion,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setScripts((prev) =>
          prev.map((s) => (s.id === editScript.id ? data.data : s)),
        );
        toast.success("Script saved");
        setEditScript(null);
      } else {
        toast.error(data.error || "Failed to save script");
      }
    } catch {
      toast.error("Failed to save script");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteScript(script: ScriptItem) {
    if (!confirm(`Delete "${script.title}"?`)) return;
    try {
      const res = await fetch(`/api/scripts/${script.id}`, { method: "DELETE" });
      if (res.ok) {
        setScripts((prev) => prev.filter((s) => s.id !== script.id));
        toast.success("Script deleted");
      } else {
        toast.error("Failed to delete script");
      }
    } catch {
      toast.error("Failed to delete script");
    }
  }

  const filteredScripts = scripts.filter(
    (s) =>
      s.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.clientName.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const aiDraftCount = scripts.filter((s) => s.team === "AI Studio").length;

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
          <Badge variant="outline" className="w-fit">Beta</Badge>
        </div>

        {/* Generator + Output */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <Card className="xl:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5" /> Script Inputs
              </CardTitle>
              <CardDescription>Fill campaign details, then generate a script draft.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="script-title">Script Title</Label>
                  <Input
                    id="script-title"
                    placeholder="Example: Summer Offer Launch"
                    value={form.title}
                    onChange={(e) => updateForm("title", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="client-name">Client / Brand</Label>
                  <Input
                    id="client-name"
                    placeholder="Example: Mark Bot Fitness"
                    value={form.clientName}
                    onChange={(e) => updateForm("clientName", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Platform</Label>
                  <Select
                    value={form.platform}
                    onValueChange={(v) => updateForm("platform", v as ScriptGeneratorForm["platform"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PLATFORM_OPTIONS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tone</Label>
                  <Select
                    value={form.tone}
                    onValueChange={(v) => updateForm("tone", v as ScriptGeneratorForm["tone"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TONE_OPTIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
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
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (!Number.isNaN(v)) updateForm("durationSeconds", Math.max(15, Math.min(600, v)));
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
                  onChange={(e) => updateForm("objective", e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="target-audience">Target Audience</Label>
                <Input
                  id="target-audience"
                  placeholder="Example: Business owners 25-40 in Bangalore"
                  value={form.targetAudience}
                  onChange={(e) => updateForm("targetAudience", e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="call-to-action">Call to Action</Label>
                  <Input
                    id="call-to-action"
                    placeholder="Example: Book a free strategy call today"
                    value={form.callToAction}
                    onChange={(e) => updateForm("callToAction", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Language</Label>
                  <Select
                    value={form.language}
                    onValueChange={(v) => updateForm("language", v as ScriptGeneratorForm["language"])}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LANGUAGE_OPTIONS.map((l) => (
                        <SelectItem key={l} value={l}>
                          {l === "Tamil" ? "Tamil (Tanglish)" : l}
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
                <Label htmlFor="key-points">Key Points (one point per line)</Label>
                <Textarea
                  id="key-points"
                  rows={5}
                  placeholder={"Highlight 3x ROI in first month\nMention 24-hour setup support\nInclude limited-time discount"}
                  value={form.keyPointsText}
                  onChange={(e) => updateForm("keyPointsText", e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="additional-notes">Additional Notes (optional)</Label>
                <Textarea
                  id="additional-notes"
                  rows={3}
                  placeholder="Any compliance lines, specific words to avoid, or special messaging constraints."
                  value={form.additionalNotes}
                  onChange={(e) => updateForm("additionalNotes", e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={handleGenerateScript} disabled={generating} className="min-w-44">
                  {generating ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Generating...</>
                  ) : (
                    <><Sparkles className="h-4 w-4 mr-2" />Generate Script</>
                  )}
                </Button>
                <Button variant="outline" onClick={handleReset} disabled={generating}>
                  Reset Inputs
                </Button>
                <p className="text-xs text-muted-foreground">
                  Requires <code>OPENAI_API_KEY</code> in server environment.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Generated Output</CardTitle>
              <CardDescription>Review, copy, or download your latest AI-generated script.</CardDescription>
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
                    <pre className="whitespace-pre-wrap text-sm leading-6 font-sans">{generatedScript}</pre>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-muted-foreground">
                      Generated {generatedAt ? new Date(generatedAt).toLocaleString() : "just now"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => handleCopyScript(generatedScript)}>
                        <Copy className="h-4 w-4 mr-1" /> Copy
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => downloadScript(generatedScript, form.title || "script")}
                      >
                        <Download className="h-4 w-4 mr-1" /> Download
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

        {/* Search + counters */}
        <div className="flex flex-col md:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              placeholder="Search scripts by title or client..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex gap-2">
            <Badge variant="outline" className="px-3 py-1">Total: {scripts.length}</Badge>
            <Badge variant="outline" className="px-3 py-1">AI Drafts: {aiDraftCount}</Badge>
          </div>
        </div>

        {/* Script cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredScripts.map((script) => (
            <Card key={script.id} className="hover:shadow-lg transition-shadow">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <CardTitle className="text-base mb-1 truncate">{script.title}</CardTitle>
                    <CardDescription className="text-xs">{script.clientName}</CardDescription>
                  </div>
                  <Badge className={`${statusColors[script.status] ?? ""} ml-2 shrink-0`}>
                    {script.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Pages:</span>
                    <span className="font-medium">{estimatePageCount(script.content)}</span>
                  </div>
                  {script.durationSec && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Duration:</span>
                      <span className="font-medium">{formatDuration(script.durationSec)}</span>
                    </div>
                  )}
                  {script.platform && (
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Platform:</span>
                      <span className="font-medium">{script.platform}</span>
                    </div>
                  )}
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
                    <span className="font-medium">
                      {new Date(script.updatedAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>

                  <div className="flex gap-2 pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => setViewScript(script)}
                    >
                      <Eye className="h-4 w-4 mr-1" /> View
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openEdit(script)}
                    >
                      <Edit className="h-4 w-4 mr-1" /> Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadScript(script.content, script.title)}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:text-red-600 hover:bg-red-50"
                      onClick={() => handleDeleteScript(script)}
                    >
                      <Trash2 className="h-4 w-4" />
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
            <h3 className="text-lg font-medium text-gray-900 mb-2">No scripts found</h3>
            <p className="text-gray-600">
              {searchTerm
                ? "Try adjusting your search terms."
                : "Generate your first AI script to get started."}
            </p>
          </div>
        )}
      </div>

      {/* View Script Dialog */}
      <Dialog open={!!viewScript} onOpenChange={(o) => { if (!o) setViewScript(null); }}>
        <DialogContent className="sm:max-w-[640px] max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{viewScript?.title}</DialogTitle>
            <p className="text-xs text-muted-foreground">{viewScript?.clientName}</p>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 rounded-md border p-4 bg-muted/20">
            <pre className="whitespace-pre-wrap text-sm leading-6 font-sans">
              {viewScript?.content}
            </pre>
          </div>
          <DialogFooter className="flex gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => viewScript && handleCopyScript(viewScript.content)}
            >
              <Copy className="h-4 w-4 mr-1" /> Copy
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => viewScript && downloadScript(viewScript.content, viewScript.title)}
            >
              <Download className="h-4 w-4 mr-1" /> Download
            </Button>
            <Button variant="outline" size="sm" onClick={() => setViewScript(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Script Dialog */}
      <Dialog open={!!editScript} onOpenChange={(o) => { if (!o) setEditScript(null); }}>
        <DialogContent className="sm:max-w-[640px] max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Edit Script</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto flex-1 pr-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Title *</Label>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Script title"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Client / Brand *</Label>
                <Input
                  value={editClientName}
                  onChange={(e) => setEditClientName(e.target.value)}
                  placeholder="Client name"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select value={editStatus} onValueChange={setEditStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SCRIPT_STATUS_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Version</Label>
                <Input
                  value={editVersion}
                  onChange={(e) => setEditVersion(e.target.value)}
                  placeholder="v1.0"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Script Content *</Label>
              <Textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={14}
                placeholder="Paste or type the script content here..."
                className="resize-none font-mono text-sm"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditScript(null)}
              disabled={savingEdit}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveEdit}
              disabled={savingEdit || !editTitle.trim() || !editContent.trim()}
              className="bg-[#163300] hover:bg-[#163300]/90 text-white"
            >
              {savingEdit && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Save Script
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
