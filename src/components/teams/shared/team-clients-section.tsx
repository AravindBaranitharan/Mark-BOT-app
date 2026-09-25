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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  const [selectedId, setSelectedId] = useState("");
  const [saving, setSaving] = useState(false);

  const available = allClients.filter(
    (c) => !clients.some((tc) => tc.id === c.id),
  );

  const loadClients = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      const result = await res.json();
      if (result.success) setAllClients(result.data);
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setSelectedId("");
      loadClients();
    }
  }, [open, loadClients]);

  const assign = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/clients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: selectedId }),
      });
      const result = await res.json();
      if (result.success) {
        toast.success("Client assigned to team");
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
            <DialogTitle>Assign Client to Team</DialogTitle>
            <DialogDescription>
              Select a client to assign to {teamName}
            </DialogDescription>
          </DialogHeader>
          <Select
            value={selectedId}
            onValueChange={setSelectedId}
            disabled={available.length === 0}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select a client" />
            </SelectTrigger>
            <SelectContent>
              {available.length === 0 ? (
                <SelectItem value="__no_clients" disabled>
                  No clients available
                </SelectItem>
              ) : (
                available.map((client) => (
                  <SelectItem key={client.id} value={client.id}>
                    {client.name}
                    {client.company ? ` — ${client.company}` : ""}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={assign} disabled={saving || !selectedId}>
              {saving ? "Assigning..." : "Assign Client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
