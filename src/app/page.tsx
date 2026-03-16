"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { UserRole } from "@prisma/client";

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    // Only redirect if we have a definitive status
    // Use replace instead of push to avoid adding to history
    if (status === "authenticated") {
      const userRole = session?.user?.role as UserRole;
      // Team managers and team members should go to teams, others to dashboard
      if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
        router.replace("/teams");
      } else {
      router.replace("/dashboard");
      }
    } else if (status === "unauthenticated") {
      // Redirect to login without callbackUrl to avoid redirect loops
      router.replace("/auth/login");
    }
  }, [status, session, router]);

  // Show loading state while checking authentication
  if (status === "loading") {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white">
        <div className="animate-spin rounded-full h-32 w-32 border-4 border-gray-200 border-t-primary"></div>
      </div>
    );
  }

  // Show nothing while redirecting
  return null;
}
