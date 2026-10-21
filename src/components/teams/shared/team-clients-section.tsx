"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { logger } from "@/lib/logger";
import { canPerformAction } from "@/lib/rbac/config";
import type { UserRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface TeamClient {
  id: string;
  name: string;
  email: string;
  company?: string;
}

interface TeamClientsSectionProps {
  teamId: string;
  teamName: string;
  clients: TeamClient[];
  onChanged?: () => void;
}

export function TeamClientsSection({
  teamId,
  teamName,
  clients,
  onChanged,
}: TeamClientsSectionProps) {
  const { data: session } = useSession();
  const canManage = session?.user?.role
    ? canPerformAction(session.user.role as UserRole, "ASSIGN_CLIENT_TO_TEAM")
    : false;

  const [open, setOpen] = useState(false);
  const [allClients, setAllClients] = useState<TeamClient[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);

  const available = allClients.filter(
    (c) => !clients.some((tc) => tc.id === c.id),
  );
  const query = search.trim().toLowerCase();
  const visible = query
    ? available.filter((c) =>
        `${c.name} ${c.company ?? ""} ${c.email ?? ""}`.toLowerCase().includes(query),
      )
    : available;
  const allVisibleSelected =
    visible.length > 0 && visible.every((c) => selectedIds.includes(c.id));

  const toggle = (id: string) =>
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  const toggleAllVisible = () =>
    setSelectedIds((prev) =>
      allVisibleSelected
        ? prev.filter((id) => !visible.some((c) => c.id === id))
        : Array.from(new Set([...prev, ...visible.map((c) => c.id)])),
    );

  const loadClients = useCallback(async (term: string) => {
    try {
      // The server searches, so clients past the first 200 can still be found
      const qs = term ? `&search=${encodeURIComponent(term)}` : "";
      const res = await fetch(`/api/clients?limit=200${qs}`);
      const result = await res.json();
      if (result.success) setAllClients(result.data);
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setSelectedIds([]);
      setSearch("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => loadClients(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [open, search, loadClients]);

  const assign = async () => {
    if (selectedIds.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/clients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds: selectedIds }),
      });
      const result = await res.json();
      if (result.success) {
        toast.success(
          selectedIds.length === 1
            ? "Client assigned to team"
            : `${selectedIds.length} clients assigned to team`,
        );
        setOpen(false);
        onChanged?.();
      } else {
        toast.error(result.error || "Failed to assign client");
      }
    } catch (error) {
      logger.error("Assign client error:", error);
      toast.error("Failed to assign client");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (clientId: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/clients/${clientId}`, {
        method: "DELETE",
      });
      const result = await res.json();
      if (result.success) {
        toast.success("Client removed from team");
        onChanged?.();
      } else {
        toast.error(result.error || "Failed to remove client");
      }
    } catch (error) {
      logger.error("Remove client error:", error);
      toast.error("Failed to remove client");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
          Clients ({clients.length})
        </h2>
        {canManage && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <UserPlus className="h-4 w-4 mr-2" />
            Add Client
          </Button>
        )}
      </div>

      <div className="border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="font-semibold">Client</TableHead>
              <TableHead className="font-semibold">Company / Email</TableHead>
              {canManage && (
                <TableHead className="font-semibold text-right">
                  Actions
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {clients.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={canManage ? 3 : 2}
                  className="text-center text-muted-foreground py-6"
                >
                  No clients assigned to this team yet
                </TableCell>
              </TableRow>
            ) : (
              clients.map((client) => (
                <TableRow key={client.id}>
                  <TableCell className="font-medium">{client.name}</TableCell>
                  <TableCell>{client.company || client.email}</TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={saving}
                        onClick={() => remove(client.id)}
                      >
                        Remove
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Assign Clients to Team</DialogTitle>
            <DialogDescription>
              Select one or more clients to assign to {teamName}
            </DialogDescription>
          </DialogHeader>
          {available.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No clients available
            </p>
          ) : (
            <div className="space-y-2">
              <Input
                placeholder="Search clients"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <label className="flex items-center gap-2 px-1 text-sm font-medium">
                <Checkbox
                  checked={allVisibleSelected}
                  onCheckedChange={toggleAllVisible}
                  disabled={visible.length === 0}
                />
                Select all{query ? " shown" : ""} ({visible.length})
              </label>
              <div className="max-h-64 overflow-y-auto rounded-md border divide-y">
                {visible.length === 0 ? (
                  <p className="text-sm text-muted-foreground p-3 text-center">
                    No clients match
                  </p>
                ) : (
                  visible.map((client) => (
                    <label
                      key={client.id}
                      className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={selectedIds.includes(client.id)}
                        onCheckedChange={() => toggle(client.id)}
                      />
                      <span>
                        {client.name}
                        {client.company ? ` — ${client.company}` : ""}
                      </span>
                    </label>
                  ))
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {selectedIds.length} selected
              </p>
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={assign} disabled={saving || selectedIds.length === 0}>
              {saving
                ? "Assigning..."
                : selectedIds.length > 1
                  ? `Assign ${selectedIds.length} Clients`
                  : "Assign Client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
