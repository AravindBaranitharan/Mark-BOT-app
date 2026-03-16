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
  Upload,
  Search,
  Filter,
  Grid3X3,
  List,
  FileVideo,
  FileImage,
  FileAudio,
  File,
  Download,
  Eye,
  CheckCircle,
  Clock,
  XCircle,
  TrendingUp,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { AssetsSkeleton } from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";

interface Asset {
  id: string;
  name: string;
  type: "video" | "image" | "audio" | "document";
  status: "draft" | "uploaded" | "approved" | "rejected";
  fileSize: string;
  uploadedBy: string;
  uploadedAt: string;
  project?: {
    id: string;
    name: string;
    client?: string;
  };
  shoot?: {
    id: string;
    title: string;
    date: string;
  };
  approvals?: Array<{
    id: string;
    status: string;
    approvedBy?: string;
    comments?: string;
  }>;
}

export default function AssetsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    if (session?.user?.id) {
      setAssets(getMockAssets());
      setLoading(false);
    } else if (session === null) {
      // Session is not available yet, keep loading
      setLoading(true);
    }
  }, [session, pathname]);

  const filteredAssets = assets.filter((asset) => {
    const matchesSearch =
      asset.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      asset.project?.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === "all" || asset.type === filterType;
    const matchesStatus =
      filterStatus === "all" || asset.status === filterStatus;
    return matchesSearch && matchesType && matchesStatus;
  });

  const getFileIcon = (type: string) => {
    switch (type) {
      case "video":
        return <FileVideo className="h-8 w-8 text-blue-600" />;
      case "image":
        return <FileImage className="h-8 w-8 text-green-600" />;
      case "audio":
        return <FileAudio className="h-8 w-8 text-purple-600" />;
      default:
        return <File className="h-8 w-8 text-gray-600" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "approved":
        return "bg-green-100 text-green-800";
      case "uploaded":
        return "bg-blue-100 text-blue-800";
      case "rejected":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const totalAssets = assets.length;
  const approvedAssets = assets.filter((a) => a.status === "approved").length;
  const pendingAssets = assets.filter((a) => a.status === "uploaded").length;
  const totalSize = assets.reduce((sum, asset) => {
    const size = parseFloat(asset.fileSize);
    return sum + (isNaN(size) ? 0 : size);
  }, 0);

  return (
    <DashboardLayout loading={loading} skeleton={<AssetsSkeleton />}>
      <ComingSoonOverlay
        message="A refreshed asset manager is on the way."
        description="We’re building smarter storage, approvals and delivery tooling for your creative files."
      >
        <div className="space-y-8">
          {/* Header */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
                  <Upload className="h-6 w-6 sm:h-8 sm:w-8" />
                  <span>Asset Manager</span>
                </h1>
                <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
                  Manage files, media assets, and approval workflows
                </p>
              </div>
              <Button className="text-xs sm:text-sm">
                <Upload className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                Upload Assets
              </Button>
            </div>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">
                  Total Assets
                </CardTitle>
                <Upload className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">{totalAssets}</div>
                <p className="text-xs text-muted-foreground mt-1">All files</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">
                  Pending Approval
                </CardTitle>
                <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">{pendingAssets}</div>
                <p className="text-xs text-muted-foreground mt-1">Awaiting review</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">Approved</CardTitle>
                <CheckCircle className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">{approvedAssets}</div>
                <p className="text-xs text-muted-foreground mt-1">Ready to use</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs sm:text-sm font-medium">
                  Storage Used
                </CardTitle>
                <TrendingUp className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold">{totalSize.toFixed(1)} GB</div>
                <p className="text-xs text-muted-foreground mt-1">Total storage</p>
              </CardContent>
            </Card>
          </div>

          {/* Filters */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search assets..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 w-64"
                />
              </div>

              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="px-3 py-1 border rounded-md text-sm"
              >
                <option value="all">All Types</option>
                <option value="video">Videos</option>
                <option value="image">Images</option>
                <option value="audio">Audio</option>
                <option value="document">Documents</option>
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1 border rounded-md text-sm"
              >
                <option value="all">All Status</option>
                <option value="uploaded">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div className="flex items-center space-x-2">
              <Button
                variant={viewMode === "grid" ? "default" : "outline"}
                size="sm"
                onClick={() => setViewMode("grid")}
              >
                <Grid3X3 className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "default" : "outline"}
                size="sm"
                onClick={() => setViewMode("list")}
              >
                <List className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Assets Grid/List */}
          {filteredAssets.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12">
                <Upload className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-semibold mb-2">No assets found</h3>
                <p className="text-muted-foreground mb-4">
                  Upload your first asset to get started
                </p>
                <Button>
                  <Upload className="h-4 w-4 mr-2" />
                  Upload Assets
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div
              className={
                viewMode === "grid"
                  ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
                  : "space-y-4"
              }
            >
              {filteredAssets.map((asset) => (
                <Card key={asset.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between mb-3">
                      {getFileIcon(asset.type)}
                      <Badge
                        variant="secondary"
                        className={getStatusColor(asset.status)}
                      >
                        {asset.status}
                      </Badge>
                    </div>
                    <h4 className="font-medium text-sm mb-2 truncate">
                      {asset.name}
                    </h4>
                    <div className="space-y-2 text-xs text-muted-foreground">
                      <div>{asset.fileSize}</div>
                      <div>Uploaded by {asset.uploadedBy}</div>
                      <div>{new Date(asset.uploadedAt).toLocaleDateString()}</div>
                      {asset.project && (
                        <Badge variant="outline" className="text-xs">
                          {asset.project.name}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center space-x-2 mt-4">
                      <Button variant="outline" size="sm" className="flex-1">
                        <Eye className="h-3 w-3 mr-1" />
                        View
                      </Button>
                      <Button variant="outline" size="sm" className="flex-1">
                        <Download className="h-3 w-3 mr-1" />
                        Download
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}

// Mock data
function getMockAssets(): Asset[] {
  return [
    {
      id: "1",
      name: "product_launch_raw_001.mp4",
      type: "video",
      status: "approved",
      fileSize: "2.4 GB",
      uploadedBy: "Mike Johnson",
      uploadedAt: "2024-02-15T14:30:00Z",
      project: {
        id: "proj-1",
        name: "Product Launch Video",
        client: "Tech Startup Inc",
      },
      shoot: {
        id: "shoot-1",
        title: "Product Launch Shoot",
        date: "2024-02-15T09:00:00Z",
      },
    },
    {
      id: "2",
      name: "brand_story_interview.mp4",
      type: "video",
      status: "uploaded",
      fileSize: "1.8 GB",
      uploadedBy: "Jane Smith",
      uploadedAt: "2024-02-14T10:00:00Z",
      project: {
        id: "proj-2",
        name: "Brand Campaign",
      },
    },
    {
      id: "3",
      name: "product_photos_pack.zip",
      type: "image",
      status: "approved",
      fileSize: "245 MB",
      uploadedBy: "Sarah Wilson",
      uploadedAt: "2024-02-13T16:00:00Z",
      project: {
        id: "proj-1",
        name: "Product Launch Video",
      },
    },
    {
      id: "4",
      name: "background_music.mp3",
      type: "audio",
      status: "approved",
      fileSize: "12 MB",
      uploadedBy: "Mike Johnson",
      uploadedAt: "2024-02-12T11:00:00Z",
    },
    {
      id: "5",
      name: "script_final_v3.pdf",
      type: "document",
      status: "approved",
      fileSize: "2 MB",
      uploadedBy: "Jane Smith",
      uploadedAt: "2024-02-11T09:00:00Z",
      project: {
        id: "proj-3",
        name: "Corporate Video",
      },
    },
    {
      id: "6",
      name: "broll_footage_002.mp4",
      type: "video",
      status: "uploaded",
      fileSize: "3.1 GB",
      uploadedBy: "Mike Johnson",
      uploadedAt: "2024-02-16T15:00:00Z",
    },
  ];
}
