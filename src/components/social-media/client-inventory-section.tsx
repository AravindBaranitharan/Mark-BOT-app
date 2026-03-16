"use client";

import { useEffect, useState, useRef } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, ArrowLeft, MoreVertical, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { toast } from "sonner";
import { scrollElementToTopOfScrollParent } from "@/lib/utils";
import { SocialMediaClientInlinePanel } from "./social-media-client-inline-panel";

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  team?: {
    id: string;
    name: string;
  };
  isClosed?: boolean;
  postingSchedule?: {
    id: string;
    initialPostingDate: string;
    frequency: string;
    postingTime: string;
    billingDate?: number;
  };
  assignment?: {
    id: string;
    assignedAt: string;
    assignedBy: string;
    manager?: {
      id: string;
      name: string;
      email: string;
    };
  };
}

interface ClientInventorySectionProps {
  managerId: string;
  showAllClients?: boolean; // If true, show all actively managed clients (for Directors/PMs)
  refreshTrigger?: number; // External trigger to refresh the client list
}

export function ClientInventorySection({
  managerId,
  showAllClients = false,
  refreshTrigger,
}: ClientInventorySectionProps) {
  const { data: session } = useSession();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [removeClientId, setRemoveClientId] = useState<string | null>(null);
  const [removeManagerId, setRemoveManagerId] = useState<string | null>(null); // When showAllClients, use assignment's manager for DELETE
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchClients = async () => {
      try {
        setLoading(true);
        // When showAllClients is true (for Directors/PMs), pass ?all=true to get all clients
        // Otherwise, filter by the specific managerId
        const url = showAllClients
          ? `/api/social-media/managers/${managerId}/clients?all=true`
          : `/api/social-media/managers/${managerId}/clients`;
        const response = await fetch(url);
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            setClients(result.data || []);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch clients:", error);
      } finally {
        setLoading(false);
      }
    };

    if (managerId) {
      fetchClients();
    }
  }, [managerId, refreshKey, showAllClients, refreshTrigger]);

  const handleClientCardClick = (clientId: string) => {
    setSelectedClientId(clientId);
  };

  // Scroll to top of inline client section when a client is selected
  useEffect(() => {
    if (selectedClientId && panelRef.current) {
      const el = panelRef.current;
      setTimeout(() => {
        scrollElementToTopOfScrollParent(el, { behavior: "smooth" });
      }, 100);
    }
  }, [selectedClientId]);

  const handleClientPanelClose = () => {
    setSelectedClientId(null);
  };

  const handleRemoveClient = (
    e: React.MouseEvent,
    clientId: string,
    assignmentManagerId?: string,
  ) => {
    e.stopPropagation();
    setRemoveClientId(clientId);
    setRemoveManagerId(
      showAllClients && assignmentManagerId ? assignmentManagerId : null,
    );
  };

  const confirmRemoveClient = () => {
    const effectiveManagerId = removeManagerId ?? managerId;
    if (!removeClientId || !effectiveManagerId) return;
    const clientToRemove = clients.find((c) => c.id === removeClientId);
    if (!clientToRemove) return;

    const idToRemove = removeClientId;
    const managerIdForDelete = effectiveManagerId;

    // Close dialog and remove only this client from UI (optimistic update; no refetch)
    setRemoveClientId(null);
    setRemoveManagerId(null);
    setClients((prev) => prev.filter((c) => c.id !== idToRemove));
    if (selectedClientId === idToRemove) setSelectedClientId(null);

    // Run DELETE in background; toast when done; rollback only on failure
    fetch(
      `/api/social-media/managers/${managerIdForDelete}/clients/${idToRemove}`,
      { method: "DELETE", credentials: "include" },
    )
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          toast.success("Client removed from your inventory");
        } else {
          setClients((prev) =>
            [...prev, clientToRemove].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
          toast.error(data.error || "Failed to remove client");
        }
      })
      .catch((err) => {
        logger.error("Remove client error:", err);
        setClients((prev) =>
          [...prev, clientToRemove].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
        toast.error("Failed to remove client");
      });
  };

  if (loading) {
    return (
      <div className="space-y-4 sm:space-y-6">
        <Skeleton className="h-8 sm:h-9 lg:h-10 w-48 sm:w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardContent className="px-4 py-0">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const showClientDetailView = Boolean(selectedClientId);

  return (
    <>
      {showClientDetailView ? (
        <section ref={panelRef} className="space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
            <Button
              variant="outline"
              onClick={handleClientPanelClose}
              className="flex items-center gap-2 text-xs sm:text-sm"
              size="sm"
            >
              <ArrowLeft className="h-3 w-3 sm:h-4 sm:w-4" />
              Back to client inventory
            </Button>
            {selectedClientId && (
              <Badge variant="secondary" className="text-xs sm:text-sm">
                {clients.find((client) => client.id === selectedClientId)
                  ?.name ?? "Client Details"}
              </Badge>
            )}
          </div>

          <SocialMediaClientInlinePanel
            clientId={selectedClientId as string}
            onClose={handleClientPanelClose}
            refreshKey={refreshKey}
            inline={true}
          />
        </section>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white px-1">
              Client Inventory
            </h2>
          </div>

          {clients.length === 0 ? (
            <Card>
              <CardContent className="p-6 sm:p-8 lg:p-12 text-center">
                <Users className="h-8 w-8 sm:h-10 sm:w-10 lg:h-12 lg:w-12 mx-auto text-muted-foreground opacity-50 mb-3 sm:mb-4" />
                <h3 className="text-sm sm:text-base lg:text-lg font-semibold mb-2">
                  {showAllClients
                    ? "No clients actively managed"
                    : "No clients assigned"}
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {showAllClients
                    ? "There are no clients currently assigned to social media managers."
                    : 'Assign clients to yourself using the "Manage Clients" button in the manager card above.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
              {clients.map((client) => {
                const hasSchedule = !!client.postingSchedule;
                const isSelected = selectedClientId === client.id;

                const isAssignedToMe =
                  showAllClients ||
                  client.assignment?.manager?.id === managerId;

                return (
                  <Card
                    key={client.id}
                    className={`cursor-pointer hover:shadow-lg transition-all relative ${
                      isSelected ? "ring-2 ring-primary" : ""
                    } ${client.isClosed ? "opacity-50 bg-gray-50 dark:bg-gray-900" : ""}`}
                    onClick={() => handleClientCardClick(client.id)}
                  >
                    <CardContent className="px-4 py-0">
                      <div
                        className="absolute top-2 right-2 z-10"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              aria-label="Client menu"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {isAssignedToMe && (
                              <DropdownMenuItem
                                onClick={(e) =>
                                  handleRemoveClient(
                                    e,
                                    client.id,
                                    client.assignment?.manager?.id,
                                  )
                                }
                                className="text-destructive focus:text-destructive"
                              >
                                <UserMinus className="h-4 w-4 mr-2" />
                                Remove client
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <div className="flex items-start gap-3 pr-8">
                        <Avatar className="h-10 w-10 flex-shrink-0">
                          <AvatarFallback className="bg-primary text-primary-foreground">
                            {client.name?.charAt(0).toUpperCase() || "?"}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white break-words leading-tight">
                            {client.name}
                          </h3>
                          {client.company && (
                            <p className="text-xs text-muted-foreground break-words leading-tight mt-0.5">
                              {client.company}
                            </p>
                          )}
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            {hasSchedule && (
                              <Badge variant="default" className="text-xs">
                                Scheduled
                              </Badge>
                            )}
                            {showAllClients && client.assignment?.manager && (
                              <Badge variant="outline" className="text-xs">
                                {client.assignment.manager.name ||
                                  client.assignment.manager.email}
                              </Badge>
                            )}
                            {client.team && (
                              <Badge variant="secondary" className="text-xs">
                                {client.team.name}
                              </Badge>
                            )}
                            {client.isClosed && (
                              <Badge variant="outline" className="text-xs">
                                Closed
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AlertDialog
        open={!!removeClientId}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveClientId(null);
            setRemoveManagerId(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove client from your inventory?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Do you want to remove this client? They will no longer appear in
              your inventory and can be assigned to someone else from the Manage
              Clients dialog.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No, cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemoveClient}>
              Yes, remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
