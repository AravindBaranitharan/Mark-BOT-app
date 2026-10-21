"use client";

import { Fragment, useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DatePicker } from "@/components/ui/date-picker";
import { toLocalISOString } from "@/lib/utils";

interface Team {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
}

interface AddClientDialogProps {
  onClientAdded: () => void;
}

type PointOfContact = {
  name: string;
  email: string;
  phone: string;
  designation: string;
};

const emptyFormState = {
  name: "",
  email: "",
  company: "",
  phone: "",
  address: "",
  niche: "",
  teamId: "",
  projectType: "",
  billingCycle: "",
  monthlyVideoTarget: "15",
  onboardingDate: null as Date | null,
};

const emptyPointOfContact: PointOfContact = {
  name: "",
  email: "",
  phone: "",
  designation: "",
};

export function AddClientDialog({ onClientAdded }: AddClientDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loadingTeams, setLoadingTeams] = useState(false);

  const [formData, setFormData] = useState(emptyFormState);
  const [pointsOfContact, setPointsOfContact] = useState<PointOfContact[]>([
    { ...emptyPointOfContact },
  ]);

  // Fetch teams when dialog opens
  useEffect(() => {
    if (open) {
      fetchTeams();
    }
  }, [open]);

  const fetchTeams = async () => {
    try {
      setLoadingTeams(true);
      const response = await fetch("/api/teams");
      if (response.ok) {
        const result = await response.json();
        setTeams(result.data || []);
      } else {
        const errorData = await response.json();
        logger.error("Failed to fetch teams:", errorData);
        toast.error(errorData.error || "Failed to fetch teams");
      }
    } catch (error) {
      logger.error("Error fetching teams:", error);
      toast.error("Failed to fetch teams");
    } finally {
      setLoadingTeams(false);
    }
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
    setPointsOfContact((prev) => [...prev, { ...emptyPointOfContact }]);
  };

  const handleRemovePOC = (index: number) => {
    setPointsOfContact((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name || !formData.email || !formData.niche) {
      toast.error("Please provide the required client details.");
      return;
    }

    if (!formData.projectType || !formData.onboardingDate) {
      toast.error("Please provide the project type and onboarding date.");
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

      const response = await fetch("/api/clients", {
        method: "POST",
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
          teamId: formData.teamId || null,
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

      if (response.ok) {
        toast.success("Client added successfully!");
        onClientAdded();
        setOpen(false);
        // Reset form
        setFormData(emptyFormState);
        setPointsOfContact([{ ...emptyPointOfContact }]);
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || "Failed to add client");
      }
    } catch (error) {
      logger.error("Failed to add client:", error);
      toast.error("Failed to add client");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Add Client
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[780px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Client</DialogTitle>
          <DialogDescription>
            Enter the client details to add them to your system.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-gray-900">
              Basic Information
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Client Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="Enter client name"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">
                  Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="email"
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
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={formData.company}
                  onChange={(e) =>
                    setFormData({ ...formData, company: e.target.value })
                  }
                  placeholder="Company name (optional)"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">
                  Phone Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="phone"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  placeholder="+91 98765 43210"
                  required
                />
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="address">Address</Label>
                <Textarea
                  id="address"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                  placeholder="Street, city, state, country"
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="niche">
                  Niche <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="niche"
                  value={formData.niche}
                  onChange={(e) =>
                    setFormData({ ...formData, niche: e.target.value })
                  }
                  placeholder="e.g., Tech, Finance, Healthcare"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="team">Assign to Team (Optional)</Label>
                <Select
                  value={formData.teamId || "none"}
                  onValueChange={(value) =>
                    setFormData({
                      ...formData,
                      teamId: value === "none" ? "" : value,
                    })
                  }
                  disabled={loadingTeams}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        loadingTeams
                          ? "Loading teams..."
                          : "Select a team (optional)"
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
            <h3 className="text-sm font-semibold text-gray-900">
              Points of Contact
            </h3>
            <div className="space-y-3">
              {pointsOfContact.map((poc, index) => (
                <Fragment key={`poc-${index}`}>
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
                            handlePOCChange(index, "designation", e.target.value)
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
            <h3 className="text-sm font-semibold text-gray-900">
              Contract Details
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="projectType">
                  Project Type <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.projectType}
                  onValueChange={(value) =>
                    setFormData({ ...formData, projectType: value })
                  }
                >
                  <SelectTrigger id="projectType">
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
                <Label htmlFor="billingCycle">Billing Cycle Date</Label>
                <Input
                  id="billingCycle"
                  value={formData.billingCycle}
                  onChange={(e) =>
                    setFormData({ ...formData, billingCycle: e.target.value })
                  }
                  placeholder="e.g., 1st, 15th, 20th"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="monthlyVideoTarget">Videos per month</Label>
                <Input
                  id="monthlyVideoTarget"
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
                <Label htmlFor="onboardingDate">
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

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Adding..." : "Add Client"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
