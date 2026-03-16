import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export function StaffSkeleton() {
  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header Skeleton */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between mb-6 sm:mb-8">
        <div>
          <Skeleton className="h-7 sm:h-8 lg:h-9 w-24 sm:w-32 lg:w-40 mb-2" />
          <Skeleton className="h-4 sm:h-5 w-64 sm:w-80 lg:w-96" />
        </div>
        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row md:items-center">
          <div className="relative w-full md:w-72">
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-10 w-32 sm:w-40 md:w-48" />
        </div>
      </div>

      {/* Stats Cards Skeleton - 3 cards (matching actual layout) */}
      <div className="grid grid-cols-2 md:grid-cols-4 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="py-3">
            <CardContent className="p-3">
              <div className="flex items-center gap-2 sm:gap-4">
                <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded flex-shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Skeleton className="h-3 sm:h-4 w-20 sm:w-24" />
                  <Skeleton className="h-7 sm:h-8 lg:h-9 w-12 sm:w-16 lg:w-20" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Staff Cards Grid - matches actual grid layout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6">
        {Array.from({ length: 8 }).map((_, index) => (
          <Card
            key={index}
            className="hover:shadow-lg transition-shadow flex flex-col overflow-hidden"
          >
            <CardHeader className="pb-3 relative pr-10">
              <div className="flex items-start gap-3">
                <Avatar className="h-12 w-12 flex-shrink-0">
                  <AvatarFallback>
                    <Skeleton className="h-12 w-12 rounded-full" />
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0 pr-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <Skeleton className="h-4 sm:h-5 w-32 sm:w-40 mb-2" />
                      <Skeleton className="h-3 sm:h-4 w-24 sm:w-32" />
                    </div>
                  </div>
                </div>
              </div>
              <Skeleton className="h-8 w-8 rounded-md absolute top-4 right-4 flex-shrink-0" />
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden">
              <div className="grid grid-cols-2 gap-3 sm:gap-4 text-xs sm:text-sm">
                <div className="min-w-0 overflow-hidden">
                  <Skeleton className="h-3 sm:h-4 w-12 mb-1" />
                  <Skeleton className="h-3 w-full" />
                </div>
                <div className="min-w-0 overflow-hidden">
                  <Skeleton className="h-3 sm:h-4 w-12 mb-1" />
                  <Skeleton className="h-3 w-full" />
                </div>
                <div className="min-w-0 overflow-hidden">
                  <Skeleton className="h-3 sm:h-4 w-16 mb-1" />
                  <Skeleton className="h-3 w-full" />
                </div>
                <div className="col-span-2 space-y-2 min-w-0">
                  <Skeleton className="h-3 sm:h-4 w-20 mb-1" />
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-5 w-16 rounded-full" />
                    <Skeleton className="h-5 w-20 rounded-full" />
                    <Skeleton className="h-5 w-18 rounded-full" />
                  </div>
                </div>
              </div>

              {/* Skills Section */}
              <div className="pt-3 min-w-0">
                <Skeleton className="h-4 w-16 mb-2" />
                <div className="flex flex-wrap gap-1">
                  <Skeleton className="h-5 w-14 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-12 rounded-full" />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 flex gap-2 border-t mt-4">
                <Skeleton className="h-9 flex-1" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
