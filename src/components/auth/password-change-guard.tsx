"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ForcePasswordChangeDialog } from "./force-password-change-dialog";

interface PasswordChangeGuardProps {
  children: React.ReactNode;
}

export function PasswordChangeGuard({ children }: PasswordChangeGuardProps) {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [showDialog, setShowDialog] = useState(false);

  // Check if user needs to change password
  const requiresPasswordChange =
    session?.user && "requirePasswordChange" in session.user
      ? ((session.user as { requirePasswordChange?: boolean })
          .requirePasswordChange === true)
      : false;

  useEffect(() => {
    setShowDialog(requiresPasswordChange);
  }, [requiresPasswordChange]);

  const handlePasswordChanged = async () => {
    // Immediately close the dialog
    setShowDialog(false);

    // Update the session to reflect the password change
    await update();

    // Refresh the page to reload with updated session
    router.refresh();
  };

  return (
    <>
      {children}
      <ForcePasswordChangeDialog
        open={showDialog}
        onPasswordChanged={handlePasswordChanged}
      />
    </>
  );
}
