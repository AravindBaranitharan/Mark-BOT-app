"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { logger } from "@/lib/logger";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Plus, Loader2 } from "lucide-react";
import { createTeamSchema } from "@/lib/validations";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { TEAM_TYPES_LIST } from "@/lib/constants/team-types";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";

interface TeamType {
  id: string;
  name: string;
  description?: string;
  color: string;
  icon?: string;
}

interface CreateTeamDialogProps {
  onTeamCreated?: () => void;
  trigger?: React.ReactNode;
}

export function CreateTeamDialog({
  onTeamCreated,
  trigger,
}: CreateTeamDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [teamTypes, setTeamTypes] = useState<TeamType[]>([]);
  const [loadingTypes, setLoadingTypes] = useState(false);

  const form = useForm({
    resolver: zodResolver(createTeamSchema),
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

  const fetchTeamTypes = useCallback(async () => {
    try {
      setLoadingTypes(true);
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
    } finally {
      setLoadingTypes(false);
    }
  }, [predefinedTypes]);

  useEffect(() => {
    fetchTeamTypes();
  }, [fetchTeamTypes]);

  const handleTeamTypeCreated = (newTeamType: TeamType) => {
    setTeamTypes((prev) => [...prev, newTeamType]);
  };

  const onSubmit = async (data: any) => {
    try {
      setLoading(true);

      const response = await fetch("/api/teams", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await response.json();

      if (result.success) {
        toast.success("Team created successfully!");
        form.reset();
        setOpen(false);
        onTeamCreated?.();
      } else {
        toast.error(result.error || "Failed to create team");
      }
    } catch (error) {
      logger.error("Create team error:", error);
      toast.error("Failed to create team");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            Create Team
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px] max-h-[85vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Create New Team</DialogTitle>
          <DialogDescription>
            Create a new team to organize your team members and manage projects.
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
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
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
                      <SelectItem value="create-new">
                        <div className="flex items-center space-x-2 text-muted-foreground">
                          <Plus className="h-4 w-4" />
                          <span>Create new team type</span>
                        </div>
                      </SelectItem>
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
                      Enable this to pin the team in the sidebar navigation.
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

            <DialogFooter className="flex-col sm:flex-row gap-2">
              <div className="ml-auto flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={loading}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={loading || loadingTypes}>
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creating...</span>
                    </span>
                  ) : (
                    "Create Team"
                  )}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
