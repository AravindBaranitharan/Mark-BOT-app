"use client";

import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Search, Building2, Trees } from "lucide-react";
import { getTeamDisplayColor } from "@/lib/utils/team-colors";
import { toLocalISOString, formatDateLocal } from "@/lib/utils";

interface StaffOption {
  id: string;
  name: string;
  team?: string | null;
  teams?: string[];
}

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  teamId?: string;
  team?: {
    id: string;
    name: string;
    color?: string;
  };
  pointsOfContact?: Array<{
    name: string;
    phone: string;
    designation: string;
  }>;
  inventoryVideos?: number | null;
  stashedReelsCount?: number | null;
  isActive?: boolean;
  isClosed?: boolean;
}

interface BookShootDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date;
  existingShoots: any[];
  onShootBooked: () => void;
  onOptimisticShootAdd?: (shoot: any) => void;
  onOptimisticShootRemove?: (tempId: string) => void;
  onShootBookedSuccess?: (tempId: string, serverShoot: any) => void;
  userRole: string;
  existingShoot?: any; // For postponement or editing - existing shoot data to pre-fill
  mode?: "edit" | "postpone"; // Mode: edit for editing, postpone for postponing, undefined for creating
}

export function BookShootDialog({
  open,
  onOpenChange,
  selectedDate,
  existingShoots,
  onShootBooked,
  onOptimisticShootAdd,
  onOptimisticShootRemove,
  onShootBookedSuccess,
  userRole,
  existingShoot,
  mode,
}: BookShootDialogProps) {
  const [step, setStep] = useState<"selectClient" | "details">("selectClient");
  const [clients, setClients] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientSearchQuery, setClientSearchQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showConflictAlert, setShowConflictAlert] = useState(false);
  const [conflictMessage, setConflictMessage] = useState("");
  const [videographers, setVideographers] = useState<StaffOption[]>([]);
  const [loadingVideographers, setLoadingVideographers] = useState(false);

  // Track if dialog is actively being used to prevent state resets from SSE updates
  const isDialogActiveRef = useRef(false);
  const previousOpenRef = useRef(open);
  const existingShootIdRef = useRef<string | null>(null);

  const [formData, setFormData] = useState({
    title: "",
    shootType: "indoor",
    duration: "full",
    timeSlot: "forenoon",
    videographerTeam: "",
    location: "",
    contactPerson: "",
    notes: "",
  });

  // Track dialog open/close state to prevent unwanted resets
  useEffect(() => {
    if (open && !previousOpenRef.current) {
      // Dialog just opened
      isDialogActiveRef.current = true;
      existingShootIdRef.current = existingShoot?.id || null;
    } else if (!open && previousOpenRef.current) {
      // Dialog just closed
      isDialogActiveRef.current = false;
      existingShootIdRef.current = null;
    }
    previousOpenRef.current = open;
  }, [open, existingShoot]);

  // Pre-fill form data when existingShoot is provided (postponement)
  // Only run when dialog opens or existingShoot changes, not on every render
  useEffect(() => {
    // Prevent state changes if dialog is not open or if it's just an SSE update
    if (!open) return;

    // Only reset if existingShoot actually changed (not just a re-render from SSE)
    const currentShootId = existingShoot?.id || null;
    if (
      currentShootId !== existingShootIdRef.current &&
      existingShootIdRef.current !== null
    ) {
      // This is a different shoot, but dialog is already open - don't reset
      return;
    }

    if (existingShoot && open) {
      // Always fetch clients to ensure we have the client data
      fetchClients();

      // Pre-fill form data immediately
      setFormData({
        title: existingShoot.title || "",
        shootType: existingShoot.shootType || "indoor",
        duration: existingShoot.duration || "full",
        timeSlot: existingShoot.timeSlot || "forenoon",
        videographerTeam: existingShoot.videographerTeam || "",
        location: existingShoot.location || "",
        contactPerson: existingShoot.contactPerson || "",
        notes: existingShoot.notes || "",
      });
    } else if (!existingShoot && open) {
      // Only reset form when opening for new shoot
      // Check if this is the first time opening (not a re-render)
      if (!previousOpenRef.current || !isDialogActiveRef.current) {
        setFormData({
          title: "",
          shootType: "indoor",
          duration: "full",
          timeSlot: "forenoon",
          videographerTeam: "",
          location: "",
          contactPerson: "",
          notes: "",
        });
        setStep("selectClient");
        setSelectedClient(null);
      }
      // If dialog was already open, don't reset form (preserve user's work)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only run when existingShoot.id or open changes, not full object
  }, [existingShoot?.id, open]);

  // Set client and step when clients are loaded and existingShoot is provided
  // Only run when dialog is open to prevent interference from SSE updates
  useEffect(() => {
    if (!open || !isDialogActiveRef.current) return;

    if (existingShoot && clients.length > 0 && !selectedClient) {
      const client = clients.find((c) => c.id === existingShoot.clientId);
      if (client) {
        setSelectedClient(client);
        setStep("details");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- existingShoot.id is sufficient; full object would cause extra runs
  }, [clients, existingShoot?.id, selectedClient, open]);

  useEffect(() => {
    if (open && step === "selectClient") {
      fetchClients();
    }
    if (open) {
      fetchVideographers();
    }
  }, [open, step]);

  const fetchClients = async () => {
    try {
      setLoadingClients(true);
      const response = await fetch("/api/clients");
      const data = await response.json();

      if (data.success) {
        // Filter out inactive/closed clients - only show active clients for booking
        const allClients = (data.data || []) as Client[];
        const activeClients = allClients.filter(
          (client: Client) =>
            client.isActive === true && client.isClosed !== true,
        );
        activeClients.sort((a: Client, b: Client) =>
          a.name.localeCompare(b.name),
        );
        setClients(activeClients);
      }
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
      toast.error("Failed to load clients");
    } finally {
      setLoadingClients(false);
    }
  };

  const fetchVideographers = async () => {
    try {
      setLoadingVideographers(true);
      let videographyTeamId: string | undefined;

      try {
        const teamsResponse = await fetch("/api/teams");
        const teamsJson = await teamsResponse.json().catch(() => ({}));
        if (
          teamsResponse.ok &&
          teamsJson.success &&
          Array.isArray(teamsJson.data)
        ) {
          const videographyTeam = teamsJson.data.find(
            (team: any) =>
              typeof team?.name === "string" &&
              team.name.toLowerCase().includes("videography"),
          );
          if (videographyTeam) {
            videographyTeamId = videographyTeam.id;
          }
        }
      } catch (error) {
        console.warn("Unable to fetch teams for videographer lookup:", error);
      }

      const staffEndpoint = videographyTeamId
        ? `/api/staff?teamId=${videographyTeamId}`
        : "/api/staff";
      const staffResponse = await fetch(staffEndpoint);
      const staffJson = await staffResponse.json().catch(() => ({}));

      if (
        staffResponse.ok &&
        staffJson.success &&
        Array.isArray(staffJson.data)
      ) {
        const mapped: StaffOption[] = staffJson.data
          .map((staff: any) => ({
            id: staff.id,
            name: staff.name,
            team: staff.team || null,
            teams: Array.isArray(staff.teams) ? staff.teams : [],
          }))
          .filter((staff: StaffOption) => {
            const teamNames = [
              ...(staff.teams || []),
              staff.team ? [staff.team] : [],
            ].flat();
            return teamNames.some((name) =>
              typeof name === "string"
                ? name.toLowerCase().includes("videography")
                : false,
            );
          });

        // Remove duplicates by ID to prevent React key conflicts
        const uniqueMapped = mapped.filter(
          (staff, index, self) =>
            index === self.findIndex((s) => s.id === staff.id),
        );

        uniqueMapped.sort((a: StaffOption, b: StaffOption) =>
          a.name.localeCompare(b.name),
        );
        setVideographers(uniqueMapped);
      } else {
        setVideographers([]);
      }
    } catch (error) {
      logger.error("Failed to fetch videographers:", error);
      toast.error("Unable to load videographer list");
    } finally {
      setLoadingVideographers(false);
    }
  };

  const handleClientSelect = (client: Client) => {
    if (!client.teamId) {
      toast.error(
        "This client is not assigned to a team yet. Please assign a team before booking a shoot.",
      );
      return;
    }

    setSelectedClient(client);
    setFormData({
      ...formData,
      title: `${client.name} Shoot`,
      contactPerson:
        client.pointsOfContact && client.pointsOfContact.length > 0
          ? client.pointsOfContact[0].name
          : "",
    });
    setStep("details");
  };

  const handleBack = () => {
    setStep("selectClient");
    setSelectedClient(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent double submission
    if (submitting) {
      return;
    }

    if (!selectedClient) return;

    // Validate slot availability
    const validation = validateSlot();
    if (!validation.valid) {
      setConflictMessage(validation.message);
      setShowConflictAlert(true);
      return;
    }

    try {
      setSubmitting(true);

      // If existingShoot is provided, check the mode
      if (existingShoot) {
        if (mode === "edit") {
          // Edit mode - use PATCH endpoint (don't change the date)
          const response = await fetch(`/api/shoots/${existingShoot.id}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              // Note: date is intentionally excluded - use postpone button to change date
              title: formData.title,
              shootType: formData.shootType,
              duration: formData.duration,
              timeSlot: formData.duration === "half" ? formData.timeSlot : null,
              videographerTeam: formData.videographerTeam || null,
              location: formData.location || null,
              contactPerson: formData.contactPerson || null,
              notes: formData.notes || null,
            }),
          });

          const result = await response.json();

          // Optimistic update - close dialog and refresh immediately
          toast.success("Shoot updated successfully!");
          onShootBooked(); // Optimistic refresh
          handleReset();

          if (result.success) {
            // Update with actual server data
            onShootBooked(); // Full refresh with server data
          } else {
            // Rollback - refresh to restore previous state
            onShootBooked();
            toast.error(result.error || "Failed to update shoot");
          }
        } else {
          // Postpone mode - use postpone API
          const shootDate = new Date(selectedDate);
          shootDate.setHours(12, 0, 0, 0);

          const response = await fetch(
            `/api/shoots/${existingShoot.id}/postpone`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                newDate: toLocalISOString(shootDate), // Use local timezone (IST) instead of UTC
                title: formData.title,
                shootType: formData.shootType,
                duration: formData.duration,
                timeSlot:
                  formData.duration === "half" ? formData.timeSlot : null,
                videographerTeam: formData.videographerTeam,
                location: formData.location,
                contactPerson: formData.contactPerson,
                notes: formData.notes,
              }),
            },
          );

          const result = await response.json();

          // Optimistic update - close dialog and refresh immediately
          toast.success("Shoot postponed successfully!");
          onShootBooked(); // Optimistic refresh
          handleReset();

          if (result.success) {
            // Update with actual server data
            onShootBooked(); // Full refresh with server data
          } else {
            // Rollback - refresh to restore previous state
            onShootBooked();
            toast.error(result.error || "Failed to postpone shoot");
          }
        }
      } else {
        // Normal shoot booking - optimistic update so UI responds instantly
        const shootDate = new Date(selectedDate);
        shootDate.setHours(12, 0, 0, 0);

        const tempId = `temp-${Date.now()}`;
        const optimisticShoot = {
          id: tempId,
          title: formData.title,
          date: shootDate.toISOString(),
          clientId: selectedClient.id,
          teamId: selectedClient.teamId,
          client: {
            id: selectedClient.id,
            name: selectedClient.name,
          },
          team: selectedClient.team || {
            id: selectedClient.teamId,
            name: selectedClient.team?.name ?? "Unassigned",
            color: selectedClient.team?.color ?? "#BE123C",
          },
          shootType: formData.shootType,
          duration: formData.duration,
          timeSlot: formData.duration === "half" ? formData.timeSlot : null,
          videographerTeam: formData.videographerTeam,
          location: formData.location,
          contactPerson: formData.contactPerson,
          notes: formData.notes,
          status: "scheduled",
        };

        // Add to calendar/sheet immediately (optimistic)
        if (onOptimisticShootAdd) {
          onOptimisticShootAdd(optimisticShoot);
        }
        onOpenChange(false);
        handleReset();

        try {
          const response = await fetch("/api/shoots", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              date: toLocalISOString(shootDate),
              title: formData.title,
              clientId: selectedClient.id,
              teamId: selectedClient.teamId,
              shootType: formData.shootType,
              duration: formData.duration,
              timeSlot: formData.duration === "half" ? formData.timeSlot : null,
              videographerTeam: formData.videographerTeam,
              location: formData.location,
              contactPerson: formData.contactPerson,
              notes: formData.notes,
            }),
          });

          const result = await response.json();

          if (result.success && result.data) {
            if (onShootBookedSuccess) {
              onShootBookedSuccess(tempId, result.data);
            } else {
              onShootBooked();
            }
            toast.success("Shoot booked successfully!");
          } else {
            if (onOptimisticShootRemove) {
              onOptimisticShootRemove(tempId);
            } else {
              onShootBooked();
            }
            toast.error(result.error || "Failed to book shoot");
          }
        } catch (error) {
          if (onOptimisticShootRemove) {
            onOptimisticShootRemove(tempId);
          } else {
            onShootBooked();
          }
          logger.error("Failed to book shoot:", error);
          toast.error("Failed to book shoot");
        }
      }
    } catch (error) {
      logger.error("Failed to book/postpone shoot:", error);
      toast.error("Failed to book/postpone shoot");
    } finally {
      setSubmitting(false);
    }
  };

  // Helper function to check if a shoot is cancelled (bulletproof check)
  const isCancelledShoot = (shoot: any): boolean => {
    if (!shoot) return false;
    // Convert to string (handles null/undefined), lowercase, and trim to handle any case variations
    const status = String(shoot.status || "")
      .toLowerCase()
      .trim();
    // Check for exact match (case-insensitive)
    // Only return true if status is exactly "cancelled" (after normalization)
    return status === "cancelled";
  };

  // Helper function to check if a shoot is completed
  const isCompletedShoot = (shoot: any): boolean => {
    if (!shoot) return false;
    const status = String(shoot.status || "")
      .toLowerCase()
      .trim();
    return status === "completed";
  };

  // Helper function to check if a shoot should block bookings
  const shouldBlockBooking = (shoot: any): boolean => {
    if (!shoot) return false;

    // Don't block if cancelled or completed
    if (isCancelledShoot(shoot) || isCompletedShoot(shoot)) {
      return false;
    }

    // Don't block if it's the shoot being postponed (we're moving it)
    if (existingShoot && shoot.id === existingShoot.id) {
      return false;
    }

    // Block if it's scheduled, postponed, or missed
    const status = String(shoot.status || "")
      .toLowerCase()
      .trim();
    return (
      status === "scheduled" ||
      status === "postponed" ||
      status === "missed" ||
      status === ""
    );
  };

  const validateSlot = () => {
    // STEP 1: Filter out cancelled and completed shoots FIRST - they NEVER block new bookings
    // This is the most important filter - do it before anything else
    const nonCancelledShoots = existingShoots.filter((s) => {
      if (!s) return false;
      // Explicitly exclude cancelled and completed shoots
      if (isCancelledShoot(s) || isCompletedShoot(s)) {
        return false; // Exclude cancelled/completed shoots
      }
      return true;
    });

    // STEP 2: Also exclude the existingShoot if this is a postponement (we're moving it)
    const activeShoots = nonCancelledShoots.filter((s) => {
      if (existingShoot && s?.id === existingShoot.id) {
        return false; // Exclude the shoot being postponed
      }
      return true;
    });

    // Debug logging - ALWAYS log to help diagnose
    const cancelledCount = existingShoots.filter(isCancelledShoot).length;
    const completedCount = existingShoots.filter(isCompletedShoot).length;
    console.log("🔍 Validation Debug:", {
      totalShoots: existingShoots.length,
      nonCancelledShoots: nonCancelledShoots.length,
      activeShoots: activeShoots.length,
      cancelledShoots: cancelledCount,
      completedShoots: completedCount,
      existingShootId: existingShoot?.id,
      allShoots: existingShoots.map((s) => ({
        id: s?.id,
        status: s?.status,
        statusType: typeof s?.status,
        statusLower: String(s?.status || "")
          .toLowerCase()
          .trim(),
        isCancelled: isCancelledShoot(s),
        isCompleted: isCompletedShoot(s),
        duration: s?.duration,
        shootType: s?.shootType,
        title: s?.title,
      })),
      nonCancelledShootsList: nonCancelledShoots.map((s) => ({
        id: s?.id,
        status: s?.status,
        statusLower: String(s?.status || "")
          .toLowerCase()
          .trim(),
        duration: s?.duration,
        shootType: s?.shootType,
        title: s?.title,
      })),
      filteredActiveShoots: activeShoots.map((s) => ({
        id: s?.id,
        status: s?.status,
        statusLower: String(s?.status || "")
          .toLowerCase()
          .trim(),
        duration: s?.duration,
        shootType: s?.shootType,
        title: s?.title,
      })),
      formData: {
        duration: formData.duration,
        shootType: formData.shootType,
        timeSlot: formData.timeSlot,
      },
    });

    // All restrictions removed - allow unlimited shoots per day
    // Users can book any number of shoots regardless of type, duration, or time slot
    return { valid: true, message: "" };
  };

  const handleReset = () => {
    setStep("selectClient");
    setSelectedClient(null);
    setFormData({
      title: "",
      shootType: "indoor",
      duration: "full",
      timeSlot: "forenoon",
      videographerTeam: "",
      location: "",
      contactPerson: "",
      notes: "",
    });
    onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleReset}>
        <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {mode === "edit"
                ? "Edit Shoot"
                : existingShoot
                  ? "Reschedule Shoot"
                  : step === "selectClient"
                    ? "Select Client"
                    : "Book Shoot"}
            </DialogTitle>
            <DialogDescription>
              {mode === "edit"
                ? `Editing shoot "${existingShoot?.title}" - Update details as needed`
                : existingShoot
                  ? `Rescheduling shoot "${existingShoot.title}" - Choose a new date and update details if needed`
                  : step === "selectClient"
                    ? "Choose a client to schedule a shoot for"
                    : `Booking shoot for ${selectedClient?.name}`}
            </DialogDescription>
          </DialogHeader>

          {!existingShoot && step === "selectClient" ? (
            /* Client Selection Step */
            <div className="space-y-4">
              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Search clients by name or team..."
                  value={clientSearchQuery}
                  onChange={(e) => setClientSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>

              {/* Filtered Clients Grid */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 max-h-[60vh] overflow-y-auto">
                {loadingClients ? (
                  <div className="flex items-center justify-center py-8 col-span-full">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  (() => {
                    // Filter clients based on search query
                    const filteredClients = clients.filter((client) => {
                      if (!clientSearchQuery.trim()) return true;
                      const query = clientSearchQuery.toLowerCase();
                      const clientName = client.name?.toLowerCase() || "";
                      const teamName = client.team?.name?.toLowerCase() || "";
                      return (
                        clientName.includes(query) || teamName.includes(query)
                      );
                    });

                    if (filteredClients.length === 0) {
                      return (
                        <div className="text-center py-8 text-muted-foreground col-span-full">
                          {clientSearchQuery.trim()
                            ? "No clients found matching your search"
                            : "No clients available"}
                        </div>
                      );
                    }

                    return filteredClients.map((client) => (
                      <div
                        key={client.id}
                        onClick={() => handleClientSelect(client)}
                        className="p-4 border rounded-lg cursor-pointer hover:bg-accent transition-colors h-full"
                        style={{
                          borderLeftWidth: "4px",
                          borderLeftColor:
                            getTeamDisplayColor(client.team) || "#94a3b8",
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-semibold">{client.name}</h4>
                            {client.team && (
                              <p className="text-xs text-muted-foreground mt-1">
                                Team: {client.team.name}
                              </p>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="text-2xl font-bold">
                              {client.stashedReelsCount ??
                                client.inventoryVideos ??
                                0}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              videos
                            </div>
                          </div>
                        </div>
                      </div>
                    ));
                  })()
                )}
              </div>
            </div>
          ) : (
            /* Shoot Details Step */
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Shoot Title */}
              <div className="space-y-2">
                <Label htmlFor="title">
                  Shoot Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) =>
                    setFormData({ ...formData, title: e.target.value })
                  }
                  placeholder="Enter shoot title"
                  required
                />
              </div>

              {/* Shoot Type */}
              <div className="space-y-2">
                <Label>
                  Shoot Type <span className="text-destructive">*</span>
                </Label>
                <RadioGroup
                  value={formData.shootType}
                  onValueChange={(value) =>
                    setFormData({ ...formData, shootType: value })
                  }
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="indoor" id="indoor" />
                    <Label
                      htmlFor="indoor"
                      className="font-normal cursor-pointer flex items-center gap-1.5"
                    >
                      <Building2 className="h-4 w-4" /> Indoor
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="outdoor" id="outdoor" />
                    <Label
                      htmlFor="outdoor"
                      className="font-normal cursor-pointer flex items-center gap-1.5"
                    >
                      <Trees className="h-4 w-4" /> Outdoor
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              {/* Duration */}
              <div className="space-y-2">
                <Label>
                  Duration <span className="text-destructive">*</span>
                </Label>
                <RadioGroup
                  value={formData.duration}
                  onValueChange={(value) =>
                    setFormData({ ...formData, duration: value })
                  }
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="full" id="full" />
                    <Label
                      htmlFor="full"
                      className="font-normal cursor-pointer"
                    >
                      Full Day
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="half" id="half" />
                    <Label
                      htmlFor="half"
                      className="font-normal cursor-pointer"
                    >
                      Half Day
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              {/* Time Slot (if half day) */}
              {formData.duration === "half" && (
                <div className="space-y-2">
                  <Label htmlFor="timeSlot">
                    Time Slot <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={formData.timeSlot}
                    onValueChange={(value) =>
                      setFormData({ ...formData, timeSlot: value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="forenoon">
                        Forenoon (Morning)
                      </SelectItem>
                      <SelectItem value="afternoon">Afternoon</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Videographer */}
              <div className="space-y-2">
                <Label htmlFor="videographerTeam">Videographer</Label>
                <Select
                  value={formData.videographerTeam}
                  onValueChange={(value) =>
                    setFormData({ ...formData, videographerTeam: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select videographer team" />
                  </SelectTrigger>
                  <SelectContent>
                    {loadingVideographers ? (
                      <div className="flex items-center justify-center py-6 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Loading videographers...
                      </div>
                    ) : videographers.filter((staff) => staff.name).length === 0 ? (
                      <div className="px-3 py-6 text-sm text-muted-foreground">
                        No videographers available
                      </div>
                    ) : (
                      videographers
                        .filter((staff) => staff.name)
                        .map((staff) => (
                        <SelectItem key={staff.id} value={staff.name}>
                          <div className="flex flex-col">
                            <span className="font-medium">{staff.name}</span>
                            {staff.team && (
                              <span className="text-xs text-muted-foreground">
                                {staff.team}
                              </span>
                            )}
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* Location */}
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  value={formData.location}
                  onChange={(e) =>
                    setFormData({ ...formData, location: e.target.value })
                  }
                  placeholder="Shoot location/address"
                />
              </div>

              {/* Contact Person */}
              <div className="space-y-2">
                <Label htmlFor="contactPerson">Contact Person</Label>
                {selectedClient?.pointsOfContact &&
                selectedClient.pointsOfContact.length > 0 ? (
                  <Select
                    value={formData.contactPerson}
                    onValueChange={(value) =>
                      setFormData({ ...formData, contactPerson: value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select contact person" />
                    </SelectTrigger>
                    <SelectContent>
                      {selectedClient.pointsOfContact.map((poc, index) => (
                        <SelectItem key={index} value={poc.name}>
                          {poc.name} - {poc.designation}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="contactPerson"
                    value={formData.contactPerson}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        contactPerson: e.target.value,
                      })
                    }
                    placeholder="Contact person name"
                  />
                )}
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  value={formData.notes}
                  onChange={(e) =>
                    setFormData({ ...formData, notes: e.target.value })
                  }
                  placeholder="Additional notes or instructions"
                  rows={3}
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBack}
                  disabled={submitting}
                >
                  Back
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {mode === "edit" ? "Updating..." : "Booking..."}
                    </>
                  ) : mode === "edit" ? (
                    "Update Shoot"
                  ) : existingShoot ? (
                    "Postpone Shoot"
                  ) : (
                    "Book Shoot"
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Conflict Alert Dialog */}
      <AlertDialog open={showConflictAlert} onOpenChange={setShowConflictAlert}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Slot Conflict</AlertDialogTitle>
            <AlertDialogDescription>{conflictMessage}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>OK</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
