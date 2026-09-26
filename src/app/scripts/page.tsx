"use client";

import { BoldText } from "@/components/ui/bold-text";
import { useEffect, useRef, useState, useCallback } from "react";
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
  CheckCircle,
  Send,
  UserRound,
  Bot,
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
  clientId?: string | null;
  shootId?: string | null;
  sharedWithClientAt?: string | null;
  clientApprovalStatus?: "approved" | "changes_requested" | null;
  clientApprovalNote?: string | null;
  clientApprovedAt?: string | null;
  client?: ClientOption | null;
  shoot?: ShootOption | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: { id: string; name: string };
}

interface ClientOption {
  id: string;
  name: string;
  company?: string | null;
  email?: string | null;
}

interface ShootOption {
  id: string;
  title: string;
  date: string;
  status: string;
  location?: string | null;
  shootType?: string | null;
  duration?: string | null;
  timeSlot?: string | null;
  client?: ClientOption | null;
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

const LANGUAGE_OPTIONS = ["English", "Tamil", "Hindi", "Telugu"] as const;

const SCRIPT_STATUS_OPTIONS = ["Draft", "In Review", "Final Draft", "Approved"] as const;

const ENHANCEMENT_KIND_OPTIONS = [
  { value: "custom", label: "Custom Change" },
  { value: "shorter", label: "Make Shorter" },
  { value: "longer", label: "Expand Detail" },
  { value: "tone", label: "Change Tone" },
  { value: "shoot-ready", label: "Shoot Ready" },
] as const;

type EnhancementKind = (typeof ENHANCEMENT_KIND_OPTIONS)[number]["value"];

type ChatMessage =
  | {
      id: string;
      role: "user";
      kind: "initial" | "enhancement";
      enhancementKind?: EnhancementKind;
      content: string;
      timestamp: string;
    }
  | {
      id: string;
      role: "assistant";
      scriptId: string | null;
      title: string;
      clientName: string;
      version: string;
      status: ScriptItem["status"];
      content: string;
      timestamp: string;
    };

function createMessageId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

interface ScriptGeneratorForm {
  title: string;
  clientName: string;
  clientId: string;
  shootId: string;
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
  clientId: "",
  shootId: "",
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

function clientScriptBadge(script: ScriptItem) {
  if (script.clientApprovalStatus === "approved") {
    return (
      <Badge className="bg-green-100 text-green-800 hover:bg-green-100" title="Approved by the client">
        Client approved
      </Badge>
    );
  }
  if (script.clientApprovalStatus === "changes_requested") {
    return (
      <Badge
        className="bg-amber-100 text-amber-800 hover:bg-amber-100"
        title={script.clientApprovalNote || "Client requested changes"}
      >
        Client requested changes
      </Badge>
    );
  }
  if (script.sharedWithClientAt) {
    return (
      <Badge variant="outline" title="Waiting for the client to respond">
        Sent to client
      </Badge>
    );
  }
  return null;
}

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

function getBaseScriptTitle(title: string): string {
  return title.trim().replace(/\s+\d+$/, "").trim();
}

function getScriptTitleNumber(title: string): number | null {
  const match = title.trim().match(/\s+(\d+)$/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function getNumberedScriptTitle(title: string, number: number): string {
  const baseTitle = getBaseScriptTitle(title) || title.trim();
  return `${baseTitle} ${number}`;
}

function isScriptReadyShootStatus(status: string): boolean {
  const normalized = status.toLowerCase().replace(/[\s-]+/g, "_");
  return (
    normalized === "scheduled" ||
    normalized === "ready_to_shoot" ||
    normalized === "shooted"
  );
}

function formatShootSchedule(shoot: ShootOption): string {
  const date = new Date(shoot.date);
  const dateText = Number.isNaN(date.getTime())
    ? shoot.date
    : date.toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
  const parts = [dateText, shoot.location, shoot.duration, shoot.timeSlot].filter(Boolean);
  return parts.join(" - ");
}

export default function ScriptsPage() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const [scripts, setScripts] = useState<ScriptItem[]>([]);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [shoots, setShoots] = useState<ShootOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [shootsLoading, setShootsLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [enhancementKind, setEnhancementKind] = useState<EnhancementKind>("custom");
  const [enhancementInstruction, setEnhancementInstruction] = useState("");
  const [enhancing, setEnhancing] = useState(false);
  const [form, setForm] = useState<ScriptGeneratorForm>(initialFormState);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const latestAssistant = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (message.role === "assistant") return message;
    }
    return undefined;
  })();

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, generating, enhancing]);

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

  const fetchClients = useCallback(async () => {
    setClientsLoading(true);
    try {
      const res = await fetch("/api/clients");
      const data = await res.json();
      if (data.success) {
        setClients(data.data || []);
      }
    } catch {
      // silent
    } finally {
      setClientsLoading(false);
    }
  }, []);

  const fetchShootsForClient = useCallback(async (clientId: string) => {
    if (!clientId) {
      setShoots([]);
      return;
    }

    setShootsLoading(true);
    try {
      const res = await fetch(`/api/shoots?clientId=${encodeURIComponent(clientId)}&light=1`);
      const data = await res.json();
      if (data.success) {
        setShoots((data.data || []).filter((shoot: ShootOption) => isScriptReadyShootStatus(shoot.status)));
      }
    } catch {
      setShoots([]);
    } finally {
      setShootsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session?.user?.id) return;
    setLoading(true);
    fetchScripts();
    fetchClients();
  }, [session?.user?.id, pathname, fetchScripts, fetchClients]);

  const updateForm = <T extends keyof ScriptGeneratorForm>(
    field: T,
    value: ScriptGeneratorForm[T],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => setForm(initialFormState);

  const selectedShoot = shoots.find((shoot) => shoot.id === form.shootId) || null;

  const handleClientSelect = (clientId: string) => {
    if (clientId === "__manual__") {
      setForm((prev) => ({ ...prev, clientId: "", shootId: "" }));
      setShoots([]);
      return;
    }

    const client = clients.find((item) => item.id === clientId);
    setForm((prev) => ({
      ...prev,
      clientId,
      shootId: "",
      clientName: client?.name || prev.clientName,
    }));
    fetchShootsForClient(clientId);
  };

  const handleShootSelect = (shootId: string) => {
    if (shootId === "__none__") {
      setForm((prev) => ({ ...prev, shootId: "" }));
      return;
    }

    const shoot = shoots.find((item) => item.id === shootId);
    setForm((prev) => ({
      ...prev,
      shootId,
      title: shoot?.title ? getBaseScriptTitle(shoot.title) : prev.title,
      clientName: shoot?.client?.name || prev.clientName,
    }));
  };

  const getRelatedScriptContext = useCallback(
    (title: string, clientName: string, currentContent: string, currentVersion?: string) => {
      const normalizedTitle = getBaseScriptTitle(title).toLowerCase();
      const normalizedClient = clientName.trim().toLowerCase();
      const related = scripts
        .filter(
          (script) =>
            getBaseScriptTitle(script.title).toLowerCase() === normalizedTitle &&
            script.clientName.trim().toLowerCase() === normalizedClient,
        )
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        )
        .map((script) => ({
          title: script.title,
          version: script.version,
          status: script.status,
          content: script.content,
        }));

      if (
        currentContent.trim() &&
        !related.some((script) => script.content.trim() === currentContent.trim())
      ) {
        related.push({
          title,
          version: currentVersion || "Current",
          status: "Draft",
          content: currentContent,
        });
      }

      return related.slice(-8);
    },
    [scripts],
  );

  const buildThreadFromScript = useCallback(
    (script: ScriptItem): ChatMessage[] => {
      const normalizedTitle = getBaseScriptTitle(script.title).toLowerCase();
      const normalizedClient = script.clientName.trim().toLowerCase();
      return scripts
        .filter(
          (item) =>
            getBaseScriptTitle(item.title).toLowerCase() === normalizedTitle &&
            item.clientName.trim().toLowerCase() === normalizedClient,
        )
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        )
        .map<ChatMessage>((item) => ({
          id: createMessageId(`assistant-${item.id}`),
          role: "assistant",
          scriptId: item.id,
          title: item.title,
          clientName: item.clientName,
          version: item.version,
          status: item.status,
          content: item.content,
          timestamp: item.createdAt,
        }));
    },
    [scripts],
  );

  const getNextVersion = useCallback(
    (title: string, clientName: string) => {
      const normalizedTitle = getBaseScriptTitle(title).toLowerCase();
      const versionNumbers = scripts
        .filter(
          (script) =>
            getBaseScriptTitle(script.title).toLowerCase() === normalizedTitle &&
            script.clientName.trim().toLowerCase() === clientName.trim().toLowerCase(),
        )
        .map((script) => Number(script.version.replace(/^v/i, "")))
        .filter((version) => Number.isFinite(version));

      const latest = versionNumbers.length > 0 ? Math.max(...versionNumbers) : 1;
      return `v${(latest + 1).toFixed(1)}`;
    },
    [scripts],
  );

  const getNextTitleNumber = useCallback(
    (title: string, clientName: string) => {
      const normalizedTitle = getBaseScriptTitle(title).toLowerCase();
      const normalizedClient = clientName.trim().toLowerCase();
      const titleNumbers = scripts
        .filter(
          (script) =>
            getBaseScriptTitle(script.title).toLowerCase() === normalizedTitle &&
            script.clientName.trim().toLowerCase() === normalizedClient,
        )
        .map((script) => getScriptTitleNumber(script.title))
        .filter((number): number is number => number !== null);

      return titleNumbers.length > 0 ? Math.max(...titleNumbers) + 1 : 1;
    },
    [scripts],
  );

  const loadScriptAsContext = (script: ScriptItem) => {
    const thread = buildThreadFromScript(script);
    setMessages(thread);
    setForm((prev) => ({
      ...prev,
      title: getBaseScriptTitle(script.title),
      clientName: script.clientName,
      clientId: script.clientId || "",
      shootId: script.shootId || "",
      platform: (script.platform as ScriptGeneratorForm["platform"]) || prev.platform,
      tone: (script.tone as ScriptGeneratorForm["tone"]) || prev.tone,
      language: (script.language as ScriptGeneratorForm["language"]) || prev.language,
      durationSeconds: script.durationSec || prev.durationSeconds,
    }));
    if (script.clientId) {
      fetchShootsForClient(script.clientId);
    }
    setEnhancementInstruction("");
    setViewScript(null);
    toast.success("Script loaded as enhancement context");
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

    const userSummary = [
      `Generate script: ${form.title}`,
      `Client: ${form.clientName}`,
      `Platform: ${form.platform} - ${form.tone} - ${formatDuration(form.durationSeconds)} - ${form.language}`,
      `Objective: ${form.objective}`,
      `Audience: ${form.targetAudience}`,
      `CTA: ${form.callToAction}`,
      keyPoints.length ? `Key Points:\n${keyPoints.map((p) => `- ${p}`).join("\n")}` : "",
      form.additionalNotes ? `Notes: ${form.additionalNotes}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const userMessage: ChatMessage = {
      id: createMessageId("user"),
      role: "user",
      kind: "initial",
      content: userSummary,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);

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
          clientId: form.clientId || undefined,
          shootContext: selectedShoot
            ? {
                title: selectedShoot.title,
                date: formatShootSchedule(selectedShoot),
                status: selectedShoot.status,
                location: selectedShoot.location,
                shootType: selectedShoot.shootType,
                duration: selectedShoot.duration,
                timeSlot: selectedShoot.timeSlot,
              }
            : undefined,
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
      const voiceApplied = Boolean(result.data.voiceApplied);
      const savedTitle = getNumberedScriptTitle(
        form.title,
        getNextTitleNumber(form.title, form.clientName),
      );

      const assistantMessageId = createMessageId("assistant");
      let assistantMessage: Extract<ChatMessage, { role: "assistant" }> = {
        id: assistantMessageId,
        role: "assistant",
        scriptId: null,
        title: savedTitle,
        clientName: form.clientName,
        version: "v1.0",
        status: "Draft",
        content: scriptText,
        timestamp: scriptGeneratedAt,
      };
      setMessages((prev) => [...prev, assistantMessage]);

      // Save to DB
      try {
        const saveRes = await fetch("/api/scripts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: savedTitle,
            clientName: form.clientName,
            content: scriptText,
            status: "Draft",
            platform: form.platform,
            tone: form.tone,
            language: form.language,
            durationSec: form.durationSeconds,
            team: "AI Studio",
            version: "v1.0",
            clientId: form.clientId || undefined,
            shootId: form.shootId || undefined,
          }),
        });
        const saveData = await saveRes.json();
        const successMsg = voiceApplied
          ? `Script generated in ${form.clientName}'s voice`
          : "Script generated and saved";
        if (saveData.success) {
          setScripts((prev) => [saveData.data, ...prev]);
          assistantMessage = {
            ...assistantMessage,
            scriptId: saveData.data.id,
            title: saveData.data.title,
            version: saveData.data.version,
            status: saveData.data.status,
            timestamp: saveData.data.createdAt || assistantMessage.timestamp,
          };
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMessageId ? assistantMessage : m)),
          );
          toast.success(successMsg);
        } else {
          toast.success(successMsg);
        }
      } catch {
        toast.success(
          voiceApplied
            ? `Script generated in ${form.clientName}'s voice`
            : "Script generated",
        );
      }
    } catch {
      toast.error("Something went wrong while generating the script");
    } finally {
      setGenerating(false);
    }
  };

  const handleEnhanceScript = async () => {
    if (!latestAssistant || !latestAssistant.content.trim()) {
      toast.error("Select or generate a script before enhancing");
      return;
    }

    const title = latestAssistant.title || form.title;
    const clientName = latestAssistant.clientName || form.clientName;
    if (!title.trim() || !clientName.trim()) {
      toast.error("Script title and client are required for enhancements");
      return;
    }

    if (
      (enhancementKind === "custom" || enhancementKind === "tone") &&
      !enhancementInstruction.trim()
    ) {
      toast.error("Add the custom change you want before enhancing");
      return;
    }

    const keyPoints = form.keyPointsText
      .split("\n")
      .map((p) => p.trim())
      .filter(Boolean);

    const nextVersion = getNextVersion(title, clientName);
    const nextTitle = getNumberedScriptTitle(
      title,
      getNextTitleNumber(title, clientName),
    );
    const previousOutputs = getRelatedScriptContext(
      title,
      clientName,
      latestAssistant.content,
      latestAssistant.version,
    );

    const enhancementKindLabel =
      ENHANCEMENT_KIND_OPTIONS.find((option) => option.value === enhancementKind)?.label ||
      enhancementKind;

    const userMessageContent =
      enhancementInstruction.trim() ||
      `Apply: ${enhancementKindLabel}`;

    const userMessage: ChatMessage = {
      id: createMessageId("user"),
      role: "user",
      kind: "enhancement",
      enhancementKind,
      content: userMessageContent,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);

    setEnhancing(true);
    try {
      const response = await fetch("/api/scripts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: getBaseScriptTitle(title),
          clientName,
          platform: form.platform,
          objective:
            form.objective ||
            "Improve the existing saved script according to the enhancement request.",
          targetAudience:
            form.targetAudience ||
            "Use the same target audience from the previous script context.",
          tone: form.tone,
          durationSeconds: form.durationSeconds,
          keyPoints:
            keyPoints.length > 0
              ? keyPoints
              : ["Preserve important context and messaging from previous outputs."],
          callToAction:
            form.callToAction ||
            "Keep the same call to action from the previous script context.",
          language: form.language,
          additionalNotes: form.additionalNotes || undefined,
          shootContext: selectedShoot
            ? {
                title: selectedShoot.title,
                date: formatShootSchedule(selectedShoot),
                status: selectedShoot.status,
                location: selectedShoot.location,
                shootType: selectedShoot.shootType,
                duration: selectedShoot.duration,
                timeSlot: selectedShoot.timeSlot,
              }
            : undefined,
          enhancementKind,
          enhancementInstruction: enhancementInstruction || undefined,
          previousOutputs,
          clientId: form.clientId || undefined,
        }),
      });

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(result?.error || "Failed to enhance script");
        return;
      }

      const enhancedText = result?.data?.script;
      if (!enhancedText || typeof enhancedText !== "string") {
        toast.error("Received an invalid response from the server");
        return;
      }

      const scriptText = enhancedText.trim();
      const saveRes = await fetch("/api/scripts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: nextTitle,
          clientName,
          content: scriptText,
          status: enhancementKind === "shoot-ready" ? "Final Draft" : "Draft",
          platform: form.platform,
          tone: form.tone,
          language: form.language,
          durationSec: form.durationSeconds,
          team: "AI Studio",
          version: nextVersion,
          clientId: form.clientId || undefined,
          shootId: form.shootId || undefined,
        }),
      });

      const saveData = await saveRes.json().catch(() => null);
      if (!saveRes.ok || !saveData?.success) {
        toast.error(saveData?.error || "Enhanced script generated but not saved");
        const unsavedAssistant: ChatMessage = {
          id: createMessageId("assistant"),
          role: "assistant",
          scriptId: null,
          title: nextTitle,
          clientName,
          version: nextVersion,
          status: enhancementKind === "shoot-ready" ? "Final Draft" : "Draft",
          content: scriptText,
          timestamp: result.data.generatedAt || new Date().toISOString(),
        };
        setMessages((prev) => [...prev, unsavedAssistant]);
        setEnhancementInstruction("");
        return;
      }

      setScripts((prev) => [saveData.data, ...prev]);
      const savedAssistant: ChatMessage = {
        id: createMessageId("assistant"),
        role: "assistant",
        scriptId: saveData.data.id,
        title: saveData.data.title,
        clientName: saveData.data.clientName,
        version: saveData.data.version,
        status: saveData.data.status,
        content: scriptText,
        timestamp: saveData.data.createdAt || new Date().toISOString(),
      };
      setMessages((prev) => [...prev, savedAssistant]);
      setEnhancementInstruction("");
      toast.success(`Enhanced script saved as ${saveData.data.version}`);
    } catch {
      toast.error("Something went wrong while enhancing the script");
    } finally {
      setEnhancing(false);
    }
  };

  const handleFinalizeForShoot = async (script?: ScriptItem) => {
    const targetId = script?.id || latestAssistant?.scriptId || null;
    if (!targetId) {
      toast.error("Save or select a script before finalizing");
      return;
    }

    try {
      const res = await fetch(`/api/scripts/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Approved" }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Failed to finalize script");
        return;
      }

      setScripts((prev) =>
        prev.map((item) => (item.id === targetId ? data.data : item)),
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.role === "assistant" && m.scriptId === targetId
            ? { ...m, status: data.data.status, timestamp: data.data.updatedAt || m.timestamp }
            : m,
        ),
      );
      toast.success("Script finalized for shoot");
    } catch {
      toast.error("Failed to finalize script");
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

  async function handleShareScript(script: ScriptItem, share: boolean) {
    if (!share && !confirm(`Recall "${script.title}" from the client?`)) return;
    setSharingId(script.id);
    try {
      const res = await fetch(`/api/scripts/${script.id}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ share }),
      });
      const data = await res.json();
      if (!data.success) {
        toast.error(data.error || "Failed to update sharing");
        return;
      }
      setScripts((prev) =>
        prev.map((s) => (s.id === script.id ? { ...s, ...data.data } : s)),
      );
      toast.success(share ? "Script sent to client" : "Script recalled from client");
    } catch {
      toast.error("Failed to update sharing");
    } finally {
      setSharingId(null);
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
              <div className="space-y-4 rounded-md border p-4 bg-muted/20">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Client</Label>
                    <Select
                      value={form.clientId || "__manual__"}
                      onValueChange={handleClientSelect}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={clientsLoading ? "Loading clients..." : "Select client"} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__manual__">Manual client</SelectItem>
                        {clients.map((client) => (
                          <SelectItem key={client.id} value={client.id}>
                            {client.name}{client.company ? ` - ${client.company}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Booked Shoot</Label>
                    <Select
                      value={form.shootId || "__none__"}
                      onValueChange={handleShootSelect}
                      disabled={!form.clientId || shootsLoading}
                    >
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            shootsLoading
                              ? "Loading shoots..."
                              : form.clientId
                                ? "Select scheduled shoot"
                                : "Select client first"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No shoot selected</SelectItem>
                        {shoots.map((shoot) => (
                          <SelectItem key={shoot.id} value={shoot.id}>
                            {shoot.title} - {formatShootSchedule(shoot)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {selectedShoot && (
                  <div className="text-xs text-muted-foreground">
                    Script will be created for {form.clientName} and linked to booked shoot "{selectedShoot.title}" ({formatShootSchedule(selectedShoot)}).
                  </div>
                )}
              </div>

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
                    readOnly={!!form.clientId}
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
                          {l === "Tamil"
                            ? "Tamil (Tanglish)"
                            : l === "Hindi"
                              ? "Hindi (Hinglish)"
                              : l === "Telugu"
                                ? "Telugu (Teglish)"
                                : l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {form.language !== "English" && (
                    <p className="text-xs text-muted-foreground">
                      Output will use English letters for the selected language.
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
              </div>
            </CardContent>
          </Card>

          <Card className="xl:col-span-2 flex flex-col">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5" /> Script Conversation
              </CardTitle>
              <CardDescription>
                {messages.length === 0
                  ? "Generate a script to start the conversation."
                  : `${messages.filter((m) => m.role === "assistant").length} version(s) in this thread.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {messages.length === 0 && !generating ? (
                <div className="rounded-md border border-dashed p-6 text-center">
                  <Sparkles className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
                  <h3 className="text-sm font-medium">No conversation yet</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    Fill inputs on the left and click Generate Script to start the chat.
                  </p>
                </div>
              ) : (
                <div
                  ref={chatScrollRef}
                  className="space-y-4 rounded-md border p-4 bg-muted/10 max-h-[640px] overflow-y-auto"
                >
                  {messages.map((message) =>
                    message.role === "user" ? (
                      <div key={message.id} className="flex justify-end gap-2">
                        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-4 py-2.5 text-sm shadow-sm">
                          {message.kind === "enhancement" && message.enhancementKind && (
                            <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80 mb-1">
                              {ENHANCEMENT_KIND_OPTIONS.find(
                                (option) => option.value === message.enhancementKind,
                              )?.label || message.enhancementKind}
                            </p>
                          )}
                          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                            <BoldText text={message.content} />
                          </pre>
                          <p className="text-[10px] opacity-70 mt-1 text-right">
                            {new Date(message.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                          <UserRound className="h-4 w-4 text-primary" />
                        </div>
                      </div>
                    ) : (
                      <div key={message.id} className="flex justify-start gap-2">
                        <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center shrink-0">
                          <Bot className="h-4 w-4 text-foreground" />
                        </div>
                        <div className="max-w-[95%] flex-1 rounded-2xl rounded-bl-sm border bg-background p-3 space-y-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{message.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {message.clientName} - {message.version}
                                {message.status ? ` - ${message.status}` : ""}
                              </p>
                            </div>
                            {message.scriptId && message.status !== "Approved" && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  const target = scripts.find((s) => s.id === message.scriptId);
                                  if (target) handleFinalizeForShoot(target);
                                }}
                              >
                                <CheckCircle className="h-4 w-4 mr-1" /> Finalize
                              </Button>
                            )}
                          </div>
                          <div className="rounded-md border bg-muted/20 p-3 max-h-[360px] overflow-y-auto">
                            <pre className="whitespace-pre-wrap text-sm leading-6 font-sans">
                              <BoldText text={message.content} />
                            </pre>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">
                              {new Date(message.timestamp).toLocaleString()}
                            </span>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCopyScript(message.content)}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => downloadScript(message.content, message.title)}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ),
                  )}
                  {(generating || enhancing) && (
                    <div className="flex justify-start gap-2">
                      <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center shrink-0">
                        <Bot className="h-4 w-4 text-foreground" />
                      </div>
                      <div className="rounded-2xl rounded-bl-sm border bg-background px-4 py-3 text-sm text-muted-foreground inline-flex items-center gap-2 shadow-sm">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {generating ? "Generating script..." : "Crafting next version..."}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2 border rounded-md p-3 bg-background">
                <div className="flex flex-wrap items-center gap-2">
                  <Label className="text-xs text-muted-foreground">Change</Label>
                  <Select
                    value={enhancementKind}
                    onValueChange={(value) => setEnhancementKind(value as EnhancementKind)}
                  >
                    <SelectTrigger className="h-8 w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ENHANCEMENT_KIND_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-xs text-muted-foreground ml-auto truncate">
                    {latestAssistant
                      ? `Enhancing ${latestAssistant.version}`
                      : "Generate first to enable enhancements"}
                  </span>
                </div>
                <Textarea
                  id="enhancement-instruction"
                  rows={2}
                  placeholder={
                    latestAssistant
                      ? "Describe the change you want (Ctrl+Enter to send)..."
                      : "Generate the first script from the inputs to start the conversation."
                  }
                  value={enhancementInstruction}
                  onChange={(event) => setEnhancementInstruction(event.target.value)}
                  disabled={!latestAssistant || enhancing || generating}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      (event.ctrlKey || event.metaKey) &&
                      latestAssistant &&
                      !enhancing &&
                      !generating
                    ) {
                      event.preventDefault();
                      handleEnhanceScript();
                    }
                  }}
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleEnhanceScript}
                    disabled={enhancing || generating || !latestAssistant}
                  >
                    {enhancing ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Enhancing...</>
                    ) : (
                      <><Send className="h-4 w-4 mr-2" />Send</>
                    )}
                  </Button>
                </div>
              </div>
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
                      onClick={() => loadScriptAsContext(script)}
                    >
                      <Sparkles className="h-4 w-4" />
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
                  {script.status !== "Approved" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => handleFinalizeForShoot(script)}
                    >
                      <CheckCircle className="h-4 w-4 mr-1" /> Finalize for Shoot
                    </Button>
                  )}
                  {script.clientId && (
                    <div className="space-y-2">
                      {clientScriptBadge(script)}
                      {script.clientApprovalStatus === "changes_requested" &&
                        script.clientApprovalNote && (
                          <p className="text-xs text-amber-700 whitespace-pre-wrap">
                            {script.clientApprovalNote}
                          </p>
                        )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        disabled={sharingId === script.id}
                        onClick={() =>
                          handleShareScript(script, !script.sharedWithClientAt)
                        }
                      >
                        {sharingId === script.id ? (
                          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4 mr-1" />
                        )}
                        {script.sharedWithClientAt ? "Recall from client" : "Send to client"}
                      </Button>
                    </div>
                  )}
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
              <BoldText text={viewScript?.content} />
            </pre>
          </div>
          <DialogFooter className="flex gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => viewScript && loadScriptAsContext(viewScript)}
            >
              <Sparkles className="h-4 w-4 mr-1" /> Enhance
            </Button>
            {viewScript?.status !== "Approved" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => viewScript && handleFinalizeForShoot(viewScript)}
              >
                <CheckCircle className="h-4 w-4 mr-1" /> Finalize
              </Button>
            )}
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
