"use client";

import { useState, useEffect, useMemo } from "react";
import { logger } from "@/lib/logger";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { TEAM_TYPES_LIST } from "@/lib/constants/team-types";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";

const editTeamSchema = z.object({
  name: z.string().min(2, "Team name must be at least 2 characters"),
  description: z.string().optional(),
  teamTypeId: z.string().min(1, "Team type is required"),
  showInSidebar: z.boolean().optional().default(false),
});

interface TeamType {
  id: string;
  name: string;
  color: string;
  icon?: string;
}

interface Team {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
  teamType?: TeamType;
  showInSidebar?: boolean;
  color?: string;
}

interface EditTeamDialogProps {
  team: Team | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTeamUpdated?: () => void;
}

export function EditTeamDialog({
  team,
  open,
  onOpenChange,
  onTeamUpdated,
}: EditTeamDialogProps) {
  const [loading, setLoading] = useState(false);
  const [teamTypes, setTeamTypes] = useState<TeamType[]>([]);

  const form = useForm({
    resolver: zodResolver(editTeamSchema),
    defaultValues: {
      name: "",
      description: "",
      teamTypeId: "",
      showInSidebar: false,
    },
  });

  // Predefined team types - memoized since TEAM_TYPES_LIST is a constant
  const predefinedTypes: TeamType[] = useMemo(() => TEAM_TYPES_LIST.map((type) => ({
    id: type.id,
    name: type.name,
    color: type.color,
    icon: type.icon,
  })), []);

  // Reset form when team changes
  useEffect(() => {
    if (team && open) {
      form.reset({
        name: team.name || "",
        description: team.description || "",
        teamTypeId: team.teamTypeId || "",
        showInSidebar: team.showInSidebar ?? false,
      });
    }
  }, [team, open, form]);

  // Load team types
  useEffect(() => {
    const fetchTeamTypes = async () => {
      try {
        const response = await fetch("/api/team-types");
        const result = await response.json();

        if (result.success) {
          // Combine predefined and custom types
          setTeamTypes([...predefinedTypes, ...result.data]);
        } else {
          // Fallback to predefined types
          setTeamTypes(predefinedTypes);
        }
      } catch (error) {
        logger.error("Failed to fetch team types:", error);
        setTeamTypes(predefinedTypes);
      }
    };

    if (open) {
      fetchTeamTypes();
    }
  }, [open, predefinedTypes]);

  const onSubmit = async (data: z.infer<typeof editTeamSchema>) => {
    if (!team) return;

    // Optimistic update - close dialog and update immediately
    toast.success("Team updated successfully!");
    form.reset();
    onOpenChange(false); // Close dialog optimistically
    onTeamUpdated?.(); // Notify parent to update optimistically

    try {
      setLoading(true);

      const response = await fetch(`/api/teams/${team.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (result.success) {
        // Update with actual server data
        onTeamUpdated?.(); // Full refresh with server data
      } else {
        // Rollback - re-open dialog and show error
        onOpenChange(true); // Re-open dialog on error
        form.reset({
          name: team.name || "",
          description: team.description || "",
          teamTypeId: team.teamTypeId || "",
          showInSidebar: team.showInSidebar ?? false,
        });
        toast.error(result.error || "Failed to update team");
      }
    } catch (error) {
      // Rollback on network error
      onOpenChange(true); // Re-open dialog on error
      form.reset({
        name: team.name || "",
        description: team.description || "",
        teamTypeId: team.teamTypeId || "",
        showInSidebar: team.showInSidebar ?? false,
      });
      logger.error("Update team error:", error);
      toast.error("Failed to update team");
    } finally {
      setLoading(false);
    }
  };

  if (!team) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Edit Team</DialogTitle>
          <DialogDescription>
            Update the team information below. Click update when you're done.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Team Name</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter team name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description (Optional)</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Enter team description" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="teamTypeId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Team Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select team type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {teamTypes.map((type) => {
                        const Icon = getTeamTypeIconComponent(type.icon);
                        return (
                          <SelectItem key={type.id} value={type.id}>
                            <div className="flex items-center space-x-2">
                              <Icon className="h-4 w-4 text-muted-foreground" />
                              <div
                                className="w-3 h-3 rounded-full"
                                style={{ backgroundColor: type.color }}
                              />
                              <span>{type.name}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="showInSidebar"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Show in sidebar</FormLabel>
                    <FormDescription>
                      Toggle to pin or hide this team from the sidebar.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Update Team
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
