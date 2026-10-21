"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMonthKey, getTopicStatus } from "@/lib/client-topics/constants";
import { REEL_STAGE_LABELS } from "@/lib/tracker/progress";
import type { TrackerData } from "./types";

export function TopicTable({ clientId, data }: { clientId: string; data: TrackerData }) {
  const router = useRouter();
  const href = (topicId: string) => `/clients/${clientId}/topics/${topicId}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Topics</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Topic</TableHead>
              <TableHead>Script</TableHead>
              <TableHead className="w-[80px]">Reels</TableHead>
              <TableHead>Furthest stage</TableHead>
              <TableHead>Editor</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.topicRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No topics for {formatMonthKey(data.month)} yet.
                </TableCell>
              </TableRow>
            ) : (
              data.topicRows.map((row) => {
                const script = getTopicStatus(row.scriptStatus);
                return (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => router.push(href(row.id))}
                  >
                    <TableCell className="font-medium whitespace-normal">
                      <Link
                        href={href(row.id)}
                        className="hover:underline underline-offset-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={script.badge}>
                        {script.label}
                      </Badge>
                      {!row.hasScript && (
                        <span className="ml-2 text-xs text-muted-foreground">no script yet</span>
                      )}
                    </TableCell>
                    <TableCell>{row.reelCount}</TableCell>
                    <TableCell>
                      {row.furthestStage ? (
                        <Badge variant="outline">{REEL_STAGE_LABELS[row.furthestStage]}</Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{row.editorName || "—"}</TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
