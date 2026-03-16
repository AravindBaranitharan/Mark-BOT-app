"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { User } from "lucide-react";
import { ManageDesignerClientsDialog } from "./manage-designer-clients-dialog";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

interface DesignerCardsSectionProps {
  teamId: string;
  onClientAssigned?: () => void; // Callback when a client is assigned
}

export function DesignerCardsSection({ teamId, onClientAssigned }: DesignerCardsSectionProps) {
  const { data: session } = useSession();
  const [designers, setDesigners] = useState<TeamMember[]>([]);
  const [clientCounts, setClientCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [selectedDesignerId, setSelectedDesignerId] = useState<string | null>(
    null
  );
  const [manageDialogOpen, setManageDialogOpen] = useState(false);

  useEffect(() => {
    const fetchDesigners = async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/teams/${teamId}/members`);
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            const designersData = result.data || [];
            setDesigners(designersData);

            // Fetch client counts for each designer
            const counts: Record<string, number> = {};
            await Promise.all(
              designersData.map(async (designer: TeamMember) => {
                try {
                  const clientsResponse = await fetch(
                    `/api/designers/${designer.id}/clients`
                  );
                  if (clientsResponse.ok) {
                    const clientsResult = await clientsResponse.json();
                    if (clientsResult.success) {
                      counts[designer.id] = clientsResult.data?.length || 0;
                    }
                  }
                } catch (error) {
                  logger.error(
                    `Failed to fetch clients for designer ${designer.id}:`,
                    error
                  );
                  counts[designer.id] = 0;
                }
              })
            );
            setClientCounts(counts);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch designers:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDesigners();
  }, [teamId]);

  const handleManageClients = (designerId: string) => {
    setSelectedDesignerId(designerId);
    setManageDialogOpen(true);
  };

  const handleDialogClose = () => {
    setManageDialogOpen(false);
    setSelectedDesignerId(null);
    // Refresh client counts after dialog closes
    if (selectedDesignerId) {
      fetch(`/api/designers/${selectedDesignerId}/clients`)
        .then((res) => res.json())
        .then((result) => {
          if (result.success) {
            setClientCounts((prev) => ({
              ...prev,
              [selectedDesignerId]: result.data?.length || 0,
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

  if (designers.length === 0) {
    return (
      <Card>
        <CardContent className="p-6 text-center">
          <p className="text-xs sm:text-sm text-muted-foreground">
            No designers found in the Designing team.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {designers.map((designer) => (
          <Card key={designer.id} className="hover:shadow-lg transition-shadow">
            <CardContent className="px-4 py-0 flex flex-col items-center text-center space-y-3">
              <Avatar className="h-16 w-16">
                {designer.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element -- avatar URL may be external/uploaded; next/image requires known dimensions
                  <img
                    src={designer.avatar}
                    alt={designer.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <AvatarFallback className="text-base">
                    {designer.name ? (
                      designer.name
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
                  {designer.name}
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {clientCounts[designer.id] ?? 0} client
                  {clientCounts[designer.id] !== 1 ? "s" : ""}
                </p>
              </div>
              <Button
                onClick={() => handleManageClients(designer.id)}
                size="sm"
                className="w-full"
              >
                Manage Clients
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {selectedDesignerId && (
        <ManageDesignerClientsDialog
          open={manageDialogOpen}
          onOpenChange={handleDialogClose}
          designerId={selectedDesignerId}
          designerName={
            designers.find((d) => d.id === selectedDesignerId)?.name || "Designer"
          }
          teamId={teamId}
          onClientAssigned={onClientAssigned}
        />
      )}
    </>
  );
}
