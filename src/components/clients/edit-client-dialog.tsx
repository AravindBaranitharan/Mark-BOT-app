"use client";

import { Fragment, useEffect, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { toLocalISOString } from "@/lib/utils";

interface Team {
  id: string;
  name: string;
}

interface EditClientDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  clientId: string | null;
  onClientUpdated?: () => void;
}

type PointOfContact = {
  name: string;
  email: string;
  phone: string;
  designation: string;
};

interface ClientFormState {
  name: string;
  email: string;
  company: string;
  phone: string;
  address: string;
  niche: string;
  teamId: string;
  projectType: string;
  billingCycle: string;
  monthlyVideoTarget: string;
  onboardingDate: Date | null;
}

const emptyPOC: PointOfContact = {
  name: "",
  email: "",
  phone: "",
  designation: "",
};

export function EditClientDialog({
  open,
  onOpenChange,
  clientId,
  onClientUpdated,
}: EditClientDialogProps) {
  const [isOpen, setIsOpen] = useState(open ?? false);
  const [loading, setLoading] = useState(false);
  const [loadingClient, setLoadingClient] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(false);

  const [formData, setFormData] = useState<ClientFormState>({
    name: "",
    email: "",
    company: "",
    phone: "",
    address: "",
    niche: "",
    teamId: "",
    projectType: "1-month",
    billingCycle: "",
    monthlyVideoTarget: "15",
    onboardingDate: null,
  });
  const [pointsOfContact, setPointsOfContact] = useState<PointOfContact[]>([
    { ...emptyPOC },
  ]);

  useEffect(() => {
    if (open !== undefined) {
      setIsOpen(open);
    }
  }, [open]);

  const fetchTeams = useCallback(async () => {
    try {
      setLoadingTeams(true);
      const response = await fetch("/api/teams");
      const data = await response.json();
      if (data.success && data.data) {
        setTeams(data.data);
      }
    } catch (error) {
      logger.error("Error fetching teams:", error);
      toast.error("Failed to load teams");
    } finally {
      setLoadingTeams(false);
    }
  }, []);

  const fetchClientData = useCallback(async () => {
    if (!clientId) return;
    try {
      setLoadingClient(true);
      const response = await fetch(`/api/clients/${clientId}`);
      const data = await response.json();
      if (!data.success || !data.data) {
        toast.error("Unable to load client details");
        return;
      }

      const client = data.data;
      setFormData({
        name: client.name || "",
        email: client.email || "",
        company: client.company || "",
        phone: client.phone || "",
        address: client.address || "",
        niche: client.niche || "",
        teamId: client.teamId || "",
        projectType: client.invoiceFormat || "1-month",
        billingCycle: client.billingCycle || "",
        monthlyVideoTarget: String(client.monthlyVideoTarget ?? 15),
        onboardingDate: client.startDate ? new Date(client.startDate) : null,
      });

      const pocList = Array.isArray(client.pointsOfContact)
        ? client.pointsOfContact.map((poc: any) => ({
            name: poc.name || "",
            email: poc.email || "",
            phone: poc.phone || "",
            designation: poc.designation || "",
          }))
        : [];

      setPointsOfContact(pocList.length > 0 ? pocList : [{ ...emptyPOC }]);
    } catch (error) {
      logger.error("Error fetching client data:", error);
      toast.error("Failed to load client data");
    } finally {
      setLoadingClient(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (!isOpen) return;
    fetchTeams();
    if (clientId) {
      fetchClientData();
    }
  }, [isOpen, clientId, fetchTeams, fetchClientData]);

  const handleOpenChange = (nextOpen: boolean) => {
    setIsOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };

  const handlePOCChange = (
    index: number,
    field: keyof PointOfContact,
    value: string
  ) => {
    setPointsOfContact((prev) =>
      prev.map((poc, idx) =>
        idx === index
          ? {
              ...poc,
              [field]: value,
            }
          : poc
      )
    );
  };

  const handleAddPOC = () => {
    setPointsOfContact((prev) => [...prev, { ...emptyPOC }]);
  };

  const handleRemovePOC = (index: number) => {
    setPointsOfContact((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!clientId) {
      toast.error("Client ID is missing");
      return;
    }

    if (!formData.name || !formData.email || !formData.niche) {
      toast.error("Please provide the client name, email, and niche.");
      return;
    }

    if (!formData.projectType || !formData.onboardingDate) {
      toast.error("Please select the project type and onboarding date.");
      return;
    }

    const monthlyVideoTarget = Number(formData.monthlyVideoTarget);
    if (
      formData.monthlyVideoTarget.trim() === "" ||
      !Number.isInteger(monthlyVideoTarget) ||
      monthlyVideoTarget < 1 ||
      monthlyVideoTarget > 100
    ) {
      toast.error("Videos per month must be a whole number from 1 to 100.");
      return;
    }

    const sanitizedPOCs = pointsOfContact
      .map((poc) => ({
        name: poc.name.trim(),
        email: poc.email.trim(),
        phone: poc.phone.trim(),
        designation: poc.designation.trim(),
      }))
      .filter(
        (poc) => poc.name || poc.email || poc.phone || poc.designation
      );

    if (sanitizedPOCs.length === 0 || !sanitizedPOCs[0].name || !sanitizedPOCs[0].phone) {
      toast.error(
        "Please provide at least one point of contact with a name and phone number."
      );
      return;
    }

    try {
      setLoading(true);
      const response = await fetch(`/api/clients/${clientId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          company: formData.company || null,
          phone: formData.phone || null,
          address: formData.address || null,
          niche: formData.niche,
          teamId: formData.teamId && formData.teamId.trim() !== "" ? formData.teamId : null,
          pointsOfContact: sanitizedPOCs.map((poc) => ({
            name: poc.name,
            email: poc.email || null,
            phone: poc.phone || null,
            designation: poc.designation || null,
          })),
          projectType: formData.projectType,
          onboardingDate: toLocalISOString(formData.onboardingDate), // Use local timezone (IST)
          billingCycle: formData.billingCycle || null,
          monthlyVideoTarget,
        }),
      });

      const result = await response.json();
      
      // Optimistic update - close dialog and update immediately
      toast.success("Client updated successfully!");
      handleOpenChange(false); // Close dialog optimistically
      onClientUpdated?.(); // Notify parent to update optimistically

      if (!result.success) {
        // Rollback - re-open dialog and show error
        handleOpenChange(true); // Re-open dialog on error
        logger.error("Update client error response:", result);
        toast.error(result.error || result.message || "Failed to update client");
        return;
      }

      // Update with actual server data
      onClientUpdated?.(); // Full refresh with server data
    } catch (error) {
      // Rollback on network error
      handleOpenChange(true); // Re-open dialog on error
      logger.error("Error updating client:", error);
      toast.error("Failed to update client");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Client</DialogTitle>
          <DialogDescription>
            Update the client information and contract details.
          </DialogDescription>
        </DialogHeader>

        {loadingClient ? (
          <div className="py-8 text-center">
            <p className="text-muted-foreground">Loading client data...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Basic Information */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Basic Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>
                    Client Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    placeholder="Client name"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>
                    Email <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="email"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    placeholder="client@example.com"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Company</Label>
                  <Input
                    value={formData.company}
                    onChange={(e) =>
                      setFormData({ ...formData, company: e.target.value })
                    }
                    placeholder="Company name"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Phone</Label>
                  <Input
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Address</Label>
                  <Textarea
                    value={formData.address}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value })
                    }
                    placeholder="Street, city, state, country"
                    rows={3}
                  />
                </div>
                <div className="space-y-2">
                  <Label>
                    Niche <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    value={formData.niche}
                    onChange={(e) =>
                      setFormData({ ...formData, niche: e.target.value })
                    }
                    placeholder="e.g., Fashion, Tech, Fitness"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Team</Label>
                  <Select
                    value={formData.teamId || "none"}
                    onValueChange={(value) =>
                      setFormData({
                        ...formData,
                        teamId: value === "none" ? "" : value,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          loadingTeams ? "Loading teams..." : "Select a team"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Points of Contact */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Points of Contact</h3>
              <div className="space-y-3">
                {pointsOfContact.map((poc, index) => (
                  <Fragment key={`edit-poc-${index}`}>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end rounded-lg border p-4">
                      <div className="space-y-2">
                        <Label>
                          Name {index === 0 && <span className="text-destructive">*</span>}
                        </Label>
                        <Input
                          value={poc.name}
                          onChange={(e) =>
                            handlePOCChange(index, "name", e.target.value)
                          }
                          placeholder="Contact name"
                          required={index === 0}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Email</Label>
                        <Input
                          type="email"
                          value={poc.email}
                          onChange={(e) =>
                            handlePOCChange(index, "email", e.target.value)
                          }
                          placeholder="contact@example.com"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>
                          Phone {index === 0 && <span className="text-destructive">*</span>}
                        </Label>
                        <Input
                          value={poc.phone}
                          onChange={(e) =>
                            handlePOCChange(index, "phone", e.target.value)
                          }
                          placeholder="+91 98765 43210"
                          required={index === 0}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Designation</Label>
                        <div className="flex items-center gap-2">
                          <Input
                            value={poc.designation}
                            onChange={(e) =>
                              handlePOCChange(
                                index,
                                "designation",
                                e.target.value
                              )
                            }
                            placeholder="e.g., Founder"
                          />
                          {index > 0 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemovePOC(index)}
                              className="text-destructive hover:text-destructive"
                              aria-label="Remove contact"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </Fragment>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddPOC}
                  className="flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  Add another contact
                </Button>
              </div>
            </div>

            {/* Contract Details */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Contract Details</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>
                    Project Type <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={formData.projectType}
                    onValueChange={(value) =>
                      setFormData({ ...formData, projectType: value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select project type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1-month">1 Month</SelectItem>
                      <SelectItem value="3-months">3 Months</SelectItem>
                      <SelectItem value="6-months">6 Months</SelectItem>
                      <SelectItem value="12-months">12 Months</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Billing Cycle Date</Label>
                  <Input
                    value={formData.billingCycle}
                    onChange={(e) =>
                      setFormData({ ...formData, billingCycle: e.target.value })
                    }
                    placeholder="e.g., 1st, 15th, 20th"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-monthlyVideoTarget">Videos per month</Label>
                  <Input
                    id="edit-monthlyVideoTarget"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={formData.monthlyVideoTarget}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        monthlyVideoTarget: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>
                    Onboarding Date <span className="text-destructive">*</span>
                  </Label>
                  <DatePicker
                    date={formData.onboardingDate ?? undefined}
                    onDateChange={(date) =>
                      setFormData({
                        ...formData,
                        onboardingDate: date ?? null,
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
