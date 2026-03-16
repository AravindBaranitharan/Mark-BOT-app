import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function AttendanceSkeleton() {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Skeleton className="h-8 sm:h-9 lg:h-10 w-48 sm:w-64 lg:w-80 mb-2" />
          <Skeleton className="h-4 sm:h-5 w-64 sm:w-80 lg:w-96" />
        </div>
      </div>

      {/* Today's Statistics - Shown for both admin and non-admin during loading */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i} className="py-3">
            <CardContent className="p-3">
              <div className="flex items-center gap-2 sm:gap-4">
                <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded flex-shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-3 sm:h-4 w-16 sm:w-20" />
                  <Skeleton className="h-6 sm:h-7 lg:h-8 w-8 sm:w-12" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters Card - For admin view */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">
            <Skeleton className="h-5 sm:h-6 w-20 inline-block" />
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            <Skeleton className="h-4 w-64 sm:w-80" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Month-wise Statistics Section - For admin view */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-5 rounded" />
            <div>
              <Skeleton className="h-5 w-40 mb-2" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-9" />
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-9" />
          </div>
        </div>
      </div>

      {/* Statistics for Selected Date - For admin view */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i} className="py-3">
            <CardContent className="p-3">
              <div className="flex items-center gap-2 sm:gap-4">
                <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded flex-shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-3 sm:h-4 w-16 sm:w-20" />
                  <Skeleton className="h-6 sm:h-7 lg:h-8 w-8 sm:w-12" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs - For admin view */}
      <div className="space-y-4">
        {/* Tab List */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-10 w-32" />
        </div>

        {/* Tab Content - Overview: 3-column grid for admin */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Calendar Card - 1/3 width */}
          <Card className="col-span-1 flex flex-col">
            <CardHeader className="flex-shrink-0">
              <CardTitle className="text-base">
                <Skeleton className="h-5 w-20" />
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                <Skeleton className="h-4 w-32" />
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <Skeleton className="h-[300px] w-full rounded-md" />
            </CardContent>
          </Card>

          {/* Leave Requests Card - 1/3 width */}
          <Card className="col-span-1 flex flex-col">
            <CardHeader className="flex-shrink-0">
              <CardTitle className="text-base">
                <Skeleton className="h-5 w-32" />
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                <Skeleton className="h-4 w-40" />
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col">
              <div className="space-y-2 max-h-[550px] overflow-y-auto pr-2 -mr-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <Skeleton className="h-8 w-8 rounded-full flex-shrink-0" />
                      <Skeleton className="h-4 w-24 sm:w-32" />
                    </div>
                    <Skeleton className="h-5 w-16 rounded-full flex-shrink-0" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Attendance Records Card - 1/3 width */}
          <Card className="col-span-1 flex flex-col">
            <CardHeader className="flex-shrink-0">
              <CardTitle className="text-base">
                <Skeleton className="h-5 w-36" />
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                <Skeleton className="h-4 w-40" />
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col">
              <div className="space-y-3 flex flex-col">
                {/* Search Bar */}
                <div className="relative flex-shrink-0">
                  <Skeleton className="h-10 w-full" />
                </div>
                {/* Attendance List */}
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2 -mr-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div className="flex-1 min-w-0 flex flex-col justify-center space-y-2">
                        <div className="flex items-center gap-2">
                          <Skeleton className="h-4 w-4 rounded flex-shrink-0" />
                          <Skeleton className="h-4 w-24 sm:w-32" />
                        </div>
                        <div className="space-y-1.5 ml-6">
                          <Skeleton className="h-3 w-32" />
                          <Skeleton className="h-3 w-28" />
                        </div>
                      </div>
                      <div className="ml-2 flex-shrink-0 flex items-center gap-2">
                        <Skeleton className="h-5 w-16 rounded-full" />
                        <Skeleton className="h-8 w-8 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* For non-admin: Tabs layout (shown during loading, will be replaced by actual content) */}
      {/* This section will be hidden when the actual content loads based on role */}
      <div className="space-y-6">
        {/* Tabs for non-admin view */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-32" />
            <Skeleton className="h-10 w-28" />
          </div>
        </div>

        {/* My Attendance Tab Content - For non-admin */}
        <div className="space-y-6">
          {/* Today's Attendance and Summary Cards - 2 column grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Today's Attendance Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base sm:text-lg">
                  <Skeleton className="h-5 sm:h-6 w-40" />
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  <Skeleton className="h-4 w-48" />
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Skeleton className="h-20 w-full" />
                <div className="flex gap-2">
                  <Skeleton className="h-10 flex-1" />
                  <Skeleton className="h-10 flex-1" />
                </div>
              </CardContent>
            </Card>

            {/* Summary Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base sm:text-lg">
                  <Skeleton className="h-5 sm:h-6 w-36" />
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  <Skeleton className="h-4 w-40" />
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-5 w-8" />
                  </div>
                ))}
                <div className="border-t pt-4">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-6 w-16" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Calendar and Records - 4 column grid */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            {/* Calendar - 1/4 width */}
            <Card className="col-span-1">
              <CardHeader>
                <CardTitle className="text-base">
                  <Skeleton className="h-5 w-20" />
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  <Skeleton className="h-4 w-32" />
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Skeleton className="h-[300px] w-full rounded-md" />
              </CardContent>
            </Card>

            {/* My Attendance Records - 3/4 width */}
            <Card className="col-span-1 lg:col-span-3">
              <CardHeader>
                <CardTitle>
                  <Skeleton className="h-6 w-44" />
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm">
                  <Skeleton className="h-4 w-56" />
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-md border">
                  <div className="space-y-4">
                    {/* Table Header */}
                    <div className="grid grid-cols-5 gap-4 pb-2 border-b">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-4 w-20" />
                      <Skeleton className="h-4 w-20" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                    {/* Table Rows */}
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                      <div
                        key={i}
                        className="grid grid-cols-5 gap-4 py-3 border-b last:border-0"
                      >
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-5 w-16 rounded-full" />
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="h-4 w-32" />
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}