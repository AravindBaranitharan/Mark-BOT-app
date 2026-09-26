"use client";

import { useSession, signOut } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useRouter } from "next/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { User, Settings, LogOut, Shield } from "lucide-react";

export function UserMenu() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const handleSignOut = async () => {
    try {
      // Use router to navigate after logout to avoid redirect issues
      await signOut({
        callbackUrl: "/auth/login",
        redirect: false, // Don't let NextAuth handle redirect, we'll do it manually
      });
      // Manually redirect to login page
      router.push("/auth/login");
      router.refresh(); // Refresh to clear any cached session data
    } catch (error) {
      logger.error("Error during logout:", error);
      // Fallback: redirect to login page even if signOut fails
      router.push("/auth/login");
    }
  };

  const getRoleColor = (role: string) => {
    // Use primary for all roles to maintain consistency
    return "bg-primary text-primary-foreground";
  };

  const getRoleLabel = (role: string) => {
    switch (role) {
      case "DIRECTOR":
        return "Director";
      case "PROJECT_MANAGER":
        return "Project Manager";
      case "TEAM_MANAGER":
        return "Team Manager";
      case "TEAM_MEMBER":
        return "Team Member";
      case "ACCOUNTANT":
        return "Accountant";
      case "CLIENT":
        return "Client";
      default:
        return "User";
    }
  };

  // Avoid flashing Sign In while the session is still loading
  if (status === "loading") return null;

  // Accounts are created by the team, so there is no public sign-up
  if (!session?.user) {
    return (
      <div className="flex items-center space-x-2">
        <Button variant="outline" asChild>
          <a href="/auth/login">Sign In</a>
        </Button>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="relative h-10 w-10 rounded-full hover:bg-muted transition-colors"
        >
          <Avatar className="h-10 w-10 border-2 border-border">
            <AvatarImage
              src={session.user.avatar || ""}
              alt={session.user.name || ""}
            />
            <AvatarFallback className="bg-primary text-primary-foreground font-semibold">
              {session.user.name?.charAt(0).toUpperCase() ||
                session.user.email?.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-56"
        align="start"
        side="top"
        sideOffset={8}
        forceMount
      >
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none">
              {session.user.name}
            </p>
            <p className="text-xs leading-none text-muted-foreground">
              {session.user.email}
            </p>
            <Badge
              className={`w-fit text-xs ${getRoleColor(session.user.role)}`}
            >
              <Shield className="w-3 h-3 mr-1" />
              {getRoleLabel(session.user.role)}
            </Badge>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() =>
            router.push(
              session.user.role === "CLIENT" ? "/client-portal/profile" : "/settings",
            )
          }
        >
          <User className="mr-2 h-4 w-4" />
          <span>Profile</span>
        </DropdownMenuItem>
        {session.user.role !== "CLIENT" && (
          <DropdownMenuItem onClick={() => router.push("/settings")}>
            <Settings className="mr-2 h-4 w-4" />
            <span>Settings</span>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut}>
          <LogOut className="mr-2 h-4 w-4" />
          <span>Log out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
