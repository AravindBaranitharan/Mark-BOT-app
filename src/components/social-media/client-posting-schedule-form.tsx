"use client";

import { useState } from "react";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format } from "date-fns";
import { CalendarIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn, toLocalISOString } from "@/lib/utils";

interface ClientPostingScheduleFormProps {
  clientId: string;
  onSuccess?: () => void;
  existingSchedule?: {
    initialPostingDate: string;
    frequency: string;
    postingTime: string;
    billingDate?: number | null;
  } | null;
}

export function ClientPostingScheduleForm({
  clientId,
  onSuccess,
  existingSchedule,
}: ClientPostingScheduleFormProps) {
  const [loading, setLoading] = useState(false);
  const [initialPostingDate, setInitialPostingDate] = useState<Date | undefined>(
    existingSchedule?.initialPostingDate
      ? new Date(existingSchedule.initialPostingDate)
      : undefined
  );
  const [frequency, setFrequency] = useState<string>(
    existingSchedule?.frequency || ""
  );
  const [postingTime, setPostingTime] = useState<string>(
    existingSchedule?.postingTime || ""
  );
  const [billingDate, setBillingDate] = useState<string>(
    existingSchedule?.billingDate?.toString() || ""
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!initialPostingDate) {
      toast.error("Please select an initial posting date");
      return;
    }

    if (!frequency) {
      toast.error("Please select a posting frequency");
      return;
    }

    if (!postingTime) {
      toast.error("Please enter a posting time");
      return;
    }

    // Validate time format (HH:MM)
    const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
    if (!timeRegex.test(postingTime)) {
      toast.error("Please enter a valid time in HH:MM format (24-hour)");
      return;
    }

    if (billingDate) {
      const billingDay = parseInt(billingDate, 10);
      if (isNaN(billingDay) || billingDay < 1 || billingDay > 31) {
        toast.error("Billing date must be a number between 1 and 31");
        return;
      }
    }

    try {
      setLoading(true);

      const response = await fetch(`/api/clients/${clientId}/posting-schedule`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          initialPostingDate: toLocalISOString(initialPostingDate),
          frequency: frequency === "daily" ? "daily" : "alternate_days",
          postingTime,
          billingDate: billingDate ? parseInt(billingDate, 10) : null,
        }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success("Posting schedule saved successfully");
        onSuccess?.();
      } else {
        toast.error(result.error || "Failed to save posting schedule");
      }
    } catch (error) {
      logger.error("Failed to save posting schedule:", error);
      toast.error("Failed to save posting schedule");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-base sm:text-lg font-semibold">Posting Schedule</h3>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Configure when and how often to post for this client. All fields are required.
        </p>

        {/* Initial Posting Date */}
        <div className="space-y-2">
          <Label htmlFor="initialPostingDate">
            Initial Posting Date <span className="text-destructive">*</span>
          </Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="initialPostingDate"
                variant="outline"
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !initialPostingDate && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {initialPostingDate ? (
                  format(initialPostingDate, "PPP")
                ) : (
                  <span>Pick a date</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={initialPostingDate}
                onSelect={setInitialPostingDate}
                disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>

        {/* Frequency */}
        <div className="space-y-2">
          <Label htmlFor="frequency">
            Posting Frequency <span className="text-destructive">*</span>
          </Label>
          <Select value={frequency} onValueChange={setFrequency}>
            <SelectTrigger id="frequency">
              <SelectValue placeholder="Select frequency" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="alternate_days">Alternate Days</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Posting Time */}
        <div className="space-y-2">
          <Label htmlFor="postingTime">
            Posting Time (24-hour format) <span className="text-destructive">*</span>
          </Label>
          <Input
            id="postingTime"
            type="text"
            placeholder="e.g., 10:00, 14:30"
            value={postingTime}
            onChange={(e) => setPostingTime(e.target.value)}
            maxLength={5}
          />
          <p className="text-xs text-muted-foreground">
            Enter time in HH:MM format (24-hour). Example: 10:00 for 10:00 AM, 14:30 for 2:30 PM
          </p>
        </div>

        {/* Billing Date */}
        <div className="space-y-2">
          <Label htmlFor="billingDate">
            Billing Date (Day of Month) <span className="text-destructive">*</span>
          </Label>
          <Input
            id="billingDate"
            type="number"
            placeholder="e.g., 20 for 20th of each month"
            value={billingDate}
            onChange={(e) => setBillingDate(e.target.value)}
            min={1}
            max={31}
          />
          <p className="text-xs text-muted-foreground">
            Enter a number between 1 and 31 representing the day of month for billing
          </p>
        </div>
      </div>

      <Button type="submit" disabled={loading} className="w-full">
        {loading ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Saving...
          </>
        ) : (
          "Save Schedule"
        )}
      </Button>
    </form>
  );
}

