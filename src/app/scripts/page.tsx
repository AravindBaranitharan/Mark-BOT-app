"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollText, Search, Plus, Edit, Eye, Download } from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ScriptsSkeleton } from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";

// Mock data for scripts
const mockScripts = [
  {
    id: 1,
    title: "Product Launch Commercial",
    client: "TechCorp",
    status: "Final Draft",
    lastModified: "2024-01-14",
    pages: 8,
    duration: "2:30",
    team: "Alpha",
    version: "v3.2",
  },
  {
    id: 2,
    title: "Corporate Training Module 1",
    client: "EduSoft",
    status: "In Review",
    lastModified: "2024-01-13",
    pages: 12,
    duration: "5:45",
    team: "Del",
    version: "v2.1",
  },
  {
    id: 3,
    title: "Social Media Campaign Scripts",
    client: "Fashion Forward",
    status: "Draft",
    lastModified: "2024-01-12",
    pages: 6,
    duration: "1:20",
    team: "Sigma",
    version: "v1.4",
  },
  {
    id: 4,
    title: "Brand Documentary Script",
    client: "Heritage Co.",
    status: "Final Draft",
    lastModified: "2024-01-11",
    pages: 25,
    duration: "12:00",
    team: "Alpha",
    version: "v4.0",
  },
];

const statusColors = {
  Draft: "bg-secondary text-secondary-foreground",
  "In Review": "bg-primary text-primary-foreground",
  "Final Draft": "bg-secondary text-secondary-foreground",
  Approved: "bg-primary text-primary-foreground",
};

export default function ScriptsPage() {
  const pathname = usePathname();
  const [scripts, setScripts] = useState<typeof mockScripts>([]);
  const [loading, setLoading] = useState(true);

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setScripts(mockScripts);
      setLoading(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [pathname]);
  const [searchTerm, setSearchTerm] = useState("");

  const filteredScripts = scripts.filter(
    (script) =>
      script.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      script.client.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <DashboardLayout loading={loading} skeleton={<ScriptsSkeleton />}>
      <ComingSoonOverlay
        message="Script collaboration tools are nearly ready."
        description="Drafts, feedback, and approvals will live here soon."
      >
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white">Scripts</h1>
              <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
                Manage all video production scripts and content
              </p>
            </div>
            <Button className="text-xs sm:text-sm">
              <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              Create New Script
            </Button>
          </div>

          {/* Search and Stats */}
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <Input
                placeholder="Search scripts by title or client..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2">
              <Badge variant="outline" className="px-3 py-1">
                Total Scripts: {scripts.length}
              </Badge>
              <Badge variant="outline" className="px-3 py-1">
                In Progress:{" "}
                {
                  scripts.filter(
                    (s) => s.status === "In Review" || s.status === "Draft"
                  ).length
                }
              </Badge>
            </div>
          </div>

          {/* Scripts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredScripts.map((script) => (
              <Card key={script.id} className="hover:shadow-lg transition-shadow">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <CardTitle className="text-base sm:text-lg mb-1">
                        {script.title}
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm">{script.client}</CardDescription>
                    </div>
                    <Badge
                      className={
                        statusColors[script.status as keyof typeof statusColors]
                      }
                    >
                      {script.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Pages:</span>
                      <span className="font-medium">{script.pages}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Duration:</span>
                      <span className="font-medium">{script.duration}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Team:</span>
                      <span className="font-medium">{script.team}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Version:</span>
                      <span className="font-medium">{script.version}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Modified:</span>
                      <span className="font-medium">{script.lastModified}</span>
                    </div>

                    <div className="flex gap-2 pt-3">
                      <Button variant="outline" size="sm" className="flex-1">
                        <Eye className="h-4 w-4 mr-1" />
                        View
                      </Button>
                      <Button variant="outline" size="sm" className="flex-1">
                        <Edit className="h-4 w-4 mr-1" />
                        Edit
                      </Button>
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {filteredScripts.length === 0 && (
            <div className="text-center py-12">
              <ScrollText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">
                No scripts found
              </h3>
              <p className="text-gray-600">
                {searchTerm
                  ? "Try adjusting your search terms."
                  : "Get started by creating your first script."}
              </p>
            </div>
          )}
        </div>
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}
