"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format, startOfMonth, subMonths, parse } from "date-fns";
import { useCallback } from "react";
import { Loader2, Calendar as CalendarIcon } from "lucide-react";
import { toast } from "sonner";
import { nextFreeSequenceNumber } from "@/lib/clients/monthly-target";

interface AssignPostingDateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  selectedDate: Date; // The date clicked on the calendar
  onSuccess?: () => void;
}

export function AssignPostingDateDialog({
  open,
  onOpenChange,
  clientId,
  selectedDate,
  onSuccess,
}: AssignPostingDateDialogProps) {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [reelCount, setReelCount] = useState<number>(0);
  const [postingDateCount, setPostingDateCount] = useState<number>(0);
  const [nextSequenceNumber, setNextSequenceNumber] = useState<number | null>(null);
  // Monthly reel cap for this client (server sends it; 15 until loaded)
  const [totalCapacity, setTotalCapacity] = useState<number>(15);
  const [loadingCount, setLoadingCount] = useState(false);

  // Generate month options: current month + previous 2 months
  const getMonthOptions = () => {
    const now = new Date();
    const months: Array<{ value: string; label: string }> = [];
    
    // Current month
    months.push({
      value: format(startOfMonth(now), "yyyy-MM"),
      label: format(startOfMonth(now), "MMMM yyyy"),
    });
    
    // Previous 2 months
    for (let i = 1; i <= 2; i++) {
      const month = subMonths(now, i);
      months.push({
        value: format(startOfMonth(month), "yyyy-MM"),
        label: format(startOfMonth(month), "MMMM yyyy"),
      });
    }
    
    return months;
  };

  const monthOptions = getMonthOptions();

  // Set default month to current month when dialog opens
  useEffect(() => {
    if (open) {
      const currentMonth = format(startOfMonth(new Date()), "yyyy-MM");
      setSelectedMonth(currentMonth);
    }
  }, [open]);

  // Fetch reel count for selected month - use counter API for accurate, atomic count
  const fetchReelCount = useCallback(async () => {
    if (!selectedMonth || !clientId) return;
    
    try {
      setLoadingCount(true);
      // Use dedicated counter API for accurate count
      const response = await fetch(
        `/api/clients/${clientId}/posting-records/counter?videoMonth=${selectedMonth}`
      );
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          const { activeCount, nextSequenceNumber, usedNumbers, totalCapacity } = result.data;
          
          // Show active count (posting_date records only)
          setReelCount(activeCount);
          setPostingDateCount(activeCount);
          setNextSequenceNumber(nextSequenceNumber);
          if (typeof totalCapacity === "number" && totalCapacity > 0) {
            setTotalCapacity(totalCapacity);
          }
        }
      } else {
        // Fallback to old method if counter API fails
        const fallbackResponse = await fetch(
          `/api/clients/${clientId}/posting-records?all=true`
        );
        if (fallbackResponse.ok) {
          const fallbackResult = await fallbackResponse.json();
          if (fallbackResult.success) {
            const allRecords = fallbackResult.data || [];
            const recordsForVideoMonth = allRecords.filter(
              (r: any) => r.videoMonth === selectedMonth && r.status === "posting_date"
            );
            
            const postingDateOnlyCount = recordsForVideoMonth.length;
            const usedNumbers = recordsForVideoMonth
              .filter((r: any) => r.reelSequenceNumber !== null && r.reelSequenceNumber !== undefined)
              .map((r: any) => r.reelSequenceNumber)
              .sort((a: number, b: number) => a - b);
            
            // The cap is enforced by the server; here just find the first free number
            const nextSeq = nextFreeSequenceNumber(usedNumbers, usedNumbers.length + 1);
            
            setReelCount(postingDateOnlyCount);
            setPostingDateCount(postingDateOnlyCount);
            setNextSequenceNumber(nextSeq);
          }
        }
      }
    } catch (error) {
      logger.error("Failed to fetch reel count:", error);
    } finally {
      setLoadingCount(false);
    }
  }, [selectedMonth, clientId]);

  useEffect(() => {
    if (open && selectedMonth) {
      fetchReelCount();
    }
  }, [open, selectedMonth, fetchReelCount]);

  const handleAssign = async () => {
    if (!selectedMonth) {
      toast.error("Please select a month");
      return;
    }

    setLoading(true);

    try {
      // Create or update posting record with posting_date status
      const response = await fetch(
        `/api/clients/${clientId}/posting-records/assign-date`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            scheduledDate: format(selectedDate, "yyyy-MM-dd"),
            videoMonth: selectedMonth,
          }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success(`Posting date assigned successfully (Count: ${result.data?.reelSequenceNumber || nextSequenceNumber})`);
        // Notify parent to refresh calendar and table
        onSuccess?.();
        // Close the dialog after successful assignment
        onOpenChange(false);
      } else {
        toast.error(result.error || "Failed to assign posting date");
      }
    } catch (error) {
      logger.error("Failed to assign posting date:", error);
      toast.error("Failed to assign posting date");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Assign Posting Date</DialogTitle>
          <DialogDescription>
            Assign a posting date for {format(selectedDate, "MMMM d, yyyy")}. Select which month's videos this post belongs to.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Video Month (Billing Cycle)</Label>
            <Select
              value={selectedMonth}
              onValueChange={setSelectedMonth}
              disabled={loading}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select month" />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((month) => (
                  <SelectItem key={month.value} value={month.value}>
                    {month.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Select which month's videos are being posted (for billing cycle tracking)
            </p>
          </div>

          <div className="space-y-2">
            <Label>Reel Count for {selectedMonth ? format(parse(selectedMonth + "-01", "yyyy-MM-dd", new Date()), "MMMM yyyy") : "Selected Month"}</Label>
            <div className="flex items-center gap-2">
              {loadingCount ? (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              ) : (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-bold">{reelCount}</span>
                    <span className="text-sm text-muted-foreground">/ {totalCapacity} reels</span>
                  </div>
                  {nextSequenceNumber !== null && (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-primary">
                        This reel will be assigned count: <span className="text-lg font-bold">{nextSequenceNumber}</span>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Number of reels assigned for posting in this month. Each reel gets a unique sequential number (1-{totalCapacity}).
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => {
                setSelectedMonth("");
                onOpenChange(false);
              }}
              disabled={loading}
            >
              Close
            </Button>
            <Button
              onClick={handleAssign}
              disabled={loading || !selectedMonth || postingDateCount >= totalCapacity || nextSequenceNumber === null}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Assigning...
                </>
              ) : (
                <>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  Assign Date
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
