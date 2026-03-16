"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Copy, Mail, KeyRound } from "lucide-react";
import { toast } from "sonner";

interface AccountSuccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  tempPassword: string;
  isReset?: boolean;
}

export function AccountSuccessDialog({
  open,
  onOpenChange,
  email,
  tempPassword,
  isReset = false,
}: AccountSuccessDialogProps) {
  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  const copyAllCredentials = () => {
    const credentials = `Email: ${email}\nTemporary Password: ${tempPassword}`;
    navigator.clipboard.writeText(credentials);
    toast.success("Credentials copied to clipboard");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <div className="flex flex-col items-center justify-center space-y-4 py-4">
            {/* Success Animation */}
            <div className="relative">
              <div className="absolute inset-0 animate-ping">
                <CheckCircle2 className="h-16 w-16 text-green-500 opacity-75" />
              </div>
              <CheckCircle2 className="h-16 w-16 text-green-500 relative z-10" />
            </div>

            <DialogTitle className="text-2xl font-bold text-center">
              {isReset
                ? "Password Reset Successful!"
                : "Account Created Successfully!"}
            </DialogTitle>
            <DialogDescription className="text-center text-gray-600">
              {isReset
                ? "A new temporary password has been generated for the user."
                : "User account has been created with a temporary password."}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Email */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
              <Mail className="h-4 w-4" />
              Email Address
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-4 py-3 bg-gray-50 rounded-lg border border-gray-200">
                <p className="text-sm font-mono text-gray-900">{email}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => copyToClipboard(email, "Email")}
                className="h-11 w-11"
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Temporary Password */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
              <KeyRound className="h-4 w-4" />
              Temporary Password
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-4 py-3 bg-amber-50 rounded-lg border border-amber-200">
                <p className="text-sm font-mono text-amber-900 font-semibold">
                  {tempPassword}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => copyToClipboard(tempPassword, "Password")}
                className="h-11 w-11"
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Warning Message */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-4">
            <p className="text-sm text-blue-900">
              <strong>Important:</strong> The user will be required to change
              this password upon first login. Make sure to share these
              credentials securely.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 mt-6">
            <Button
              type="button"
              variant="outline"
              onClick={copyAllCredentials}
              className="flex-1"
            >
              <Copy className="h-4 w-4 mr-2" />
              Copy All
            </Button>
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              className="flex-1"
            >
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
