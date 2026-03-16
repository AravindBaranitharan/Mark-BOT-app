import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function CalendarSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Skeleton */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded" />
              <Skeleton className="h-7 sm:h-8 lg:h-9 w-40 sm:w-48 lg:w-56" />
            </div>
            <Skeleton className="h-4 sm:h-5 w-64 sm:w-80 lg:w-96" />
          </div>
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

      {/* Calendar Main Content - 3 cols calendar + 1 col sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Calendar View Skeleton - 3 columns */}
        <div className="lg:col-span-3">
          <div>
            {/* Calendar Header Skeleton */}
            <div className="flex items-center justify-between mb-6">
              <Skeleton className="h-7 sm:h-8 w-40 sm:w-48" />
              <div className="flex gap-2">
                <Skeleton className="h-9 w-16 sm:w-20 rounded-md" />
                <Skeleton className="h-9 w-9 rounded-md" />
                <Skeleton className="h-9 w-9 rounded-md" />
              </div>
            </div>

            {/* Calendar Grid Skeleton */}
            <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
              {/* Week Days Header */}
              {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div
                  key={i}
                  className="bg-muted p-3 text-center"
                >
                  <Skeleton className="h-4 w-8 mx-auto" />
                </div>
              ))}

              {/* Calendar Date Cells - 6 weeks (42 cells) */}
              {Array.from({ length: 42 }).map((_, index) => (
                <div
                  key={index}
                  className="bg-card min-h-[120px] p-2 space-y-1.5"
                >
                  <Skeleton className="h-5 w-6" />
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Upcoming Events Sidebar - 1 column */}
        <div className="lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle className="text-base sm:text-lg font-semibold">
                <Skeleton className="h-5 sm:h-6 w-28 sm:w-32" />
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm">
                <Skeleton className="h-3 sm:h-4 w-20 sm:w-24 mt-1" />
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="p-3 border rounded-lg space-y-2 bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Skeleton className="h-4 w-20 sm:w-24 flex-1" />
                    <Skeleton className="h-5 w-14 sm:w-16 rounded-full flex-shrink-0" />
                  </div>
                  <div className="space-y-1.5">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
              {/* Pagination skeleton if needed */}
              <div className="mt-4 pt-4 border-t flex items-center justify-between">
                <Skeleton className="h-3 w-20" />
                <div className="flex items-center gap-2">
                  <Skeleton className="h-8 w-8 rounded" />
                  <Skeleton className="h-8 w-8 rounded" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
