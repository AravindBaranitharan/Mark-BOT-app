"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Trash2, UserCheck } from "lucide-react";
import { logger } from "@/lib/logger";
import { fetchJson } from "@/lib/fetch-json";
import { LEAD_STAGES, LEAD_STAGE_LABELS } from "@/lib/leads/constants";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LeadFormDialog } from "@/components/leads/lead-form-dialog";
import { LeadStageBadge } from "@/components/leads/lead-stage-badge";
import { LeadCaseSheetCard } from "@/components/leads/lead-case-sheet-card";
import { ConvertLeadDialog } from "@/components/leads/convert-lead-dialog";

interface LeadDetail {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  stage: string;
  notes: string | null;
  lostReason: string | null;
  wonAt: string | null;
  owner: { id: string; name: string } | null;
  createdBy: { id: string; name: string } | null;
  convertedClientId: string | null;
  convertedClient: { id: string; name: string } | null;
  caseSheetAnswered: number;
  caseSheetTotal: number;
  createdAt: string;
}

interface WorkRolesMe {
  functions: string[];
  isManagement: boolean;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const router = useRouter();

  const [me, setMe] = useState<WorkRolesMe | null>(null);
  const [lead, setLead] = useState<LeadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingStage, setSavingStage] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [askLostReason, setAskLostReason] = useState(false);

  const isManagement = !!me?.isManagement;

  const load = useCallback(async () => {
    if (!id) return;
    const res = await fetchJson<{ success: boolean; data: LeadDetail; error?: string }>(
      `/api/leads/${id}`,
    );
    if (!res.ok || !res.data?.success) {
      setError(
        res.status === 404 || res.status === 403
          ? "This lead was not found, or you don't have access to it."
          : res.data?.error || "Failed to load the lead",
      );
      setLoading(false);
      return;
    }
    setError(null);
    setLead(res.data.data);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    (async () => {
      const res = await fetchJson<{ success: boolean; data: WorkRolesMe }>("/api/work-roles/me");
      if (res.ok && res.data?.success) setMe(res.data.data);
    })();
  }, []);

  const moveStage = async (stage: string, reason?: string) => {
    setSavingStage(true);
    try {
      const res = await fetchJson<{ success: boolean; error?: string }>(`/api/leads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(stage === "lost" ? { stage, lostReason: reason ?? "" } : { stage }),
      });
      if (!res.ok || !res.data?.success) {
        toast.error(res.data?.error || "Failed to move the lead");
        return;
      }
      toast.success(`Moved to ${LEAD_STAGE_LABELS[stage as keyof typeof LEAD_STAGE_LABELS] ?? stage}`);
      setAskLostReason(false);
      setLostReason("");
      await load();
    } catch (err) {
      logger.error("Failed to move lead:", err);
      toast.error("Failed to move the lead");
    } finally {
      setSavingStage(false);
    }
  };

  const handleDelete = async () => {
    const res = await fetchJson<{ success: boolean; error?: string }>(`/api/leads/${id}`, {
      method: "DELETE",
    });
    if (!res.ok || !res.data?.success) {
      toast.error(res.data?.error || "Failed to delete the lead");
      return;
    }
    toast.success("Lead deleted");
    router.push("/leads");
  };

  const converted = !!lead?.convertedClientId;

  return (
    <DashboardLayout loading={loading}>
      <Link
        href="/leads"
        className="mb-4 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="mr-1 h-4 w-4" />
        All leads
      </Link>

      {error || !lead ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {error ?? "Lead not found"}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white sm:text-3xl">
                  {lead.name}
                </h1>
                <LeadStageBadge stage={lead.stage} />
                {converted && <Badge variant="secondary">Client</Badge>}
              </div>
              {lead.stage === "lost" && lead.lostReason && (
                <p className="mt-1 text-sm text-muted-foreground">Lost: {lead.lostReason}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {!converted && (
                <Button onClick={() => setConverting(true)}>
                  <UserCheck className="mr-2 h-4 w-4" />
                  Convert to client
                </Button>
              )}
              {converted && isManagement && lead.convertedClient && (
                <Button asChild variant="outline">
                  <Link href={`/clients/${lead.convertedClient.id}`}>View client</Link>
                </Button>
              )}
              {isManagement && (
                <Button variant="outline" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </Button>
              )}
            </div>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle>Details</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit
                </Button>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
                  <Detail label="Contact person">{lead.contactName}</Detail>
                  <Detail label="Email">
                    {lead.email && (
                      <a href={`mailto:${lead.email}`} className="text-primary hover:underline">
                        {lead.email}
                      </a>
                    )}
                  </Detail>
                  <Detail label="Phone">{lead.phone}</Detail>
                  <Detail label="Source">{lead.source}</Detail>
                  <Detail label="Owner">{lead.owner?.name}</Detail>
                  <Detail label="Added by">{lead.createdBy?.name}</Detail>
                  <div className="md:col-span-2">
                    <dt className="text-xs text-muted-foreground">Notes</dt>
                    <dd className="whitespace-pre-wrap break-words text-sm">
                      {lead.notes || <span className="text-muted-foreground">—</span>}
                    </dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Stage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {converted ? (
                  <p className="text-sm text-muted-foreground">
                    This lead has been converted
                    {lead.convertedClient ? ` to ${lead.convertedClient.name}` : ""}, so its stage
                    is fixed.
                  </p>
                ) : (
                  <>
                    <Label htmlFor="lead-stage">Move to</Label>
                    <Select
                      value={lead.stage}
                      onValueChange={(next) => {
                        if (next === lead.stage) return;
                        if (next === "lost") setAskLostReason(true);
                        else moveStage(next);
                      }}
                      disabled={savingStage}
                    >
                      <SelectTrigger id="lead-stage" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {LEAD_STAGES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {LEAD_STAGE_LABELS[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {askLostReason && (
                      <div className="space-y-2">
                        <Label htmlFor="lead-lost-reason">Why was it lost? (optional)</Label>
                        <Input
                          id="lead-lost-reason"
                          value={lostReason}
                          maxLength={1000}
                          onChange={(e) => setLostReason(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => moveStage("lost", lostReason)}
                            disabled={savingStage}
                          >
                            Mark as lost
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setAskLostReason(false)}
                            disabled={savingStage}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                    {lead.stage === "won" && (
                      <p className="text-xs text-muted-foreground">
                        The Project Manager has been told. Convert the lead to start onboarding.
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <LeadCaseSheetCard leadId={lead.id} onSaved={load} />

          {editing && (
            <LeadFormDialog
              open={editing}
              onOpenChange={setEditing}
              lead={lead}
              onSaved={load}
            />
          )}

          {converting && (
            <ConvertLeadDialog
              leadId={lead.id}
              leadName={lead.name}
              defaultEmail={lead.email ?? ""}
              isManagement={isManagement}
              open={converting}
              onOpenChange={setConverting}
              onConverted={(clientId) => {
                load();
                if (isManagement) router.push(`/clients/${clientId}`);
              }}
            />
          )}

          <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this lead?</AlertDialogTitle>
                <AlertDialogDescription>
                  {lead.name} and its case sheet will be removed. A client created from it is not
                  affected.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </DashboardLayout>
  );
}
