import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function ClientsSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Skeleton */}
      <div className="mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded" />
              <Skeleton className="h-7 sm:h-8 lg:h-9 w-24 sm:w-32 lg:w-40" />
            </div>
            <Skeleton className="h-4 sm:h-5 w-56 sm:w-64 lg:w-80" />
          </div>
          <Skeleton className="h-9 sm:h-10 w-32 sm:w-40" />
        </div>
      </div>

      {/* Stats Cards Skeleton - 4 cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">
                <Skeleton className="h-3 sm:h-4 w-20 sm:w-24" />
              </CardTitle>
              <Skeleton className="h-3 w-3 sm:h-4 sm:w-4 rounded" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-7 sm:h-8 lg:h-9 w-12 sm:w-16 lg:w-20 mb-1" />
              <Skeleton className="h-3 w-16 sm:w-20" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Search and Filters Skeleton */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
        <div className="flex flex-col sm:flex-row items-center space-y-2 sm:space-y-0 sm:space-x-4 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto">
            <Skeleton className="h-10 w-full sm:w-64" />
          </div>
          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-10 w-32" />
          </div>
        </div>
        <Skeleton className="h-10 w-32 sm:w-40" />
      </div>

      {/* Client Cards Grid Skeleton - matches actual client card layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <Card key={i} className="relative hover:shadow-lg transition-all py-0 overflow-hidden">
            <CardContent className="p-6 relative pr-10">
              {/* Client Info Section */}
              <div className="flex items-start gap-3 mb-4">
                {/* Avatar */}
                <Skeleton className="h-12 w-12 rounded-full flex-shrink-0" />
                {/* Client Info */}
                <div className="flex-1 min-w-0 pr-2">
                  <Skeleton className="h-4 sm:h-5 w-32 sm:w-40 mb-2" />
                  <Skeleton className="h-3 sm:h-4 w-40 sm:w-48 mb-1" />
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <Skeleton className="h-5 w-16 rounded-full" />
                    <Skeleton className="h-5 w-12 rounded-full" />
                  </div>
                </div>
                {/* Dropdown Menu Button */}
                <Skeleton className="h-8 w-8 rounded absolute top-4 right-4" />
              </div>

              {/* Account Management Button Section */}
              <div className="mt-4 pt-4 border-t">
                <Skeleton className="h-9 w-full" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
