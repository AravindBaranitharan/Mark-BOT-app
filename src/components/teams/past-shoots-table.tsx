"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { PastShootsDrawer } from "./past-shoots-drawer";

interface Reel {
  id: string;
  shootDate?: string;
  topics: string;
  writersName?: string;
  videoEditor?: string;
  videoStatus?: string;
  completedDate?: string;
  qc?: string;
  deliveredDate?: string;
  postedDate?: string;
  link?: string;
}

interface Shoot {
  id: string;
  date: string;
  title: string;
  location?: string;
  status: string;
  duration?: string;
  timeSlot?: string;
  reels?: Reel[];
}

interface PastShootsTableProps {
  shoots: Shoot[];
  teamId: string;
  onInventoryUpdated?: () => Promise<void> | void;
  canPerformActions?: boolean; // Whether user can perform actions (add row, add topic, etc.)
}

export function PastShootsTable({
  shoots,
  teamId,
  onInventoryUpdated,
  canPerformActions = true,
}: PastShootsTableProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedShoot, setSelectedShoot] = useState<Shoot | null>(null);
  const [showDrawer, setShowDrawer] = useState(false);

  const itemsPerPage = 15;
  const totalPages = Math.ceil(shoots.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedShoots = shoots.slice(startIndex, endIndex);

  const handleShootClick = (shoot: Shoot) => {
    setSelectedShoot(shoot);
    setShowDrawer(true);
  };

  const handleDrawerClose = () => {
    setShowDrawer(false);
    setSelectedShoot(null);
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
        return "bg-green-100 text-green-800";
      case "in progress":
        return "bg-blue-100 text-blue-800";
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      case "scheduled":
        return "bg-blue-100 text-blue-800";
      case "postponed":
        return "bg-yellow-100 text-yellow-800";
      case "missed":
        return "bg-orange-100 text-orange-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getEffectiveStatus = (shoot: Shoot): string => {
    // If shoot is already completed, cancelled, or postponed, return that status
    if (shoot.status && ["completed", "cancelled", "postponed"].includes(shoot.status.toLowerCase())) {
      return shoot.status;
    }

    // If shoot is scheduled (or has no status, defaulting to scheduled)
    // Check if the date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);

    // If the shoot date is in the past and status is still scheduled, mark as missed
    if (shootDate < today && (shoot.status?.toLowerCase() === "scheduled" || !shoot.status)) {
      return "missed";
    }

    // Otherwise return the original status or default to scheduled
    return shoot.status || "scheduled";
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Camera className="h-5 w-5" />
            <span>Shoot Details</span>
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
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedShoots.map((shoot) => (
                <TableRow
                  key={shoot.id}
                  className="cursor-pointer hover:bg-gray-50"
                  onClick={() => handleShootClick(shoot)}
                >
                  <TableCell className="font-mono text-sm">
                    {shoot.id.slice(-8)}
                  </TableCell>
                  <TableCell>
                    {new Date(shoot.date).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      if (shoot.duration === "full") {
                        return "Full Day";
                      } else if (shoot.duration === "half" && shoot.timeSlot) {
                        return shoot.timeSlot === "forenoon" ? "Forenoon" : "Afternoon";
                      }
                      return "N/A";
                    })()}
                  </TableCell>
                  <TableCell className="font-medium">{shoot.title}</TableCell>
                  <TableCell>{shoot.location || "TBD"}</TableCell>
                  <TableCell>
                    <Badge className={getStatusColor(getEffectiveStatus(shoot))}>
                      {getEffectiveStatus(shoot)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleShootClick(shoot);
                      }}
                    >
                      View Reels
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <div className="text-sm text-gray-500">
                Showing {startIndex + 1} to {Math.min(endIndex, shoots.length)}{" "}
                of {shoots.length} shoots
              </div>
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCurrentPage((prev) => Math.max(prev - 1, 1))
                  }
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <div className="flex items-center space-x-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                    (page) => (
                      <Button
                        key={page}
                        variant={currentPage === page ? "default" : "outline"}
                        size="sm"
                        onClick={() => setCurrentPage(page)}
                        className="w-8 h-8 p-0"
                      >
                        {page}
                      </Button>
                    )
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                  }
                  disabled={currentPage === totalPages}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Past Shoots Drawer */}
      {selectedShoot && (
        <PastShootsDrawer
          open={showDrawer}
          onOpenChange={handleDrawerClose}
          shoot={selectedShoot}
          teamId={teamId}
          onInventoryUpdated={onInventoryUpdated}
          canPerformActions={canPerformActions}
        />
      )}
    </>
  );
}

