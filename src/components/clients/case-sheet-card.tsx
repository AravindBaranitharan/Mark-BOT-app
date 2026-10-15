"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { ClipboardList, Pencil } from "lucide-react";
import { logger } from "@/lib/logger";
import { canPerformAction } from "@/lib/rbac/config";
import {
  CASE_SHEET_SECTIONS,
  countAnswered,
  countVisibleFields,
  isEmptyValue,
  isFieldVisible,
  isHttpUrl,
  type CaseSheetData,
  type CaseSheetField,
} from "@/lib/case-sheet/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CaseSheetFormDialog } from "@/components/clients/case-sheet-form-dialog";

interface CaseSheetResponse {
  data: CaseSheetData;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
}

interface CaseSheetCardProps {
  clientId: string;
  /** Extra gate from the page; the role check below always applies too. */
  canEdit?: boolean;
}

function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Turn "instagram.com/x" into a clickable https link; leave other text alone. */
function toHref(line: string): string | null {
  if (isHttpUrl(line)) return line;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(line)) return `https://${line}`;
  return null;
}

function AnswerValue({
  field,
  value,
}: {
  field: CaseSheetField;
  value: string | number | undefined;
}) {
  if (isEmptyValue(value)) {
    return <span className="text-muted-foreground">{"—"}</span>;
  }
  const text = String(value);

  if (field.type === "date") return <>{formatDate(text)}</>;
  if (field.type === "number") {
    return (
      <>
        {field.prefix ? `${field.prefix} ` : ""}
        {Number(value).toLocaleString("en-IN")}
      </>
    );
  }
  if (field.type === "email") {
    return (
      <a
        href={`mailto:${text}`}
        className="text-primary underline-offset-2 hover:underline break-all"
      >
        {text}
      </a>
    );
  }
  if (field.type === "phone") {
    return (
      <a
        href={`tel:${text.replace(/[^\d+]/g, "")}`}
        className="text-primary underline-offset-2 hover:underline"
      >
        {text}
      </a>
    );
  }
  if (field.type === "url" || field.linkify) {
    return (
      <span className="flex flex-col gap-0.5">
        {text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((line, i) => {
            const href = toHref(line);
            return href ? (
              <a
                key={i}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline-offset-2 hover:underline break-all"
              >
                {line}
              </a>
            ) : (
              <span key={i} className="break-words">
                {line}
              </span>
            );
          })}
      </span>
    );
  }
  return <span className="whitespace-pre-wrap break-words">{text}</span>;
}

export function CaseSheetCard({ clientId, canEdit }: CaseSheetCardProps) {
  const { data: session } = useSession();
  const role = session?.user?.role;
  const allowedToEdit =
    !!role && canPerformAction(role, "UPDATE_CLIENT") && canEdit !== false;

  const [sheet, setSheet] = useState<CaseSheetResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/clients/${clientId}/case-sheet`, {
          signal,
        });
        const json = await res.json().catch(() => null);
        if (signal?.aborted) return;
        if (!res.ok || !json?.success) {
          setError(json?.error || "Failed to load the case sheet");
          return;
        }
        setSheet(json.data ?? null);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        logger.error("Failed to load case sheet:", err);
        setError("Failed to load the case sheet");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [clientId],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const data = useMemo<CaseSheetData>(() => sheet?.data ?? {}, [sheet]);
  const answered = useMemo(() => countAnswered(data), [data]);
  const total = useMemo(() => countVisibleFields(data), [data]);

  return (
    <Card className="mb-8">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            <span>Sales Case Sheet</span>
          </CardTitle>
          {sheet && !loading && (
            <Badge variant="secondary">
              {answered} of {total} answered
            </Badge>
          )}
        </div>
        {allowedToEdit && sheet && !loading && (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="mr-2 h-4 w-4" />
            Edit
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => load()}>
              Try again
            </Button>
          </div>
        ) : !sheet ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              No case sheet has been filled in for this client yet.
            </p>
            {allowedToEdit && (
              <Button size="sm" onClick={() => setEditing(true)}>
                Fill in case sheet
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {CASE_SHEET_SECTIONS.map((section) => (
              <section key={section.id}>
                <h3 className="mb-3 text-sm font-semibold">{section.title}</h3>
                <dl className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
                  {section.fields
                    .filter((f) => isFieldVisible(f, data))
                    .map((field) => (
                      <div
                        key={field.key}
                        className={
                          field.type === "textarea" ? "md:col-span-2" : ""
                        }
                      >
                        <dt className="text-xs text-muted-foreground">
                          {field.label}
                        </dt>
                        <dd className="text-sm">
                          <AnswerValue field={field} value={data[field.key]} />
                        </dd>
                      </div>
                    ))}
                </dl>
              </section>
            ))}
            <p className="text-xs text-muted-foreground">
              Last updated {new Date(sheet.updatedAt).toLocaleString()}
              {sheet.updatedBy ? ` by ${sheet.updatedBy.name}` : ""}
            </p>
          </div>
        )}
      </CardContent>

      {allowedToEdit && editing && (
        <CaseSheetFormDialog
          clientId={clientId}
          initialData={data}
          open={editing}
          onOpenChange={setEditing}
          onSaved={(saved) => setSheet(saved)}
        />
      )}
    </Card>
  );
}
