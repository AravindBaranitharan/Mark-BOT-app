"use client";

import { useSession } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DollarSign,
  Search,
  Plus,
  FileText,
  CheckCircle,
  Clock,
  AlertTriangle,
  TrendingUp,
  Download,
  Send,
  Eye,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { InvoicingSkeleton } from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";

interface Invoice {
  id: string;
  number: string;
  client: {
    id: string;
    name: string;
    email: string;
  };
  amount: number;
  status: "draft" | "sent" | "paid" | "overdue" | "cancelled";
  dueDate: string;
  paidDate?: string;
  createdAt: string;
  items: Array<{
    description: string;
    quantity: number;
    rate: number;
    amount: number;
  }>;
}

export default function InvoicingPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    if (session?.user?.id) {
      setInvoices(getMockInvoices());
      setLoading(false);
    } else if (session === null) {
      // Session is not available yet, keep loading
      setLoading(true);
    }
  }, [session, pathname]);

  const userRole = session?.user?.role || "TEAM_MEMBER";
  const canCreateInvoices = ["DIRECTOR", "ACCOUNTANT"].includes(userRole);

  const filteredInvoices = invoices.filter((invoice) => {
    const matchesSearch =
      invoice.number.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.client.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      filterStatus === "all" || invoice.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const getStatusColor = (status: string) => {
    switch (status) {
      case "paid":
        return "bg-green-100 text-green-800";
      case "sent":
        return "bg-blue-100 text-blue-800";
      case "overdue":
        return "bg-red-100 text-red-800";
      case "draft":
        return "bg-gray-100 text-gray-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const totalRevenue = invoices
    .filter((i) => i.status === "paid")
    .reduce((sum, inv) => sum + inv.amount, 0);
  const pendingAmount = invoices
    .filter((i) => i.status === "sent")
    .reduce((sum, inv) => sum + inv.amount, 0);
  const overdueAmount = invoices
    .filter((i) => i.status === "overdue")
    .reduce((sum, inv) => sum + inv.amount, 0);

  return (
    <DashboardLayout loading={loading} skeleton={<InvoicingSkeleton />}>
      <ComingSoonOverlay
        message="Billing & invoicing is getting an upgrade."
        description="Soon you’ll be able to send invoices, collect payments, and sync finances from right here."
      >
        <div className="space-y-8">
          {/* Header */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
                  <DollarSign className="h-6 w-6 sm:h-8 sm:w-8" />
                  <span>Invoicing & Payments</span>
                </h1>
                <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
                  Manage invoices and track payments
                </p>
              </div>
              {canCreateInvoices && (
                <Button className="text-xs sm:text-sm">
                  <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Create Invoice
                </Button>
              )}
            </div>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">
                  Total Revenue
                </CardTitle>
                <DollarSign className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
                  ₹{(totalRevenue / 1000).toFixed(1)}k
                </div>
                <p className="text-xs text-muted-foreground mt-1">Paid invoices</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">Pending</CardTitle>
                <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
                  ₹{(pendingAmount / 1000).toFixed(1)}k
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {invoices.filter((i) => i.status === "sent").length} invoices
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">Overdue</CardTitle>
                <AlertTriangle className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold text-red-600">
                  ₹{(overdueAmount / 1000).toFixed(1)}k
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {invoices.filter((i) => i.status === "overdue").length} invoices
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">
                  Total Invoices
                </CardTitle>
                <FileText className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{invoices.length}</div>
                <p className="text-xs text-muted-foreground">All time</p>
              </CardContent>
            </Card>
          </div>

          {/* Filters */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search invoices..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 w-64"
                />
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1 border rounded-md text-sm"
              >
                <option value="all">All Status</option>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
              </select>
            </div>
          </div>

          {/* Invoices List */}
          <Card>
            <CardContent className="p-0">
              <div className="divide-y">
                {filteredInvoices.map((invoice) => (
                  <div
                    key={invoice.id}
                    className="p-4 hover:bg-gray-50 transition-colors cursor-pointer"
                    onClick={() => router.push(`/invoicing/${invoice.id}`)}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <h4 className="font-semibold">{invoice.number}</h4>
                          <Badge
                            variant="secondary"
                            className={getStatusColor(invoice.status)}
                          >
                            {invoice.status}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {invoice.client.name} • {invoice.client.email}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Due: {new Date(invoice.dueDate).toLocaleDateString()}
                          {invoice.paidDate &&
                            ` • Paid: ${new Date(
                              invoice.paidDate
                            ).toLocaleDateString()}`}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="text-2xl font-bold">
                          ₹{invoice.amount.toLocaleString()}
                        </div>
                        <div className="flex items-center space-x-2 mt-2">
                          <Button variant="outline" size="sm">
                            <Eye className="h-3 w-3 mr-1" />
                            View
                          </Button>
                          {invoice.status === "draft" && (
                            <Button size="sm">
                              <Send className="h-3 w-3 mr-1" />
                              Send
                            </Button>
                          )}
                          <Button variant="outline" size="sm">
                            <Download className="h-3 w-3 mr-1" />
                            PDF
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}

// Mock data
function getMockInvoices(): Invoice[] {
  return [
    {
      id: "1",
      number: "INV-2024-001",
      client: {
        id: "1",
        name: "Tech Startup Inc",
        email: "contact@techstartup.com",
      },
      amount: 5000,
      status: "paid",
      dueDate: "2024-02-15T00:00:00Z",
      paidDate: "2024-02-10T00:00:00Z",
      createdAt: "2024-01-20T00:00:00Z",
      items: [
        {
          description: "Product Launch Video",
          quantity: 1,
          rate: 5000,
          amount: 5000,
        },
      ],
    },
    {
      id: "2",
      number: "INV-2024-002",
      client: {
        id: "2",
        name: "Marketing Co",
        email: "hello@marketingco.com",
      },
      amount: 3500,
      status: "sent",
      dueDate: "2024-02-20T00:00:00Z",
      createdAt: "2024-02-01T00:00:00Z",
      items: [
        {
          description: "Brand Campaign Video",
          quantity: 1,
          rate: 3500,
          amount: 3500,
        },
      ],
    },
    {
      id: "3",
      number: "INV-2024-003",
      client: {
        id: "3",
        name: "Enterprise Corp",
        email: "info@enterprise.com",
      },
      amount: 7200,
      status: "overdue",
      dueDate: "2024-01-30T00:00:00Z",
      createdAt: "2024-01-15T00:00:00Z",
      items: [
        {
          description: "Corporate Video Package",
          quantity: 2,
          rate: 3600,
          amount: 7200,
        },
      ],
    },
    {
      id: "4",
      number: "INV-2024-004",
      client: {
        id: "1",
        name: "Tech Startup Inc",
        email: "contact@techstartup.com",
      },
      amount: 2800,
      status: "draft",
      dueDate: "2024-03-01T00:00:00Z",
      createdAt: "2024-02-16T00:00:00Z",
      items: [
        {
          description: "Social Media Content Pack",
          quantity: 5,
          rate: 560,
          amount: 2800,
        },
      ],
    },
  ];
}
