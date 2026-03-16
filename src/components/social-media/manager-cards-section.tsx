"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { User } from "lucide-react";
import { ManageClientsDialog } from "./manage-clients-dialog";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

interface ManagerCardsSectionProps {
  teamId: string;
  onClientAssigned?: () => void; // Callback when a client is assigned
}

export function ManagerCardsSection({ teamId, onClientAssigned }: ManagerCardsSectionProps) {
  const { data: session } = useSession();
  const [managers, setManagers] = useState<TeamMember[]>([]);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [selectedManagerId, setSelectedManagerId] = useState<string | null>(
    null
  );
  const [manageDialogOpen, setManageDialogOpen] = useState(false);

  useEffect(() => {
    const fetchManagers = async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/teams/${teamId}/members`);
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            const managersData = result.data || [];
            setManagers(managersData);

            // Fetch client counts for each manager
            const counts: Record<string, number> = {};
            await Promise.all(
              managersData.map(async (manager: TeamMember) => {
                try {
                  const clientsResponse = await fetch(
                    `/api/social-media/managers/${manager.id}/clients`
                  );
                  if (clientsResponse.ok) {
                    const clientsResult = await clientsResponse.json();
                    if (clientsResult.success) {
                      counts[manager.id] = clientsResult.data?.length || 0;
                    }
                  }
                } catch (error) {
                  logger.error(
                    `Failed to fetch clients for manager ${manager.id}:`,
                    error
                  );
                  counts[manager.id] = 0;
                }
              })
            );
            setClientCounts(counts);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch managers:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchManagers();
  }, [teamId]);

  const handleManageClients = (managerId: string) => {
    setSelectedManagerId(managerId);
    setManageDialogOpen(true);
  };

  const handleDialogClose = () => {
    setManageDialogOpen(false);
    setSelectedManagerId(null);
    // Refresh client counts after dialog closes
    if (selectedManagerId) {
      fetch(`/api/social-media/managers/${selectedManagerId}/clients`)
        .then((res) => res.json())
        .then((result) => {
          if (result.success) {
            setClientCounts((prev) => ({
              ...prev,
              [selectedManagerId]: result.data?.length || 0,
            }));
          }
        })
        .catch((error) => {
          logger.error("Failed to refresh client count:", error);
        });
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardContent className="px-4 pt-4 pb-4 flex flex-col items-center text-center space-y-3">
              <Skeleton className="h-16 w-16 rounded-full" />
              <div className="space-y-2 w-full">
                <Skeleton className="h-5 w-24 mx-auto" />
                <Skeleton className="h-4 w-16 mx-auto" />
              </div>
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (managers.length === 0) {
    return (
      <Card>
        <CardContent className="p-6 text-center">
          <p className="text-xs sm:text-sm text-muted-foreground">
            No managers found in the Social Media Marketing team.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {managers.map((manager) => (
          <Card key={manager.id} className="hover:shadow-lg transition-shadow">
            <CardContent className="px-4 py-0 flex flex-col items-center text-center space-y-3">
              <Avatar className="h-16 w-16">
                {manager.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element -- avatar URL may be external/uploaded; next/image requires known dimensions
                  <img
                    src={manager.avatar}
                    alt={manager.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <AvatarFallback className="text-base">
                    {manager.name ? (
                      manager.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2)
                    ) : (
                      <User className="h-8 w-8" />
                    )}
                  </AvatarFallback>
                )}
              </Avatar>
              <div className="space-y-1 w-full">
                <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white break-words">
                  {manager.name}
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {clientCounts[manager.id] ?? 0} client
                  {clientCounts[manager.id] !== 1 ? "s" : ""}
                </p>
              </div>
              <Button
                onClick={() => handleManageClients(manager.id)}
                size="sm"
                className="w-full"
              >
                Manage Clients
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {selectedManagerId && (
        <ManageClientsDialog
          open={manageDialogOpen}
          onOpenChange={handleDialogClose}
          managerId={selectedManagerId}
          managerName={
            managers.find((m) => m.id === selectedManagerId)?.name || "Manager"
          }
          onClientAssigned={onClientAssigned}
        />
      )}
    </>
  );
}
