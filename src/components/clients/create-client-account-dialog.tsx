"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";

interface CreateClientAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName: string;
  onAccountCreated?: (account: {
    id: string;
    email: string;
    clientName: string;
    tempPassword?: string;
  }) => void;
}

export function CreateClientAccountDialog({
  open,
  onOpenChange,
  clientId,
  clientName,
  onAccountCreated,
}: CreateClientAccountDialogProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email) {
      toast.error("Please fill in email field");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/client-accounts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientId,
          email,
          password: password || undefined, // Optional password
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Client account created successfully");
        setEmail("");
        setPassword("");
        onOpenChange(false);
        onAccountCreated?.({
          id: data.data.id,
          email: data.data.email,
          clientName: data.data.clientName,
          tempPassword: data.data.tempPassword,
        });
      } else {
        toast.error(data.error || "Failed to create client account");
      }
    } catch (error) {
      logger.error("Failed to create client account:", error);
      toast.error("Failed to create client account");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" />
            Create Client Account
          </DialogTitle>
          <DialogDescription>
            Create a portal account for {clientName}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="client@example.com"
              required
            />
          </div>
          <div>
            <Label htmlFor="password">Password (Optional)</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank for auto-generated password"
            />
            <p className="text-xs text-muted-foreground mt-1">
              If left blank, a temporary password will be generated
              automatically
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? "Creating..." : "Create Account"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
