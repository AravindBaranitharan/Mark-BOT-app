"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { User, Search, Users, X } from "lucide-react";
import { toast } from "sonner";

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  isClosed?: boolean;
}

interface ClientWithAssignment extends Client {
  assignment?: {
    id: string;
    managerId: string;
    managerName: string;
    assignedAt: string;
  };
}

interface ManageClientsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  managerId: string;
  managerName: string;
  onClientAssigned?: () => void; // Callback when a client is successfully assigned
}

export function ManageClientsDialog({
  open,
  onOpenChange,
  managerId,
  managerName,
  onClientAssigned,
}: ManageClientsDialogProps) {
  const { data: session } = useSession();
  const [clients, setClients] = useState<ClientWithAssignment[]>([]);
  const [filteredClients, setFilteredClients] = useState<
    ClientWithAssignment[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [clientToAssign, setClientToAssign] =
    useState<ClientWithAssignment | null>(null);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [existingManager, setExistingManager] = useState<{
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      fetchClients();
      fetchManagerAssignments();
    } else {
      setSearchTerm("");
      setClientToAssign(null);
      setShowConfirmation(false);
      setExistingManager(null);
    }
  }, [open]);

  useEffect(() => {
    const base = clients.filter((client) => !client.isClosed);

    if (searchTerm.trim() === "") {
      setFilteredClients(base);
    } else {
      const term = searchTerm.toLowerCase();
      setFilteredClients(
        base.filter(
          (client) =>
            client.name.toLowerCase().includes(term) ||
            client.email.toLowerCase().includes(term) ||
            client.company?.toLowerCase().includes(term)
        )
      );
    }
  }, [searchTerm, clients]);

  const fetchClients = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/clients");
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          setClients(result.data || []);
        }
      }
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
      toast.error("Failed to load clients");
    } finally {
      setLoading(false);
    }
  };

  const fetchManagerAssignments = async () => {
    try {
      // Fetch assignments for all managers to show badges
      const assignmentsMap = new Map<
        string,
        {
          id: string;
          managerId: string;
          managerName: string;
          assignedAt: string;
        }
      >();

      // Get all social media managers
      const managersResponse = await fetch(
        `/api/teams/${SOCIAL_MEDIA_TEAM_ID}/members`
      );
      if (managersResponse.ok) {
        const managersResult = await managersResponse.json();
        if (managersResult.success) {
          const managers = managersResult.data || [];

          // For each manager, get their assigned clients
          for (const manager of managers) {
            const response = await fetch(
              `/api/social-media/managers/${manager.id}/clients`
            );
            if (response.ok) {
              const result = await response.json();
              if (result.success) {
                const assignedClients = result.data || [];
                assignedClients.forEach((item: any) => {
                  if (item.assignment) {
                    assignmentsMap.set(item.id, {
                      id: item.assignment.id,
                      managerId: manager.id,
                      managerName: manager.name || manager.email,
                      assignedAt: item.assignment.assignedAt,
                    });
                  }
                });
              }
            }
          }
        }
      }

      // Update clients with assignment info
      setClients((prev) =>
        prev.map((client) => {
          const assignment = assignmentsMap.get(client.id);
          return {
            ...client,
            assignment: assignment || undefined,
          };
        })
      );
    } catch (error) {
      logger.error("Failed to fetch manager assignments:", error);
    }
  };

  const handleAssignClient = (client: ClientWithAssignment) => {
    // Check if client is already assigned to another manager
    if (client.assignment && client.assignment.managerId !== managerId) {
      setClientToAssign(client);
      setExistingManager({
        id: client.assignment.managerId,
        name: client.assignment.managerName,
      });
      setShowConfirmation(true);
    } else if (client.assignment && client.assignment.managerId === managerId) {
      toast.info(`Client "${client.name}" is already assigned to you`);
    } else {
      // Direct assignment - set clientToAssign so we have the name for toast
      setClientToAssign(client);
      performAssignment(client.id);
    }
  };

  const performAssignment = async (clientId: string) => {
    // Store previous state for rollback
    const previousClients = [...clients];
    const assignedClient =
      clientToAssign || clients.find((c) => c.id === clientId);
    const clientName = assignedClient?.name || "Client";
    const previousAssignment = assignedClient?.assignment;

    // Optimistic update - update UI immediately
    setClients((prevClients) =>
      prevClients.map((client) =>
        client.id === clientId
          ? {
              ...client,
              assignment: {
                id: `temp-${Date.now()}`,
                managerId: managerId,
                managerName: managerName,
                assignedAt: new Date().toISOString(),
              },
            }
          : client
      )
    );

    // Close confirmation dialog optimistically
    setShowConfirmation(false);
    setClientToAssign(null);
    setExistingManager(null);

    setAssigning(true);

    try {
      const response = await fetch(
        `/api/social-media/managers/${managerId}/clients`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ clientId }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success(
          `Client "${clientName}" has been assigned to ${managerName}`
        );

        // Update with actual server data (includes computed fields)
        setClients((prevClients) =>
          prevClients.map((client) =>
            client.id === clientId
              ? {
                  ...client,
                  assignment: {
                    id: result.data?.id || "",
                    managerId: managerId,
                    managerName: managerName,
                    assignedAt:
                      result.data?.assignedAt || new Date().toISOString(),
                  },
                }
              : client
          )
        );

        // Refresh assignment mappings to ensure badges are updated for other managers
        await fetchManagerAssignments();

        // Notify parent that a client was assigned (triggers inventory refresh)
        onClientAssigned?.();
      } else {
        // Rollback on error
        setClients(previousClients);
        setShowConfirmation(true);
        setClientToAssign(assignedClient);
        setExistingManager(
          previousAssignment
            ? {
                id: previousAssignment.managerId,
                name: previousAssignment.managerName,
              }
            : null
        );
        toast.error(result.error || "Failed to assign client");
      }
    } catch (error) {
      // Rollback on network error
      setClients(previousClients);
      setShowConfirmation(true);
      setClientToAssign(assignedClient);
      setExistingManager(
        previousAssignment
          ? {
              id: previousAssignment.managerId,
              name: previousAssignment.managerName,
            }
          : null
      );
      logger.error("Failed to assign client:", error);
      toast.error("Failed to assign client");
    } finally {
      setAssigning(false);
    }
  };

  const handleConfirmAssignment = () => {
    if (clientToAssign) {
      performAssignment(clientToAssign.id);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-xl sm:text-2xl">
              Manage Clients - {managerName}
            </DialogTitle>
            <DialogDescription>
              Assign clients to this social media manager. Click on a client to
              assign them.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-hidden flex flex-col gap-4">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
              <Input
                placeholder="Search clients by name, email, or company..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-gray-300 dark:focus-visible:border-gray-700 shadow-sm"
              />
            </div>

            {/* Clients List */}
            <div className="flex-1 overflow-y-auto overflow-x-visible">
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <Card key={i}>
                      <CardContent className="px-3 py-0 flex flex-col items-center text-center space-y-2">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="w-full space-y-2">
                          <Skeleton className="h-4 w-24 mx-auto" />
                          <Skeleton className="h-3 w-32 mx-auto" />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : filteredClients.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="h-12 w-12 mx-auto text-muted-foreground opacity-50 mb-4" />
                  <p className="text-sm text-muted-foreground">
                    {searchTerm
                      ? "No clients found matching your search."
                      : "No clients available."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {filteredClients.map((client) => {
                    const isAssignedToCurrent =
                      client.assignment?.managerId === managerId;
                    const isAssignedToOther =
                      client.assignment &&
                      client.assignment.managerId !== managerId;
                    const isAssigned = !!client.assignment;

                    return (
                      <Card
                        key={client.id}
                        className={`cursor-pointer hover:shadow-lg transition-all ${
                          isAssigned ? "border-2 border-primary" : ""
                        }`}
                        onClick={() =>
                          !isAssignedToCurrent && handleAssignClient(client)
                        }
                      >
                        <CardContent className="px-3 py-0 flex flex-col items-center text-center space-y-2">
                          <Avatar className="h-10 w-10 flex-shrink-0">
                            <AvatarFallback>
                              {client.name
                                .split(" ")
                                .map((n) => n[0])
                                .join("")
                                .toUpperCase()
                                .slice(0, 2)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="w-full space-y-1">
                            <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white truncate">
                              {client.name}
                            </h3>
                            {client.company && (
                              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                                {client.company}
                              </p>
                            )}
                            <div className="flex justify-center gap-1 pt-1">
                              {isAssignedToCurrent && (
                                <Badge variant="default" className="text-xs">
                                  {client.assignment?.managerName ||
                                    managerName ||
                                    "Assigned"}
                                </Badge>
                              )}
                              {isAssignedToOther && (
                                <Badge variant="secondary" className="text-xs">
                                  {client.assignment?.managerName ||
                                    "Other Manager"}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <AlertDialog open={showConfirmation} onOpenChange={setShowConfirmation}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reassign Client</AlertDialogTitle>
            <AlertDialogDescription>
              The client <strong>{clientToAssign?.name}</strong> is already
              assigned to <strong>{existingManager?.name}</strong>. Do you want
              to reassign this client to you?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setShowConfirmation(false);
                setClientToAssign(null);
                setExistingManager(null);
              }}
              disabled={assigning}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAssignment}
              disabled={assigning}
            >
              {assigning ? "Assigning..." : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
