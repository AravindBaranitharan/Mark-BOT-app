"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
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
    designerId: string;
    designerName: string;
    assignedAt: string;
  };
}

interface ManageDesignerClientsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  designerId: string;
  designerName: string;
  teamId: string; // Team ID for the designing team
  onClientAssigned?: () => void; // Callback when a client is successfully assigned
}

export function ManageDesignerClientsDialog({
  open,
  onOpenChange,
  designerId,
  designerName,
  teamId,
  onClientAssigned,
}: ManageDesignerClientsDialogProps) {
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
  const [existingDesigner, setExistingDesigner] = useState<{
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      // Fetch clients first, then fetch assignments after clients are loaded
      fetchClients().then(() => {
        fetchDesignerAssignments();
      });
    } else {
      setSearchTerm("");
      setClientToAssign(null);
      setShowConfirmation(false);
      setExistingDesigner(null);
    }
    // fetchDesignerAssignments/fetchClients omitted to avoid re-run on every callback identity change
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            client.company?.toLowerCase().includes(term),
        ),
      );
    }
  }, [searchTerm, clients]);

  const fetchClients = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/clients");

      if (!response.ok) {
        // Handle non-OK responses (401, 403, 500, etc.)
        let errorResult;
        try {
          errorResult = await response.json();
        } catch {
          errorResult = {
            error: `HTTP ${response.status}: ${response.statusText}`,
          };
        }
        logger.error(
          "Failed to fetch clients - HTTP error:",
          response.status,
          errorResult,
        );
        toast.error(
          errorResult.error || `Failed to load clients (${response.status})`,
        );
        setClients([]);
        return;
      }

      const result = await response.json();

      if (result.success) {
        const clientsData = result.data || [];
        console.log("Fetched clients:", clientsData.length);
        setClients(clientsData);
      } else {
        logger.error(
          "Failed to fetch clients - API error:",
          result.error || "Unknown error",
        );
        toast.error(result.error || "Failed to load clients");
        setClients([]);
      }
    } catch (error) {
      logger.error("Failed to fetch clients - Network error:", error);
      toast.error("Failed to load clients. Please check your connection.");
      setClients([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchDesignerAssignments = async () => {
    try {
      // Fetch assignments for all designers to show badges
      const assignmentsMap = new Map<
        string,
        {
          id: string;
          designerId: string;
          designerName: string;
          assignedAt: string;
        }
      >();

      // Get all designers from the designing team
      const designersResponse = await fetch(`/api/teams/${teamId}/members`);
      if (designersResponse.ok) {
        const designersResult = await designersResponse.json();
        if (designersResult.success) {
          const designers = designersResult.data || [];

          // For each designer, get their assigned clients
          for (const designer of designers) {
            try {
              const response = await fetch(
                `/api/designers/${designer.id}/clients`,
              );
              if (response.ok) {
                const result = await response.json();
                if (result.success) {
                  const assignedClients = result.data || [];
                  assignedClients.forEach((item: any) => {
                    if (item.assignment) {
                      assignmentsMap.set(item.id, {
                        id: item.assignment.id,
                        designerId: designer.id,
                        designerName:
                          item.assignment.designer?.name ||
                          item.assignment.designer?.email ||
                          designer.name ||
                          designer.email,
                        assignedAt: item.assignment.assignedAt,
                      });
                    }
                  });
                }
              }
            } catch (error) {
              logger.error(
                `Failed to fetch clients for designer ${designer.id}:`,
                error,
              );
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
        }),
      );
    } catch (error) {
      logger.error("Failed to fetch designer assignments:", error);
    }
  };

  const handleAssignClient = (client: ClientWithAssignment) => {
    // Check if client is already assigned to another designer
    if (client.assignment && client.assignment.designerId !== designerId) {
      setClientToAssign(client);
      // Use the designerName from assignment, or fallback to a default
      const designerName = client.assignment.designerName || "another designer";
      setExistingDesigner({
        id: client.assignment.designerId,
        name: designerName,
      });
      setShowConfirmation(true);
    } else if (
      client.assignment &&
      client.assignment.designerId === designerId
    ) {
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
                designerId: designerId,
                designerName: designerName,
                assignedAt: new Date().toISOString(),
              },
            }
          : client,
      ),
    );

    // Close confirmation dialog optimistically
    setShowConfirmation(false);
    setClientToAssign(null);
    setExistingDesigner(null);

    setAssigning(true);

    try {
      const response = await fetch(`/api/designers/${designerId}/clients`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ clientId }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success(
          `Client "${clientName}" has been assigned to ${designerName}`,
        );

        // Update with actual server data (includes computed fields)
        setClients((prevClients) =>
          prevClients.map((client) =>
            client.id === clientId
              ? {
                  ...client,
                  assignment: {
                    id: result.data?.id || "",
                    designerId: designerId,
                    designerName: designerName,
                    assignedAt:
                      result.data?.assignedAt || new Date().toISOString(),
                  },
                }
              : client,
          ),
        );

        // Refresh assignment mappings to ensure badges are updated for other designers
        await fetchDesignerAssignments();

        // Notify parent that a client was assigned (triggers inventory refresh)
        onClientAssigned?.();
      } else {
        // Rollback on error
        setClients(previousClients);
        setShowConfirmation(true);
        setClientToAssign(assignedClient);
        setExistingDesigner(
          previousAssignment
            ? {
                id: previousAssignment.designerId,
                name: previousAssignment.designerName,
              }
            : null,
        );
        toast.error(result.error || "Failed to assign client");
      }
    } catch (error) {
      // Rollback on network error
      setClients(previousClients);
      setShowConfirmation(true);
      setClientToAssign(assignedClient);
      setExistingDesigner(
        previousAssignment
          ? {
              id: previousAssignment.designerId,
              name: previousAssignment.designerName,
            }
          : null,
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
              Manage Clients - {designerName}
            </DialogTitle>
            <DialogDescription>
              Assign clients to this designer. Click on a client to assign them.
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
                      client.assignment?.designerId === designerId;
                    const isAssignedToOther =
                      client.assignment &&
                      client.assignment.designerId !== designerId;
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
                                  {client.assignment?.designerName ||
                                    designerName ||
                                    "Assigned"}
                                </Badge>
                              )}
                              {isAssignedToOther && (
                                <Badge variant="secondary" className="text-xs">
                                  {client.assignment?.designerName ||
                                    "Other Designer"}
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
              assigned to <strong>{existingDesigner?.name}</strong>. Do you want
              to reassign this client to you?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setShowConfirmation(false);
                setClientToAssign(null);
                setExistingDesigner(null);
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
