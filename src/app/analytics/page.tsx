"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LineChart } from "@/components/dashboard/charts/line-chart";
import { PieChart } from "@/components/dashboard/charts/pie-chart";
import { ProgressChart } from "@/components/dashboard/charts/progress-chart";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { AnalyticsSkeleton } from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";
import {
  BarChart3,
  TrendingUp,
  Users,
  FileText,
  DollarSign,
  Calendar,
  Clock,
  CheckCircle,
  Camera,
  XCircle,
} from "lucide-react";

export default function AnalyticsPage() {
  const { data: session } = useSession();
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAnalytics = async () => {
      try {
        setLoading(true);
        // Mock analytics data - in real implementation, this would come from API
        setAnalytics(getMockAnalytics(session?.user?.role || "TEAM_MEMBER"));
      } catch (error) {
        logger.error("Failed to fetch analytics:", error);
        setAnalytics(getMockAnalytics(session?.user?.role || "TEAM_MEMBER"));
      } finally {
        setLoading(false);
      }
    };

    if (session?.user?.role) {
      fetchAnalytics();
    }
  }, [session]);

  // Loading state is now handled by DashboardLayout
  // Remove the full-screen loading to prevent sidebar from disappearing

  const userRole = session?.user?.role || "TEAM_MEMBER";

  return (
    <DashboardLayout loading={loading} skeleton={<AnalyticsSkeleton />}>
      <ComingSoonOverlay
        message="The analytics hub is coming soon."
        description="We’re preparing dashboards tailored to every role, complete with live insights and trends."
      >
        <div className="space-y-8">
          {/* Header */}
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <BarChart3 className="h-6 w-6 sm:h-8 sm:w-8" />
              <span>Analytics Dashboard</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Detailed insights and performance metrics for your{" "}
              {userRole.toLowerCase().replace("_", " ")} role.
            </p>
          </div>

          {/* Analytics Tabs */}
          <Tabs defaultValue="overview" className="space-y-6">
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="performance">Performance</TabsTrigger>
              <TabsTrigger value="projects">Projects</TabsTrigger>
              <TabsTrigger value="financial">Financial</TabsTrigger>
            </TabsList>

            {/* Overview Tab */}
            <TabsContent value="overview" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <LineChart
                  title="Revenue Trend"
                  description="Monthly revenue over the last 6 months"
                  data={analytics?.revenueTrend || []}
                  trend={{
                    value: 12,
                    isPositive: true,
                    label: "vs last month",
                  }}
                />

                <PieChart
                  title="Project Status Distribution"
                  description="Current status of all projects"
                  data={analytics?.projectStatus || []}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ProgressChart
                  title="Task Completion Progress"
                  description="Progress across all active projects"
                  data={analytics?.taskProgress || []}
                />

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center space-x-2 text-base sm:text-lg">
                      <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                      <span>Team Performance</span>
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      Key performance indicators for your team
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm">Task Completion Rate</span>
                        <span className="text-base sm:text-lg font-semibold">85%</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm">On-Time Delivery</span>
                        <span className="text-base sm:text-lg font-semibold">92%</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm">Client Satisfaction</span>
                        <span className="text-base sm:text-lg font-semibold">4.2/5</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs sm:text-sm">
                          Average Project Duration
                        </span>
                        <span className="text-lg font-semibold">12 days</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Shoot Statistics */}
              {analytics?.postponedShootsCount ||
              analytics?.cancelledShootsCount ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center space-x-2">
                      <Camera className="h-5 w-5" />
                      <span>Shoot Statistics</span>
                    </CardTitle>
                    <CardDescription>
                      Track of postponed and cancelled shoots across all clients
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {analytics?.postponedShootsCount ? (
                        <div className="flex justify-between items-center p-4 border rounded-lg">
                          <div>
                            <span className="text-sm text-muted-foreground">
                              Postponed Shoots
                            </span>
                            <div className="text-2xl font-bold text-yellow-600 mt-1">
                              {analytics.postponedShootsCount}
                            </div>
                          </div>
                          <Clock className="h-8 w-8 text-yellow-600 opacity-50" />
                        </div>
                      ) : null}
                      {analytics?.cancelledShootsCount ? (
                        <div className="flex justify-between items-center p-4 border rounded-lg">
                          <div>
                            <span className="text-sm text-muted-foreground">
                              Cancelled Shoots
                            </span>
                            <div className="text-2xl font-bold text-red-600 mt-1">
                              {analytics.cancelledShootsCount}
                            </div>
                          </div>
                          <XCircle className="h-8 w-8 text-red-600 opacity-50" />
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>

            {/* Performance Tab */}
            <TabsContent value="performance" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <LineChart
                  title="Productivity Trends"
                  description="Tasks completed over time"
                  data={analytics?.productivityTrend || []}
                  trend={{ value: 8, isPositive: true, label: "vs last week" }}
                />
              </div>

              <ProgressChart
                title="Individual Performance"
                description="Your personal performance metrics"
                data={analytics?.individualPerformance || []}
              />
            </TabsContent>

            {/* Projects Tab */}
            <TabsContent value="projects" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <LineChart
                  title="Project Timeline"
                  description="Project completion over time"
                  data={analytics?.projectTimeline || []}
                />

                <PieChart
                  title="Client Distribution"
                  description="Projects by client"
                  data={analytics?.clientDistribution || []}
                />
              </div>

              <ProgressChart
                title="Project Milestones"
                description="Progress on key project milestones"
                data={analytics?.projectMilestones || []}
              />
            </TabsContent>

            {/* Financial Tab */}
            <TabsContent value="financial" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <LineChart
                  title="Revenue vs Expenses"
                  description="Financial performance over time"
                  data={analytics?.financialTrend || []}
                />

                <PieChart
                  title="Invoice Status"
                  description="Distribution of invoice statuses"
                  data={analytics?.invoiceStatus || []}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center space-x-2">
                      <DollarSign className="h-5 w-5" />
                      <span>Financial Summary</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <span className="text-sm">Total Revenue</span>
                        <span className="text-lg font-semibold">₹45,000</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm">Outstanding Invoices</span>
                        <span className="text-lg font-semibold">₹12,500</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm">Overdue Payments</span>
                        <span className="text-lg font-semibold text-red-600">
                          ₹3,200
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm">Profit Margin</span>
                        <span className="text-lg font-semibold">32%</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <ProgressChart
                  title="Payment Collection"
                  description="Progress on invoice payments"
                  data={analytics?.paymentProgress || []}
                />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}

// Mock analytics data
function getMockAnalytics(role: string) {
  const baseAnalytics: any = {
    revenueTrend: [
      { label: "Jan", value: 15000, color: "#3b82f6" },
      { label: "Feb", value: 18000, color: "#3b82f6" },
      { label: "Mar", value: 22000, color: "#3b82f6" },
      { label: "Apr", value: 19000, color: "#3b82f6" },
      { label: "May", value: 25000, color: "#3b82f6" },
      { label: "Jun", value: 28000, color: "#3b82f6" },
    ],
    projectStatus: [
      { label: "Active", value: 8, color: "#10b981" },
      { label: "Completed", value: 12, color: "#3b82f6" },
      { label: "Pending", value: 3, color: "#f59e0b" },
      { label: "On Hold", value: 1, color: "#ef4444" },
    ],
    taskProgress: [
      {
        label: "Product Launch Video",
        value: 8,
        total: 10,
        status: "in-progress",
        color: "#3b82f6",
      },
      {
        label: "Brand Campaign",
        value: 5,
        total: 8,
        status: "in-progress",
        color: "#10b981",
      },
      {
        label: "Corporate Video",
        value: 3,
        total: 3,
        status: "completed",
        color: "#6b7280",
      },
    ],
    productivityTrend: [
      { label: "Week 1", value: 12, color: "#3b82f6" },
      { label: "Week 2", value: 15, color: "#3b82f6" },
      { label: "Week 3", value: 18, color: "#3b82f6" },
      { label: "Week 4", value: 22, color: "#3b82f6" },
    ],
    individualPerformance: [
      {
        label: "Tasks Completed",
        value: 24,
        total: 30,
        status: "in-progress",
        color: "#3b82f6",
      },
      {
        label: "Projects Delivered",
        value: 3,
        total: 4,
        status: "in-progress",
        color: "#10b981",
      },
      {
        label: "Client Meetings",
        value: 8,
        total: 10,
        status: "in-progress",
        color: "#8b5cf6",
      },
    ],
    projectTimeline: [
      { label: "Q1", value: 5, color: "#3b82f6" },
      { label: "Q2", value: 8, color: "#3b82f6" },
      { label: "Q3", value: 12, color: "#3b82f6" },
      { label: "Q4", value: 15, color: "#3b82f6" },
    ],
    clientDistribution: [
      { label: "Tech Startup Inc", value: 5, color: "#3b82f6" },
      { label: "Marketing Co", value: 3, color: "#10b981" },
      { label: "Enterprise Corp", value: 2, color: "#f59e0b" },
      { label: "Other", value: 1, color: "#6b7280" },
    ],
    projectMilestones: [
      {
        label: "Script Approval",
        value: 8,
        total: 10,
        status: "in-progress",
        color: "#3b82f6",
      },
      {
        label: "Video Production",
        value: 5,
        total: 8,
        status: "in-progress",
        color: "#10b981",
      },
      {
        label: "Final Delivery",
        value: 3,
        total: 5,
        status: "pending",
        color: "#f59e0b",
      },
    ],
    financialTrend: [
      { label: "Jan", value: 15000, color: "#10b981" },
      { label: "Feb", value: 18000, color: "#10b981" },
      { label: "Mar", value: 22000, color: "#10b981" },
      { label: "Apr", value: 19000, color: "#10b981" },
      { label: "May", value: 25000, color: "#10b981" },
      { label: "Jun", value: 28000, color: "#10b981" },
    ],
    invoiceStatus: [
      { label: "Paid", value: 15, color: "#10b981" },
      { label: "Pending", value: 8, color: "#f59e0b" },
      { label: "Overdue", value: 3, color: "#ef4444" },
    ],
    paymentProgress: [
      {
        label: "Q1 Payments",
        value: 8,
        total: 10,
        status: "completed",
        color: "#10b981",
      },
      {
        label: "Q2 Payments",
        value: 5,
        total: 8,
        status: "in-progress",
        color: "#3b82f6",
      },
      {
        label: "Q3 Payments",
        value: 2,
        total: 5,
        status: "pending",
        color: "#f59e0b",
      },
    ],
    // Shoot statistics
    postponedShootsCount: 5,
    cancelledShootsCount: 3,
  };

  return baseAnalytics;
}
