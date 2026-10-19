"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useAblyChannels } from "@/contexts/ably-provider";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Building,
  ArrowLeft,
  Edit,
  Trash2,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Camera,
  BarChart3,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientDetailSkeleton } from "@/components/layout/skeletons";
import { ClientShootDrawer } from "@/components/teams/client-shoot-drawer";
import { ClientTopicsSection } from "@/components/clients/client-topics-section";
import { ClientTeamCard } from "@/components/clients/client-team-card";
import { CaseSheetCard } from "@/components/clients/case-sheet-card";
import { OnboardingNotesCard } from "@/components/clients/onboarding-notes-card";
import { EditClientDialog } from "@/components/clients/edit-client-dialog";
import { canPerformAction } from "@/lib/rbac/config";

interface Shoot {
  id: string;
  date: string;
  title: string;
  location?: string;
  status: string;
  duration?: string;
  timeSlot?: string;
  team?: {
    id: string;
    name: string;
    color: string;
  };
}

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  address?: string;
  niche?: string;
  invoiceFormat?: string;
  startDate?: string;
  monthlyVideoTarget?: number;
  isActive: boolean;
  team?: {
    id: string;
    name: string;
  };
  shoots?: Shoot[];
}

// A scheduled shoot whose date has passed was never marked done — show it as missed.
const getEffectiveShootStatus = (shoot: Shoot): string => {
  const status = shoot.status?.toLowerCase();
  if (status && ["completed", "cancelled", "postponed"].includes(status)) {
    return shoot.status;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const shootDate = new Date(shoot.date);
  shootDate.setHours(0, 0, 0, 0);
  if (shootDate < today && (status === "scheduled" || !status)) {
    return "missed";
  }
  return shoot.status || "scheduled";
};

const getShootStatusColor = (status: string) => {
  switch (status.toLowerCase()) {
    case "completed":
      return "bg-green-100 text-green-800";
    case "in_progress":
    case "scheduled":
      return "bg-blue-100 text-blue-800";
    case "cancelled":
      return "bg-red-100 text-red-800";
    case "postponed":
      return "bg-yellow-100 text-yellow-800";
    case "missed":
      return "bg-orange-100 text-orange-800";
    default:
      return "bg-gray-100 text-gray-800";
  }
};

const getShootTimeLabel = (shoot: Shoot) => {
  if (shoot.duration === "full") return "Full Day";
  if (shoot.duration === "half" && shoot.timeSlot) {
    return shoot.timeSlot === "forenoon" ? "Forenoon" : "Afternoon";
  }
  return "N/A";
};

function ShootStatusBadge({ shoot }: { shoot: Shoot }) {
  const status = getEffectiveShootStatus(shoot);
  return (
    <Badge variant="secondary" className={getShootStatusColor(status)}>
      {status}
    </Badge>
  );
}

export default function ClientDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [client, setClient] = useState<Client | null>(null);
  const [notFound, setNotFound] = useState(false);
  const resolvedParams = use(params);

  const [currentPage, setCurrentPage] = useState(1);
  const [backPath, setBackPath] = useState<string>("/clients");
  const [selectedShoot, setSelectedShoot] = useState<Shoot | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showShootDrawer, setShowShootDrawer] = useState(false);

  const itemsPerPage = 10;

  const fetchClient = useCallback(async () => {
    try {
      const response = await fetch(`/api/clients/${resolvedParams.id}`);
      const data = await response.json();

      if (data.success) {
        setClient(data.data);
        setNotFound(false);
      } else {
        setNotFound(true);
      }
    } catch (error) {
      logger.error("Failed to fetch client:", error);
      setNotFound(true);
    }
  }, [resolvedParams.id]);

  // Real-time: refetch client when the client or one of its shoots changes
  const clientRealtimeChannels = useMemo(
    () =>
      resolvedParams.id
        ? [
            "clients:updated",
            "clients:deleted",
            "shoots:created",
            "shoots:updated",
            "shoots:deleted",
            "shoots:status-changed",
          ]
        : [],
    [resolvedParams.id],
  );
  const handleClientRealtime = useCallback(
    (data: {
      type?: string;
      clientId?: string;
      client?: { id?: string };
      shoot?: { clientId?: string };
    }) => {
      const clientId = data?.clientId ?? data?.client?.id ?? data?.shoot?.clientId;
      if (data?.type === "deleted" && clientId === resolvedParams.id) {
        router.replace("/clients");
        return;
      }
      if (clientId === resolvedParams.id) {
        fetchClient();
      }
    },
    [resolvedParams.id, fetchClient, router],
  );
  useAblyChannels(clientRealtimeChannels, handleClientRealtime);

  // Determine back navigation path based on referrer
  useEffect(() => {
    const from = searchParams.get("from");
    if (from) {
      setBackPath(from);
      return;
    }

    if (typeof window !== "undefined") {
      const storedPath = sessionStorage.getItem("client-detail-referrer");
      if (storedPath) {
        setBackPath(storedPath);
        sessionStorage.removeItem("client-detail-referrer");
        return;
      }
    }

    setBackPath("/clients");
  }, [searchParams]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login");
    }
  }, [status, router]);

  useEffect(() => {
    if (session?.user?.id) {
      fetchClient();
    }
  }, [session, fetchClient]);

  const sortedShoots = useMemo(
    () =>
      [...(client?.shoots ?? [])].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    [client?.shoots],
  );

  const upcomingShoots = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    return sortedShoots
      .filter((shoot) => {
        const d = new Date(shoot.date);
        return d >= today && d <= cutoff && shoot.status === "scheduled";
      })
      .reverse();
  }, [sortedShoots]);

  if (!session) {
    return null;
  }

  const userRole = session.user?.role || "TEAM_MEMBER";
  const canEditClient = canPerformAction(userRole, "UPDATE_CLIENT");
  const canDeleteClient = canPerformAction(userRole, "DELETE_CLIENT");
  const canManageTopics =
    canPerformAction(userRole, "CREATE_TOPIC") &&
    canPerformAction(userRole, "UPDATE_TOPIC") &&
    canPerformAction(userRole, "DELETE_TOPIC");

  const totalShoots = sortedShoots.length;
  const totalPages = Math.ceil(totalShoots / itemsPerPage);
  const paginatedShoots = sortedShoots.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  const handleEditClient = () => {
    if (!client) return;
    setShowEditDialog(true);
  };

  const handleDeleteClient = async () => {
    if (!client) return;
    if (confirm(`Are you sure you want to delete "${client.name}"?`)) {
      try {
        const response = await fetch(`/api/clients/${client.id}`, {
          method: "DELETE",
        });

        if (response.ok) {
          router.push(backPath);
        }
      } catch (error) {
        logger.error("Failed to delete client:", error);
      }
    }
  };

  const openShoot = (shoot: Shoot) => {
    setSelectedShoot(shoot);
    setShowShootDrawer(true);
  };

  return (
    <DashboardLayout loading={false} skeleton={<ClientDetailSkeleton />}>
      {notFound && !client ? (
        <div className="py-16 text-center space-y-4">
          <p className="text-muted-foreground">This client couldn&apos;t be loaded.</p>
          <Button variant="outline" onClick={() => router.push(backPath)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </div>
      ) : !client ? (
        <ClientDetailSkeleton />
      ) : (
        <div className="space-y-8">
          {/* Header */}
          <div className="mb-6 sm:mb-8">
            <div className="flex items-center space-x-2 sm:space-x-4 mb-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(backPath)}
                className="text-xs sm:text-sm"
              >
                <ArrowLeft className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                {backPath.startsWith("/teams/")
                  ? "Back to Team"
                  : "Back to Clients"}
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center space-x-3 sm:space-x-4">
                <div className="bg-blue-100 rounded-full p-3 sm:p-4 flex-shrink-0">
                  <Building className="h-6 w-6 sm:h-8 sm:w-8 text-blue-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2 flex-wrap">
                    <span className="truncate">{client.name}</span>
                    <Badge
                      variant={client.isActive ? "default" : "secondary"}
                      className={
                        client.isActive
                          ? "bg-green-100 text-green-800 text-xs sm:text-sm"
                          : "text-xs sm:text-sm"
                      }
                    >
                      {client.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </h1>
                  {client.company && (
                    <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-1 truncate">
                      {client.company}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center space-x-2 flex-shrink-0">
                <Button variant="outline" asChild className="text-xs sm:text-sm">
                  <Link href={`/clients/${client.id}/tracker`}>
                    <BarChart3 className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                    Tracker
                  </Link>
                </Button>
                {canEditClient && (
                  <Button variant="outline" onClick={handleEditClient} className="text-xs sm:text-sm">
                    <Edit className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                    Edit Client
                  </Button>
                )}
                {canDeleteClient && (
                  <Button variant="destructive" onClick={handleDeleteClient} className="text-xs sm:text-sm">
                    <Trash2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                    Delete Client
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Monthly Topics */}
          <ClientTopicsSection clientId={client.id} canManage={canManageTopics} />

          {/* Team + Client Details */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ClientTeamCard
              clientId={client.id}
              canManageTeams={userRole === "DIRECTOR" || userRole === "PROJECT_MANAGER"}
            />

            <Card>
              <CardHeader>
                <CardTitle>Client Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center space-x-2 text-sm">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">{client.email}</span>
                </div>
                {client.phone && (
                  <div className="flex items-center space-x-2 text-sm">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">{client.phone}</span>
                  </div>
                )}
                {client.address && (
                  <div className="flex items-center space-x-2 text-sm">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">{client.address}</span>
                  </div>
                )}
                {client.niche && (
                  <div className="text-sm">
                    <span className="font-medium">Niche: </span>
                    <span className="text-muted-foreground">{client.niche}</span>
                  </div>
                )}
                {client.invoiceFormat && (
                  <div className="text-sm">
                    <span className="font-medium">Invoice Format: </span>
                    <span className="text-muted-foreground">{client.invoiceFormat}</span>
                  </div>
                )}
                {client.monthlyVideoTarget != null && (
                  <div className="text-sm">
                    <span className="font-medium">Videos per month: </span>
                    <span className="text-muted-foreground">{client.monthlyVideoTarget}</span>
                  </div>
                )}
                {client.startDate && (
                  <div className="text-sm">
                    <span className="font-medium">Start Date: </span>
                    <span className="text-muted-foreground">
                      {new Date(client.startDate).toLocaleDateString()}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Sales Case Sheet */}
          <CaseSheetCard clientId={client.id} canEdit={canEditClient} />

          {/* Onboarding meeting date and notes */}
          <OnboardingNotesCard clientId={client.id} canEdit={canEditClient} />

          {/* Upcoming Shoot Dates */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Calendar className="h-5 w-5" />
                <span>Upcoming Shoots</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {upcomingShoots.length > 0 ? (
                <div className="space-y-3">
                  {upcomingShoots.map((shoot) => (
                    <div
                      key={shoot.id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div>
                        <h4 className="font-medium">{shoot.title}</h4>
                        <p className="text-sm text-muted-foreground">
                          {new Date(shoot.date).toLocaleDateString()} at{" "}
                          {shoot.location || "TBD"}
                        </p>
                      </div>
                      <ShootStatusBadge shoot={shoot} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No upcoming shoots in the next 30 days</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* All Shoots Table */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Camera className="h-5 w-5" />
                <span>All Shoots</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Shoot ID</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Title</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedShoots.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No shoots for this client yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedShoots.map((shoot) => (
                      <TableRow
                        key={shoot.id}
                        className="cursor-pointer hover:bg-gray-50"
                        onClick={() => openShoot(shoot)}
                      >
                        <TableCell className="font-mono text-sm">
                          {shoot.id.slice(-8)}
                        </TableCell>
                        <TableCell>
                          {new Date(shoot.date).toLocaleDateString()}
                        </TableCell>
                        <TableCell>{getShootTimeLabel(shoot)}</TableCell>
                        <TableCell className="font-medium">{shoot.title}</TableCell>
                        <TableCell>{shoot.location || "TBD"}</TableCell>
                        <TableCell>
                          <ShootStatusBadge shoot={shoot} />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4">
                  <div className="text-sm text-muted-foreground">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                    {Math.min(currentPage * itemsPerPage, totalShoots)} of{" "}
                    {totalShoots} shoots
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                      }
                      disabled={currentPage === totalPages}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Edit Client (the onboarding form, prefilled with this client's values) */}
          {canEditClient && (
            <EditClientDialog
              open={showEditDialog}
              onOpenChange={setShowEditDialog}
              clientId={client.id}
              onClientUpdated={fetchClient}
            />
          )}

          {/* Shoot Details Drawer */}
          {selectedShoot && (
            <ClientShootDrawer
              open={showShootDrawer}
              shootId={selectedShoot.id}
              onOpenChange={(open) => {
                setShowShootDrawer(open);
                if (!open) {
                  setSelectedShoot(null);
                }
              }}
            />
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
