"use client";

import { useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ConvertLeadDialogProps {
  leadId: string;
  leadName: string;
  /** Pre-filled from the lead; the person converting can correct them. */
  defaultEmail: string;
  /** Directors / PMs onboard straight into the team flow; sales leaves the team to the PM. */
  isManagement: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConverted: (clientId: string) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

export function ConvertLeadDialog({
  leadId,
  leadName,
  defaultEmail,
  isManagement,
  open,
  onOpenChange,
  onConverted,
}: ConvertLeadDialogProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [niche, setNiche] = useState("");
  const [projectType, setProjectType] = useState("1-month");
  const [onboardingDate, setOnboardingDate] = useState(today());
  const [billingCycle, setBillingCycle] = useState("");
  const [saving, setSaving] = useState(false);

  const handleConvert = async () => {
    if (!projectType || !onboardingDate) {
      toast.error("Project type and onboarding date are required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Left blank, the server falls back to the lead's and its case sheet's details
          email: email.trim() || undefined,
          niche: niche.trim() || undefined,
          projectType,
          onboardingDate,
          billingCycle: billingCycle.trim() || null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.details || json?.error || "Failed to convert the lead");
        return;
      }
      toast.success(`${leadName} is now a client`);
      onConverted(json.data.clientId);
      onOpenChange(false);
    } catch (err) {
      logger.error("Failed to convert lead:", err);
      toast.error("Failed to convert the lead");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Convert to client</DialogTitle>
          <DialogDescription>
            This creates a client for {leadName} and moves the case sheet across.{" "}
            {isManagement
              ? "You can assign a team from the client page afterwards."
              : "The Project Manager is told to assign a team."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="convert-email">
              Client email
            </Label>
            <Input
              id="convert-email"
              type="email"
              value={email}
              placeholder="Taken from the lead or case sheet when blank"
              onChange={(e) => setEmail(e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="convert-niche">
              Niche / industry
            </Label>
            <Input
              id="convert-niche"
              value={niche}
              placeholder="Taken from the case sheet's industry when blank"
              onChange={(e) => setNiche(e.target.value)}
              disabled={saving}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="convert-project-type">
                Project type <span className="text-destructive">*</span>
              </Label>
              <Select value={projectType} onValueChange={setProjectType} disabled={saving}>
                <SelectTrigger id="convert-project-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1-month">1 Month</SelectItem>
                  <SelectItem value="3-months">3 Months</SelectItem>
                  <SelectItem value="6-months">6 Months</SelectItem>
                  <SelectItem value="12-months">12 Months</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="convert-onboarding">
                Onboarding date <span className="text-destructive">*</span>
              </Label>
              <Input
                id="convert-onboarding"
                type="date"
                value={onboardingDate}
                onChange={(e) => setOnboardingDate(e.target.value)}
                disabled={saving}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="convert-billing">Billing cycle date</Label>
            <Input
              id="convert-billing"
              value={billingCycle}
              placeholder="e.g. 1st, 20th"
              onChange={(e) => setBillingCycle(e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleConvert} disabled={saving}>
            {saving ? "Converting..." : "Convert to client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
