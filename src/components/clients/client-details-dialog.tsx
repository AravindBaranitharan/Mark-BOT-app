"use client";

import { useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Calendar,
  Phone,
  Mail,
  Users,
  FileText,
  DollarSign,
} from "lucide-react";

interface ClientDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string | null;
}

interface ClientDetails {
  id: string;
  name: string;
  niche: string;
  team: {
    id: string;
    name: string;
  };
  poc1?: {
    name: string;
    phone: string;
    designation: string;
    email?: string;
  };
  poc2?: {
    name: string;
    phone: string;
    designation: string;
    email?: string;
  };
  invoiceFormat: string;
  startDate: string;
  billingCycle?: string | null;
  monthlyVideoTarget?: number;
  shoots: Array<{
    id: string;
    date: string;
    status: string;
    location?: string;
    notes?: string;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    amount: number;
    dueDate: string;
    status: string;
    paidDate?: string;
  }>;
}

export function ClientDetailsDialog({
  open,
  onOpenChange,
  clientId,
}: ClientDetailsDialogProps) {
  const [client, setClient] = useState<ClientDetails | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchClientDetails = useCallback(async () => {
    if (!clientId) return;

    try {
      setLoading(true);
      const response = await fetch(`/api/clients/${clientId}`);
      if (response.ok) {
        const result = await response.json();
        const data = result.data;
        const pocs = Array.isArray(data.pointsOfContact) ? data.pointsOfContact : [];
        const primary = pocs[0] || null;
        const secondary = pocs[1] || null;

        setClient({
          ...data,
          poc1: primary
            ? {
                name: primary.name || "",
                phone: primary.phone || "",
                designation: primary.designation || "",
                email: primary.email || "",
              }
            : undefined,
          poc2: secondary
            ? {
                name: secondary.name || "",
                phone: secondary.phone || "",
                designation: secondary.designation || "",
                email: secondary.email || "",
              }
            : undefined,
        });
      }
    } catch (error) {
      logger.error("Error fetching client details:", error);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (open && clientId) {
      fetchClientDetails();
    }
  }, [open, clientId, fetchClientDetails]);

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Loading...</DialogTitle>
          </DialogHeader>
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!client) {
    return null;
  }

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
      case "paid":
        return "bg-green-100 text-green-800";
      case "scheduled":
        return "bg-blue-100 text-blue-800";
      case "pending":
        return "bg-yellow-100 text-yellow-800";
      case "cancelled":
      case "overdue":
        return "bg-red-100 text-red-800";
      case "postponed":
        return "bg-yellow-100 text-yellow-800";
      case "missed":
        return "bg-orange-100 text-orange-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getEffectiveStatus = (shoot: { date: string; status: string }): string => {
    // If shoot is already completed, cancelled, or postponed, return that status
    if (shoot.status && ["completed", "cancelled", "postponed"].includes(shoot.status.toLowerCase())) {
      return shoot.status;
    }

    // If shoot is scheduled (or has no status, defaulting to scheduled)
    // Check if the date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);

    // If the shoot date is in the past and status is still scheduled, mark as missed
    if (shootDate < today && (shoot.status?.toLowerCase() === "scheduled" || !shoot.status)) {
      return "missed";
    }

    // Otherwise return the original status or default to scheduled
    return shoot.status || "scheduled";
  };

  const formatProjectType = (value: string) =>
    value
      ?.replace(/-/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase()) ?? "—";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">{client.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Client Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Client Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-lg">
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Niche</p>
                <p className="font-medium">{client.niche}</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Assigned Team</p>
                <Badge variant="secondary">{client.team.name}</Badge>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Project Type</p>
                <p className="font-medium">{formatProjectType(client.invoiceFormat)}</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Onboarding Date</p>
                <p className="font-medium">
                  {client.startDate
                    ? new Date(client.startDate).toLocaleDateString()
                    : "—"}
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Billing Cycle</p>
                <p className="font-medium">{client.billingCycle || "—"}</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-gray-500">Videos per month</p>
                <p className="font-medium">{client.monthlyVideoTarget ?? "—"}</p>
              </div>
            </div>
          </div>

          <Separator />

          {/* Points of Contact */}
          {(client.poc1 || client.poc2) && (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Points of Contact</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* POC 1 */}
                {client.poc1 && (
                  <div className="p-4 border rounded-lg space-y-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" />
                      <p className="font-semibold">Primary Contact</p>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">{client.poc1.name}</p>
                      {client.poc1.designation && (
                        <p className="text-gray-600">{client.poc1.designation}</p>
                      )}
                      {client.poc1.phone && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Phone className="h-3 w-3" />
                          <p>{client.poc1.phone}</p>
                        </div>
                      )}
                      {client.poc1.email && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Mail className="h-3 w-3" />
                          <p>{client.poc1.email}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* POC 2 */}
                {client.poc2 && (
                  <div className="p-4 border rounded-lg space-y-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" />
                      <p className="font-semibold">Secondary Contact</p>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">{client.poc2.name}</p>
                      {client.poc2.designation && (
                        <p className="text-gray-600">{client.poc2.designation}</p>
                      )}
                      {client.poc2.phone && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Phone className="h-3 w-3" />
                          <p>{client.poc2.phone}</p>
                        </div>
                      )}
                      {client.poc2.email && (
                        <div className="flex items-center gap-2 text-gray-600">
                          <Mail className="h-3 w-3" />
                          <p>{client.poc2.email}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <Separator />

          {/* Shoot Dates */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              <h3 className="text-lg font-semibold">Shoot Dates</h3>
            </div>
            {client.shoots && client.shoots.length > 0 ? (
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {client.shoots.map((shoot) => (
                      <TableRow key={shoot.id}>
                        <TableCell>
                          {new Date(shoot.date).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge className={getStatusColor(getEffectiveStatus(shoot))}>
                            {getEffectiveStatus(shoot)}
                          </Badge>
                        </TableCell>
                        <TableCell>{shoot.location || "—"}</TableCell>
                        <TableCell className="max-w-xs truncate">
                          {shoot.notes || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500 border rounded-lg">
                No shoots scheduled yet
              </div>
            )}
          </div>

          <Separator />

          {/* Payment Invoices */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-primary" />
              <h3 className="text-lg font-semibold">Payment Invoices</h3>
            </div>
            {client.invoices && client.invoices.length > 0 ? (
              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Paid Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {client.invoices.map((invoice) => (
                      <TableRow key={invoice.id}>
                        <TableCell className="font-medium">
                          {invoice.invoiceNumber}
                        </TableCell>
                        <TableCell>
                          ${invoice.amount.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          {new Date(invoice.dueDate).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge className={getStatusColor(invoice.status)}>
                            {invoice.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {invoice.paidDate
                            ? new Date(invoice.paidDate).toLocaleDateString()
                            : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500 border rounded-lg">
                No invoices generated yet
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
