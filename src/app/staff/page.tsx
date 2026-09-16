"use client";

import { useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  User,
  Mail,
  Phone,
  Calendar,
  Shield,
  Users,
  Search,
  UserCheck,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { StaffSkeleton } from "@/components/layout/skeletons";
import { AddTeamMemberDialog } from "@/components/staff/add-team-member-dialog";
import { EditTeamMemberDialog } from "@/components/staff/edit-team-member-dialog";
import { AssignTeamDialog } from "@/components/staff/assign-team-dialog";
import { AccountSuccessDialog } from "@/components/staff/account-success-dialog";
import { CloseStaffDialog } from "@/components/staff/close-staff-dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  UserPlus,
  KeyRound,
  UserMinus,
  Trash2,
  MoreVertical,
  Edit,
  Users as UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";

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
  password?: string;
  requirePasswordChange?: boolean;
  createdAt: string;
  updatedAt: string;
  lastDate?: string;
  terminationType?: "FIRED" | "RESIGNED";
}

const getTeamColor = (teamName?: string) => {
  if (!teamName) return "bg-gray-100 text-gray-800";
  return "bg-primary text-primary-foreground";
};

export default function StaffPage() {
  const pathname = usePathname();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  // Account management states
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [successCredentials, setSuccessCredentials] = useState({
    email: "",
    tempPassword: "",
  });
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showDeactivateDialog, setShowDeactivateDialog] = useState(false);
  const [showAssignTeamDialog, setShowAssignTeamDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showCloseStaffDialog, setShowCloseStaffDialog] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedMember, setSelectedMember] = useState<StaffMember | null>(
    null
  );
  const [actionLoading, setActionLoading] = useState(false);

  const { data: session } = useSession();
  const userRole = session?.user?.role || "";
  // Mirror the server-side ACTION_PERMISSIONS checks (src/lib/rbac/config.ts)
  // so these buttons aren't shown for a role whose request would 403 (FRONT-02).
  const canUpdateStaff = ["DIRECTOR", "TEAM_MANAGER"].includes(userRole); // Assign Team / Edit User -> PUT /api/staff/[id] (UPDATE_STAFF)
  const canCloseStaff = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole); // CLOSE_STAFF
  const canDeleteStaff = userRole === "DIRECTOR"; // DELETE_STAFF

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  const fetchStaff = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/staff");
      const result = await response.json();

      if (result.success) {
        setStaff(result.data);
      } else {
        logger.error("Failed to fetch staff:", result.error);
      }
    } catch (error) {
      logger.error("Error fetching staff:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user?.id) {
      fetchStaff();
    } else if (session === null) {
      // Session is not available yet, keep loading
      setLoading(true);
    }
  }, [session, pathname, fetchStaff]);

  // Real-time: staff list changes (add/update/deactivate/close) from other tabs or users
  useAblyChannel(
    session?.user?.id ? "staff:list" : "",
    useCallback(() => {
      fetchStaff();
    }, [fetchStaff]),
  );

  const handleMemberAdded = (newMember: StaffMember) => {
    setStaff([...staff, newMember]);
  };

  const handleMemberUpdated = (updatedMember: StaffMember) => {
    setStaff(
      staff.map((member) =>
        member.id === updatedMember.id ? updatedMember : member
      )
    );
  };

  // Account management functions
  const handleCreateAccount = async (memberId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/staff/${memberId}/create-account`, {
        method: "POST",
      });
      const result = await response.json();

      if (result.success) {
        setSuccessCredentials({
          email: result.data.email,
          tempPassword: result.data.tempPassword,
        });
        setIsResetPassword(false);
        setShowSuccessDialog(true);
        // Refresh staff list
        fetchStaff();
      } else {
        toast.error(result.error || "Failed to create account");
      }
    } catch (error) {
      logger.error("Error creating account:", error);
      toast.error("Failed to create account");
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPassword = async (memberId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/staff/${memberId}/reset-password`, {
        method: "POST",
      });
      const result = await response.json();

      if (result.success) {
        setSuccessCredentials({
          email: result.data.email,
          tempPassword: result.data.tempPassword,
        });
        setIsResetPassword(true);
        setShowSuccessDialog(true);
        toast.success("Password reset successfully");
      } else {
        toast.error(result.error || "Failed to reset password");
      }
    } catch (error) {
      logger.error("Error resetting password:", error);
      toast.error("Failed to reset password");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeactivateAccount = async () => {
    if (!selectedMemberId) return;

    setActionLoading(true);
    try {
      const response = await fetch(
        `/api/staff/${selectedMemberId}/deactivate`,
        {
          method: "POST",
        }
      );
      const result = await response.json();

      if (result.success) {
        toast.success("Account deactivated successfully");
        setShowDeactivateDialog(false);
        // Refresh staff list
        fetchStaff();
      } else {
        toast.error(result.error || "Failed to deactivate account");
      }
    } catch (error) {
      logger.error("Error deactivating account:", error);
      toast.error("Failed to deactivate account");
    } finally {
      setActionLoading(false);
      setSelectedMemberId(null);
    }
  };

  const handleReactivateAccount = async (memberId: string) => {
    setActionLoading(true);
    try {
      const response = await fetch(`/api/staff/${memberId}/reactivate`, {
        method: "POST",
      });
      const result = await response.json();

      if (result.success) {
        toast.success("Account reactivated successfully");
        // Refresh staff list
        fetchStaff();
      } else {
        toast.error(result.error || "Failed to reactivate account");
      }
    } catch (error) {
      logger.error("Error reactivating account:", error);
      toast.error("Failed to reactivate account");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!selectedMemberId) return;

    setActionLoading(true);
    try {
      const response = await fetch(`/api/staff/${selectedMemberId}`, {
        method: "DELETE",
      });
      const result = await response.json();

      if (result.success) {
        toast.success("Staff member deleted successfully");
        setShowDeleteDialog(false);
        // Refresh staff list
        fetchStaff();
      } else {
        toast.error(result.error || "Failed to delete staff member");
      }
    } catch (error) {
      logger.error("Error deleting staff member:", error);
      toast.error("Failed to delete staff member");
    } finally {
      setActionLoading(false);
      setSelectedMemberId(null);
    }
  };

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const filteredStaff = staff.filter((member) => {
    if (!normalizedQuery) return true;
    const fields = [
      member.name,
      member.email,
      member.position,
      member.role,
      member.team,
    ];
    return fields.some((field) =>
      field?.toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <DashboardLayout loading={loading} skeleton={<StaffSkeleton />}>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between mb-6 sm:mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white">Staff</h1>
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
            Manage your team members and their information
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:items-center">
          <div className="relative w-full md:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by name, email, role, or team..."
              className="pl-9"
            />
          </div>
          <AddTeamMemberDialog onMemberAdded={handleMemberAdded} />
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
        <Card className="py-3">
          <CardContent className="p-3">
            <div className="flex items-center gap-2 sm:gap-4">
              <Users className="h-6 w-6 sm:h-8 sm:w-8 text-primary flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400">Total Staff</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
                  {staff.length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="p-3">
            <div className="flex items-center gap-2 sm:gap-4">
              <UserCheck className="h-6 w-6 sm:h-8 sm:w-8 text-primary flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400">
                  Active Users
                </p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
                  {staff.filter((m) => m.isActive !== false).length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="py-3">
          <CardContent className="p-3">
            <div className="flex items-center gap-2 sm:gap-4">
              <Shield className="h-6 w-6 sm:h-8 sm:w-8 text-primary flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400">Teams Count</p>
                <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
                  {new Set(staff.map((m) => m.team).filter(Boolean)).size}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Staff Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
        {filteredStaff.map((member) => (
          <Card
            key={member.id}
            className="hover:shadow-lg transition-shadow flex flex-col overflow-hidden"
          >
            <CardHeader className="pb-3 relative pr-10">
              <div className="flex items-start gap-3">
                <Avatar className="h-12 w-12 flex-shrink-0">
                  <AvatarImage src={member.avatar || undefined} />
                  <AvatarFallback className="bg-primary text-primary-foreground">
                    {member.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <CardTitle
                        className="text-base sm:text-lg break-words leading-tight"
                        title={member.name}
                      >
                        {member.name}
                      </CardTitle>
                      <CardDescription
                        className="text-xs sm:text-sm break-words leading-tight mt-1"
                        title={member.position || member.role}
                      >
                        {member.position || member.role}
                      </CardDescription>
                    </div>
                    {member.terminationType && member.lastDate && (
                      <div className="flex flex-col items-end gap-1 flex-shrink-0">
                        <Badge
                          variant="outline"
                          className="text-xs bg-orange-50 text-orange-700 border-orange-200"
                        >
                          {member.terminationType === "FIRED"
                            ? "Terminated"
                            : "Resigned"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(member.lastDate), "MMM d, yyyy")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="absolute top-4 right-4 flex-shrink-0 z-10">
                {(canUpdateStaff || canCloseStaff || canDeleteStaff) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={actionLoading}
                      className="flex-shrink-0 h-8 w-8"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {canUpdateStaff && (
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedMemberId(member.id);
                        setShowAssignTeamDialog(true);
                      }}
                    >
                      <UsersIcon className="h-4 w-4 mr-1" />
                      Assign Team
                    </DropdownMenuItem>
                    )}
                    {canUpdateStaff && (
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedMember(member);
                        setShowEditDialog(true);
                      }}
                    >
                      <Edit className="h-4 w-4 mr-2" />
                      Edit User
                    </DropdownMenuItem>
                    )}
                    {(canCloseStaff || canDeleteStaff) && <DropdownMenuSeparator />}
                    {canCloseStaff && (
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedMember(member);
                        setShowCloseStaffDialog(true);
                      }}
                      className="text-orange-600 focus:text-orange-600"
                    >
                      <UserMinus className="h-4 w-4 mr-2" />
                      Close Staff
                    </DropdownMenuItem>
                    )}
                    {canDeleteStaff && (
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedMemberId(member.id);
                        setShowDeleteDialog(true);
                      }}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete Staff
                    </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                )}
              </div>
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden">
              <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm text-gray-600 dark:text-gray-400">
                <div className="min-w-0 overflow-hidden">
                  <p className="text-xs sm:text-sm font-medium text-gray-800 dark:text-gray-200 mb-1">Email</p>
                  <p className="truncate text-xs" title={member.email}>
                    {member.email}
                  </p>
                </div>
                <div className="min-w-0 overflow-hidden">
                  <p className="font-medium text-gray-800 mb-1">Phone</p>
                  <p
                    className="truncate text-xs"
                    title={member.phone || "Not provided"}
                  >
                    {member.phone || "Not provided"}
                  </p>
                </div>
                <div className="min-w-0 overflow-hidden">
                  <p className="font-medium text-gray-800 mb-1">Hire Date</p>
                  <p className="truncate text-xs">
                    {member.hireDate
                      ? new Date(member.hireDate).toLocaleDateString()
                      : "Not specified"}
                  </p>
                </div>
                <div className="col-span-2 space-y-2 min-w-0">
                  <p className="font-medium text-gray-800 mb-1">
                    Role &amp; Team
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Badge
                      variant="outline"
                      className="text-xs break-words max-w-full"
                    >
                      {member.role}
                    </Badge>
                    {member.position && (
                      <Badge
                        variant="secondary"
                        className="text-xs break-words max-w-full"
                      >
                        {member.position}
                      </Badge>
                    )}
                    {member.team && (
                      <Badge
                        className={`${getTeamColor(
                          member.team
                        )} text-xs break-words max-w-full`}
                        variant="secondary"
                      >
                        {member.team}
                      </Badge>
                    )}
                    {!member.isActive && member.password && (
                      <Badge variant="destructive" className="text-xs">
                        Deactivated
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 min-w-0">
                <p className="text-sm font-medium text-gray-700 mb-2">
                  Skills:
                </p>
                <div className="flex flex-wrap gap-1">
                  {(member.skills || []).map((skill, index) => (
                    <Badge
                      key={index}
                      variant="outline"
                      className="text-xs break-words max-w-full"
                    >
                      {skill}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="pt-4 flex gap-2 border-t mt-4">
                {!member.password ? (
                  <Button
                    onClick={() => handleCreateAccount(member.id)}
                    className="w-full"
                    size="sm"
                    disabled={actionLoading}
                  >
                    <UserPlus className="h-3 w-3 mr-1" />
                    Create Account
                  </Button>
                ) : !member.isActive ? (
                  <Button
                    onClick={() => handleReactivateAccount(member.id)}
                    variant="outline"
                    className="w-full"
                    size="sm"
                    disabled={actionLoading}
                  >
                    <UserPlus className="h-3 w-3 mr-1" />
                    Reactivate Account
                  </Button>
                ) : (
                  <>
                    <Button
                      onClick={() => {
                        setSelectedMemberId(member.id);
                        setShowDeactivateDialog(true);
                      }}
                      variant="outline"
                      className="flex-1"
                      size="sm"
                      disabled={actionLoading}
                    >
                      <UserMinus className="h-3 w-3 mr-1" />
                      Deactivate
                    </Button>
                    <Button
                      onClick={() => handleResetPassword(member.id)}
                      variant="outline"
                      className="flex-1"
                      size="sm"
                      disabled={actionLoading}
                    >
                      <KeyRound className="h-3 w-3 mr-1" />
                      Reset
                    </Button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      {filteredStaff.length === 0 && staff.length > 0 && (
        <div className="mt-10 rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          No staff members match “{searchTerm}”.
        </div>
      )}

      {staff.length === 0 && (
        <div className="text-center py-12">
          <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">
            No staff members found
          </h3>
          <p className="text-gray-600">
            Get started by adding your first team member.
          </p>
        </div>
      )}

      {/* Success Dialog for Account Creation/Password Reset */}
      <AccountSuccessDialog
        open={showSuccessDialog}
        onOpenChange={setShowSuccessDialog}
        email={successCredentials.email}
        tempPassword={successCredentials.tempPassword}
        isReset={isResetPassword}
      />

      {/* Edit User Dialog */}
      {selectedMember && (
        <EditTeamMemberDialog
          member={selectedMember}
          onMemberUpdated={handleMemberUpdated}
          open={showEditDialog}
          onOpenChange={setShowEditDialog}
        />
      )}

      {/* Assign Team Dialog */}
      <AssignTeamDialog
        open={showAssignTeamDialog}
        onOpenChange={setShowAssignTeamDialog}
        memberId={selectedMemberId}
        currentTeam={staff.find((m) => m.id === selectedMemberId)?.team}
        onTeamAssigned={fetchStaff}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Staff Member?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the
              staff member from the system.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteMember}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {actionLoading ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Close Staff Dialog */}
      {selectedMember && (
        <CloseStaffDialog
          open={showCloseStaffDialog}
          onOpenChange={setShowCloseStaffDialog}
          staffMember={selectedMember}
          onClose={() => {
            fetchStaff();
            setSelectedMember(null);
          }}
        />
      )}

      {/* Deactivate Confirmation Dialog */}
      <AlertDialog
        open={showDeactivateDialog}
        onOpenChange={setShowDeactivateDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate User Account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will deactivate the user&apos;s account and prevent them from
              logging in. You can reactivate the account later if needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeactivateAccount}>
              {actionLoading ? "Deactivating..." : "Deactivate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
