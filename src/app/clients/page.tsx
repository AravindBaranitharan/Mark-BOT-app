"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { fetchJson } from "@/lib/fetch-json";
import { safeParseJson } from "@/lib/safe-parse-json";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAblyChannels } from "@/contexts/ably-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Building,
  Search,
  Filter,
  DollarSign,
  Calendar,
  Video,
  MoreVertical,
  Users as UsersIcon,
  UserX,
  Archive,
  ArchiveRestore,
  Pencil,
  KeyRound,
} from "lucide-react";
import { AddClientDialog } from "@/components/clients/add-client-dialog";
import { ClientDetailsDialog } from "@/components/clients/client-details-dialog";
import { AssignTeamDialog } from "@/components/clients/assign-team-dialog";
import { EditClientDialog } from "@/components/clients/edit-client-dialog";
import { ClientAccountSuccessDialog } from "@/components/clients/client-account-success-dialog";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientsSkeleton } from "@/components/layout/skeletons";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  address?: string;
  isActive: boolean;
  isClosed?: boolean;
  createdAt: string;
  team?: {
    id: string;
    name: string;
  };
  shoots?: number; // Total number of shoots
  scheduledShoots?: number; // Upcoming shoots
  completedShoots?: number; // Completed shoots
  totalVideos?: number; // Videos produced from all shoots
  projects?: number;
  activeProjects?: number;
  totalRevenue?: number;
  hasAccount?: boolean; // Whether client has a portal account
}

export default function ClientsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [showDetailsDialog, setShowDetailsDialog] = useState(false);
  const [showAssignTeamDialog, setShowAssignTeamDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [clientToRemove, setClientToRemove] = useState<Client | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [showAccountSuccessDialog, setShowAccountSuccessDialog] =
    useState(false);
  const [createdAccountData, setCreatedAccountData] = useState<{
    id: string;
    email: string;
    clientName: string;
    tempPassword?: string;
  } | null>(null);
  const [clientAccounts, setClientAccounts] = useState<Record<string, boolean>>(
    {}
  );

  const fetchClients = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchJson<{ success?: boolean; data?: Client[] }>("/api/clients");
      if (res.ok && res.data?.success && Array.isArray(res.data.data)) {
        setClients(res.data.data);
      } else {
        setClients([]);
      }
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
      setClients([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const checkClientAccounts = useCallback(async () => {
    try {
      const accountsResponse = await fetch("/api/client-accounts");
      if (accountsResponse.ok) {
        const accountsData = await safeParseJson<{ success?: boolean; data?: { clientId: string }[] }>(accountsResponse);
        if (accountsData.success && Array.isArray(accountsData.data)) {
          const accountsMap: Record<string, boolean> = {};
          accountsData.data.forEach((account: { clientId: string }) => {
            accountsMap[account.clientId] = true;
          });
          setClientAccounts(accountsMap);
        }
      }
    } catch (error) {
      logger.error("Error checking client accounts:", error);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    if (session?.user?.id) {
      fetchClients();
      checkClientAccounts(); // runs in parallel; does not block loading
    } else if (session === null) {
      setLoading(true);
    }
  }, [session, pathname, fetchClients, checkClientAccounts]);

  useAblyChannels(
    session?.user?.id
      ? ["clients:created", "clients:updated", "clients:deleted"]
      : [],
    useCallback(() => {
      fetchClients();
    }, [fetchClients]),
  );

  const userRole = session?.user?.role || "TEAM_MEMBER";
  const canCreateClients = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);

  const filteredClients = clients
    .filter((client) => {
      const matchesSearch =
        client.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        client.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        client.company?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesFilter =
        filterStatus === "all" ||
        (filterStatus === "active" && client.isActive) ||
        (filterStatus === "inactive" && !client.isActive);

      return matchesSearch && matchesFilter;
    })
    .sort((a, b) => {
      // Sort closed clients to the bottom
      if (a.isClosed && !b.isClosed) return 1;
      if (!a.isClosed && b.isClosed) return -1;
      return 0;
    });

  const handleClientAdded = async () => {
    // Refresh clients list
    try {
      // Add cache-busting query parameter to ensure fresh data
      const res = await fetchJson<{ success?: boolean; data?: Client[] }>(`/api/clients?t=${Date.now()}`);
      if (res.ok && res.data?.success && Array.isArray(res.data.data)) {
        setClients(res.data.data);
      }
    } catch (error) {
      logger.error("Failed to refresh clients:", error);
    }
  };

  const handleClientClick = (clientId: string) => {
    // Store referrer for back navigation
    if (typeof window !== "undefined") {
      sessionStorage.setItem("client-detail-referrer", "/clients");
    }
    router.push(`/clients/${clientId}`);
  };

  const handleAssignTeam = (clientId: string) => {
    setSelectedClientId(clientId);
    setShowAssignTeamDialog(true);
  };

  const handleEditClient = (clientId: string) => {
    setSelectedClientId(clientId);
    setShowEditDialog(true);
  };

  const handleCloseClient = async (clientId: string) => {
    try {
      setActionLoading(true);
      const response = await fetch(`/api/clients/${clientId}/close`, {
        method: "POST",
      });

      if (response.ok) {
        const result = await safeParseJson<{ success?: boolean; data?: Client }>(response);
        const updated = result?.data;

        // Optimistically update UI for instant feedback
        setClients((prev) =>
          prev
            .map((c) =>
              c.id === clientId
                ? {
                    ...c,
                    isClosed: true,
                    isActive: false,
                  }
                : c
            )
            // Ensure closed clients move to bottom
            .sort((a, b) => {
              if (a.isClosed && !b.isClosed) return 1;
              if (!a.isClosed && b.isClosed) return -1;
              return 0;
            })
        );

        // If API responded with full updated client object, also merge any other fields
        if (updated) {
          setClients((prev) =>
            prev
              .map((c) => (c.id === clientId ? { ...c, ...updated } : c))
              .sort((a, b) => {
                if (a.isClosed && !b.isClosed) return 1;
                if (!a.isClosed && b.isClosed) return -1;
                return 0;
              })
          );
        }

        toast.success("Client closed successfully");
      } else {
        toast.error("Failed to close client");
      }
    } catch (error) {
      logger.error("Error closing client:", error);
      toast.error("Failed to close client");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReopenClient = async (clientId: string) => {
    try {
      setActionLoading(true);
      const response = await fetch(`/api/clients/${clientId}/reopen`, {
        method: "POST",
      });

      if (response.ok) {
        const result = await safeParseJson<{ success?: boolean; data?: Client }>(response);
        const updated = result?.data;

        // Optimistically update UI for instant feedback
        setClients((prev) =>
          prev
            .map((c) =>
              c.id === clientId
                ? {
                    ...c,
                    isClosed: false,
                    isActive: true,
                  }
                : c
            )
            // Ensure open clients move back to normal position
            .sort((a, b) => {
              if (a.isClosed && !b.isClosed) return 1;
              if (!a.isClosed && b.isClosed) return -1;
              return 0;
            })
        );

        // If API responded with full updated client object, also merge any other fields
        if (updated) {
          setClients((prev) =>
            prev
              .map((c) => (c.id === clientId ? { ...c, ...updated } : c))
              .sort((a, b) => {
                if (a.isClosed && !b.isClosed) return 1;
                if (!a.isClosed && b.isClosed) return -1;
                return 0;
              })
          );
        }

        toast.success("Client reopened successfully");
      } else {
        toast.error("Failed to reopen client");
      }
    } catch (error) {
      logger.error("Error reopening client:", error);
      toast.error("Failed to reopen client");
    } finally {
      setActionLoading(false);
    }
  };

  const handleRemoveClient = (client: Client) => {
    setClientToRemove(client);
    setShowRemoveDialog(true);
  };

  const confirmRemoveClient = async () => {
    if (!clientToRemove) return;

    try {
      setActionLoading(true);
      const response = await fetch(`/api/clients/${clientToRemove.id}`, {
        method: "DELETE",
      });

      if (response.ok) {
        toast.success("Client removed successfully");
        setClients(clients.filter((c) => c.id !== clientToRemove.id));
        setShowRemoveDialog(false);
        setClientToRemove(null);
      } else {
        toast.error("Failed to remove client");
      }
    } catch (error) {
      logger.error("Error removing client:", error);
      toast.error("Failed to remove client");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateAccount = async (clientId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/clients/${clientId}/create-account`, {
        method: "POST",
      });
      const result = await safeParseJson<{ success?: boolean; data?: { email?: string; clientName?: string; tempPassword?: string }; error?: string }>(response);

      if (result.success) {
        setCreatedAccountData({
          id: clientId,
          email: result.data.email,
          clientName: result.data.clientName,
          tempPassword: result.data.tempPassword,
        });
        setShowAccountSuccessDialog(true);
        // Update the client accounts state
        setClientAccounts((prev) => ({
          ...prev,
          [clientId]: true,
        }));
        // Refresh clients list
        handleClientAdded();
      } else {
        toast.error(result.error || "Failed to create account");
      }
    } catch (error) {
      logger.error("Error creating account:", error);
      toast.error("Failed to create account");
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPassword = async (clientId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/clients/${clientId}/reset-password`, {
        method: "POST",
      });
      const result = await safeParseJson<{ success?: boolean; data?: { email?: string; clientName?: string; tempPassword?: string }; error?: string }>(response);

      if (result.success) {
        setCreatedAccountData({
          id: clientId,
          email: result.data.email,
          clientName: result.data.clientName,
          tempPassword: result.data.tempPassword,
        });
        setShowAccountSuccessDialog(true);
        toast.success("Password reset successfully");
      } else {
        toast.error(result.error || "Failed to reset password");
      }
    } catch (error) {
      logger.error("Error resetting password:", error);
      toast.error("Failed to reset password");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeactivateAccount = async (clientId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(
        `/api/clients/${clientId}/deactivate-account`,
        {
          method: "POST",
        }
      );
      const result = await safeParseJson<{ success?: boolean; error?: string }>(response);

      if (result.success) {
        toast.success("Client account deactivated successfully");
        // Update the client accounts state
        setClientAccounts((prev) => ({
          ...prev,
          [clientId]: false,
        }));
        // Refresh clients list
        handleClientAdded();
      } else {
        toast.error(result.error || "Failed to deactivate account");
      }
    } catch (error) {
      logger.error("Error deactivating account:", error);
      toast.error("Failed to deactivate account");
    } finally {
      setActionLoading(false);
    }
  };

  const totalRevenue = clients.reduce(
    (sum, client) => sum + (client.totalRevenue || 0),
    0
  );
  const activeClients = clients.filter((c) => c.isActive).length;
  // Total shoots should only show scheduled shoots
  const totalShoots = clients.reduce(
    (sum, client) => sum + (client.scheduledShoots || 0),
    0
  );
  const totalVideos = clients.reduce(
    (sum, client) => sum + (client.totalVideos || 0),
    0
  );

  return (
    <DashboardLayout loading={loading} skeleton={<ClientsSkeleton />}>
      {/* Header */}
      <div className="mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <Building className="h-6 w-6 sm:h-8 sm:w-8" />
              <span>Clients</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Manage your client relationships and projects
            </p>
          </div>
          {canCreateClients && (
            <AddClientDialog onClientAdded={handleClientAdded} />
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Clients
            </CardTitle>
            <Building className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {clients.length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeClients} active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Shoots
            </CardTitle>
            <Calendar className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {totalShoots}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Videos Produced
            </CardTitle>
            <Video className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {totalVideos}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              From all shoots
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Revenue
            </CardTitle>
            <DollarSign className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              ₹{(totalRevenue / 1000).toFixed(0)}k
            </div>
            <p className="text-xs text-muted-foreground mt-1">All time</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search clients..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 w-full sm:w-64"
            />
          </div>

          <div className="flex items-center space-x-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={filterStatus}
              onChange={(e) =>
                setFilterStatus(e.target.value as "all" | "active" | "inactive")
              }
              className="px-3 py-1 border rounded-md text-sm"
            >
              <option value="all">All Clients</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {canCreateClients && (
            <AddClientDialog onClientAdded={handleClientAdded} />
          )}
        </div>
      </div>

      {/* Clients Grid/List */}
      {filteredClients.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <Building className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-base sm:text-lg font-semibold mb-2">
              No clients found
            </h3>
            <p className="text-sm sm:text-base text-muted-foreground mb-4">
              {searchTerm || filterStatus !== "all"
                ? "Try adjusting your search or filter criteria"
                : "Get started by adding your first client"}
            </p>
            {canCreateClients && !searchTerm && filterStatus === "all" && (
              <AddClientDialog onClientAdded={handleClientAdded} />
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
          {filteredClients.map((client) => (
            <Card
              key={client.id}
              className={`relative hover:shadow-lg transition-all flex flex-col ${
                client.isClosed ? "opacity-50 bg-gray-50" : ""
              }`}
            >
              <CardContent className="px-4 py-0 relative flex flex-col flex-1">
                {/* Action Menu Button - Top Right */}
                <div className="absolute top-0 right-3 flex-shrink-0 z-10">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      asChild
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        className="flex-shrink-0 h-8 w-8"
                        disabled={actionLoading}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => handleEditClient(client.id)}
                      >
                        <Pencil className="h-4 w-4 mr-2" />
                        Edit Client
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => handleAssignTeam(client.id)}
                      >
                        <UsersIcon className="h-4 w-4 mr-2" />
                        Assign Team
                      </DropdownMenuItem>
                      {!client.isClosed ? (
                        <DropdownMenuItem
                          onClick={() => handleCloseClient(client.id)}
                        >
                          <Archive className="h-4 w-4 mr-2" />
                          Close Client
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem
                          onClick={() => handleReopenClient(client.id)}
                        >
                          <ArchiveRestore className="h-4 w-4 mr-2" />
                          Reopen Client
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => handleRemoveClient(client)}
                        className="text-destructive focus:text-destructive"
                      >
                        <UserX className="h-4 w-4 mr-2" />
                        Remove Client
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <Link
                  href={`/clients/${client.id}`}
                  className="cursor-pointer block flex-1"
                  onClick={(e) => {
                    // Store referrer for back navigation
                    if (typeof window !== "undefined") {
                      sessionStorage.setItem(
                        "client-detail-referrer",
                        "/clients"
                      );
                    }
                  }}
                >
                  <div className="flex items-start gap-3 pr-8">
                    <Avatar className="h-12 w-12 flex-shrink-0">
                      <AvatarFallback className="bg-primary text-primary-foreground">
                        {client.name?.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm sm:text-base font-semibold break-words leading-tight">
                        {client.name}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted-foreground break-words leading-tight mt-1">
                        {client.email}
                      </p>
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        {client.team && (
                          <Badge
                            variant="secondary"
                            className="text-xs break-words max-w-full"
                          >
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
                </Link>

                {/* Account Management Buttons - Positioned at bottom */}
                <div className="mt-auto pt-4">
                  {clientAccounts[client.id] ? (
                    <div className="flex gap-2 sm:gap-3">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 text-xs sm:text-sm whitespace-nowrap min-w-0"
                        onClick={() => handleResetPassword(client.id)}
                        disabled={actionLoading}
                      >
                        <KeyRound className="h-3 w-3 sm:h-4 sm:w-4 mr-1 flex-shrink-0" />
                        <span className="truncate">Reset Password</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 text-xs sm:text-sm whitespace-nowrap min-w-0"
                        onClick={() => handleDeactivateAccount(client.id)}
                        disabled={actionLoading}
                      >
                        <UserX className="h-3 w-3 sm:h-4 sm:w-4 mr-1 flex-shrink-0" />
                        <span className="truncate">Deactivate</span>
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full mx-auto text-xs sm:text-sm whitespace-nowrap"
                      onClick={() => handleCreateAccount(client.id)}
                      disabled={actionLoading}
                    >
                      <KeyRound className="h-3 w-3 sm:h-4 sm:w-4 mr-1 flex-shrink-0" />
                      <span>Create Account</span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Client Details Dialog */}
      <ClientDetailsDialog
        open={showDetailsDialog}
        onOpenChange={setShowDetailsDialog}
        clientId={selectedClientId}
      />

      {/* Assign Team Dialog */}
      <AssignTeamDialog
        open={showAssignTeamDialog}
        onOpenChange={setShowAssignTeamDialog}
        clientId={selectedClientId}
        currentTeam={clients.find((c) => c.id === selectedClientId)?.team?.name}
        onTeamAssigned={async (updatedClient) => {
          // Update the client in the state using the API response data
          if (updatedClient && selectedClientId) {
            setClients((prevClients) =>
              prevClients.map((client) =>
                client.id === selectedClientId
                  ? {
                      ...client,
                      team: updatedClient.team
                        ? {
                            id: updatedClient.team.id,
                            name: updatedClient.team.name,
                          }
                        : undefined,
                    }
                  : client
              )
            );
            // Don't refresh immediately - the API response already has the correct data
            // Cache invalidation happens on the server, so next natural refresh will get fresh data
          } else {
            // Fallback: refresh if no updated client data
            await handleClientAdded();
          }
        }}
      />

      {/* Edit Client Dialog */}
      <EditClientDialog
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        clientId={selectedClientId}
        onClientUpdated={handleClientAdded}
      />

      {/* Remove Client Confirmation Dialog */}
      <AlertDialog open={showRemoveDialog} onOpenChange={setShowRemoveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Client</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong>{clientToRemove?.name}</strong>? This action cannot be
              undone. All associated data including shoots, projects, and
              invoices will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoading}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmRemoveClient}
              disabled={actionLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {actionLoading ? "Removing..." : "Remove Client"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Account Management Dialogs */}
      <ClientAccountSuccessDialog
        open={showAccountSuccessDialog}
        onOpenChange={setShowAccountSuccessDialog}
        accountData={createdAccountData}
      />
    </DashboardLayout>
  );
}
