"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle, Copy, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

interface ClientAccountSuccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountData: {
    id: string;
    email: string;
    clientName: string;
    tempPassword?: string;
  } | null;
}

export function ClientAccountSuccessDialog({
  open,
  onOpenChange,
  accountData,
}: ClientAccountSuccessDialogProps) {
  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  if (!accountData) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-green-500" />
            Account Created Successfully
          </DialogTitle>
          <DialogDescription>
            Client account has been created for {accountData.clientName}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="bg-green-50 p-4 rounded-lg">
            <p className="text-sm text-green-800">
              The client can now log in to their portal using these credentials:
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium text-gray-700">
                Email:
              </label>
              <div className="flex items-center gap-2 mt-1">
                <Input value={accountData.email} readOnly />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyToClipboard(accountData.email)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {accountData.tempPassword && (
              <div>
                <label className="text-sm font-medium text-gray-700">
                  Temporary Password:
                </label>
                <div className="flex items-center gap-2 mt-1">
                  <Input value={accountData.tempPassword} readOnly />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyToClipboard(accountData.tempPassword!)}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-orange-600 mt-1 flex items-start gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                  <span>
                    Please save this password securely. It won&apos;t be shown
                    again.
                  </span>
                </p>
              </div>
            )}
          </div>
          <div className="bg-blue-50 p-3 rounded-lg">
            <p className="text-sm text-blue-800">
              <strong>Portal URL:</strong>{" "}
              <span className="font-mono">/client-portal/login</span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => window.open("/client-portal/login", "_blank")}
              className="flex-1"
            >
              <ExternalLink className="h-4 w-4 mr-2" />
              Open Portal
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
