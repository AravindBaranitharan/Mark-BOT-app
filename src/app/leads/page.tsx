"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Handshake, Plus, Search } from "lucide-react";
import { logger } from "@/lib/logger";
import { fetchJson } from "@/lib/fetch-json";
import { LEAD_STAGES, LEAD_STAGE_LABELS } from "@/lib/leads/constants";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LeadFormDialog } from "@/components/leads/lead-form-dialog";
import { LeadStageBadge } from "@/components/leads/lead-stage-badge";

interface LeadListItem {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  source: string | null;
  stage: string;
  owner: { id: string; name: string } | null;
  caseSheetAnswered: number;
  caseSheetTotal: number;
  updatedAt: string;
}

interface WorkRolesMe {
  functions: string[];
  isManagement: boolean;
}

const ALL = "all";

export default function LeadsPage() {
  const router = useRouter();
  const [me, setMe] = useState<WorkRolesMe | null>(null);
  const [meLoaded, setMeLoaded] = useState(false);
  const [leads, setLeads] = useState<LeadListItem[]>([]);
  const [stageCounts, setStageCounts] = useState<Record<string, number>>({});
  const [stage, setStage] = useState<string>(ALL);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const hasAccess = !!me && (me.isManagement || me.functions.includes("sales"));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetchJson<{ success: boolean; data: WorkRolesMe }>("/api/work-roles/me");
      if (cancelled) return;
      setMe(res.ok && res.data?.success ? res.data.data : null);
      setMeLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (stage !== ALL) params.set("stage", stage);
    if (search) params.set("search", search);
    const res = await fetchJson<{
      success: boolean;
      data: LeadListItem[];
      stageCounts: Record<string, number>;
      error?: string;
    }>(`/api/leads?${params.toString()}`);
    if (!res.ok || !res.data?.success) {
      logger.error("Failed to load leads:", res.error ?? res.data?.error);
      setError(res.data?.error || "Failed to load leads");
      setLoading(false);
      return;
    }
    setLeads(res.data.data);
    setStageCounts(res.data.stageCounts ?? {});
    setLoading(false);
  }, [stage, search]);

  useEffect(() => {
    if (!hasAccess) return;
    load();
  }, [hasAccess, load]);

  const totalCount = LEAD_STAGES.reduce((sum, s) => sum + (stageCounts[s] ?? 0), 0);

  return (
    <DashboardLayout loading={!meLoaded}>
      <div className="mb-6 sm:mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center space-x-2 text-2xl font-bold text-gray-900 dark:text-white sm:text-3xl lg:text-4xl">
            <Handshake className="h-6 w-6 sm:h-8 sm:w-8" />
            <span>Leads</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Prospects you are pitching. Won leads are handed to the Project Manager for onboarding.
          </p>
        </div>
        {hasAccess && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-2 h-4 w-4" />
            New lead
          </Button>
        )}
      </div>

      {meLoaded && !hasAccess ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-lg font-medium">You don&apos;t have access to leads</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Leads are handled by the Sales team and the Project Managers. Ask your Director if you
              should be added to Sales.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={stage === ALL ? "default" : "outline"}
                onClick={() => setStage(ALL)}
              >
                All ({totalCount})
              </Button>
              {LEAD_STAGES.map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={stage === s ? "default" : "outline"}
                  onClick={() => setStage(s)}
                >
                  {LEAD_STAGE_LABELS[s]} ({stageCounts[s] ?? 0})
                </Button>
              ))}
            </div>
            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search leads"
                className="pl-9"
                aria-label="Search leads"
              />
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="space-y-3 p-6" aria-busy="true">
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-5 w-3/4" />
                </div>
              ) : error ? (
                <div className="flex flex-col items-start gap-3 p-6">
                  <p className="text-sm text-destructive">{error}</p>
                  <Button variant="outline" size="sm" onClick={() => load()}>
                    Try again
                  </Button>
                </div>
              ) : leads.length === 0 ? (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  {search || stage !== ALL
                    ? "No leads match these filters."
                    : "No leads yet. Add the first one with New lead."}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lead</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead className="hidden md:table-cell">Owner</TableHead>
                      <TableHead className="hidden md:table-cell">Source</TableHead>
                      <TableHead className="hidden lg:table-cell">Case sheet</TableHead>
                      <TableHead className="hidden lg:table-cell">Updated</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leads.map((lead) => (
                      <TableRow
                        key={lead.id}
                        className="cursor-pointer"
                        onClick={() => router.push(`/leads/${lead.id}`)}
                      >
                        <TableCell>
                          <div className="font-medium">{lead.name}</div>
                          {(lead.contactName || lead.phone) && (
                            <div className="text-xs text-muted-foreground">
                              {[lead.contactName, lead.phone].filter(Boolean).join(" · ")}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <LeadStageBadge stage={lead.stage} />
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {lead.owner?.name ?? "—"}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">{lead.source ?? "—"}</TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {lead.caseSheetAnswered} of {lead.caseSheetTotal}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {new Date(lead.updatedAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                          })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {creating && (
        <LeadFormDialog open={creating} onOpenChange={setCreating} onSaved={() => load()} />
      )}
    </DashboardLayout>
  );
}
