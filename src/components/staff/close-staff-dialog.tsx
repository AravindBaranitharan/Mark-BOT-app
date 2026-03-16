"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format } from "date-fns";
import { CalendarIcon, User, Mail, Phone, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";

interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: string;
  position?: string;
  phone?: string;
  hireDate?: string;
  salary?: string;
  skills?: string[];
  team?: string;
  teamId?: string;
  avatar?: string;
  isActive: boolean;
}

interface CloseStaffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staffMember: StaffMember | null;
  onClose: () => void;
}

export function CloseStaffDialog({
  open,
  onOpenChange,
  staffMember,
  onClose,
}: CloseStaffDialogProps) {
  const [terminationType, setTerminationType] = useState<"FIRED" | "RESIGNED" | "">("");
  const [lastDate, setLastDate] = useState<Date | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  if (!staffMember) return null;

  const handleSubmit = async () => {
    if (!terminationType || !lastDate) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/staff/${staffMember.id}/close`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          terminationType,
          lastDate: lastDate.toISOString(),
        }),
      });

      const json = await response.json();
      if (json.success) {
        toast.success("Staff member closed successfully");
        onClose();
        onOpenChange(false);
        // Reset form
        setTerminationType("");
        setLastDate(undefined);
      } else {
        throw new Error(json.error || "Failed to close staff member");
      }
    } catch (error: any) {
      logger.error("Failed to close staff member:", error);
      toast.error(error.message || "Failed to close staff member");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Close Staff Member</DialogTitle>
          <DialogDescription>
            Mark this staff member as terminated or resigned and set their last date.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Staff Details */}
          <div className="space-y-4 border rounded-lg p-4">
            <h3 className="font-semibold text-sm">Staff Details</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Name</p>
                  <p className="font-medium">{staffMember.name}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="font-medium truncate">{staffMember.email}</p>
                </div>
              </div>
              {staffMember.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Phone</p>
                    <p className="font-medium">{staffMember.phone}</p>
                  </div>
                </div>
              )}
              {staffMember.position && (
                <div className="flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Position</p>
                    <p className="font-medium">{staffMember.position}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Termination Type */}
          <div className="space-y-2">
            <Label htmlFor="termination-type">Termination Type</Label>
            <Select
              value={terminationType}
              onValueChange={(value) => setTerminationType(value as "FIRED" | "RESIGNED")}
            >
              <SelectTrigger id="termination-type">
                <SelectValue placeholder="Select termination type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FIRED">Fired</SelectItem>
                <SelectItem value="RESIGNED">Resigned</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Last Date */}
          <div className="space-y-2">
            <Label>Last Date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !lastDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {lastDate ? format(lastDate, "PPP") : "Select date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={lastDate}
                  onSelect={setLastDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              setTerminationType("");
              setLastDate(undefined);
            }}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!terminationType || !lastDate || loading}
          >
            {loading ? "Submitting..." : "Submit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

