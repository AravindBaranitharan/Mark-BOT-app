import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function TeamsSkeleton() {
  return (
    <div className="space-y-6">
      {/* Header Skeleton */}
      <div className="mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <Skeleton className="h-6 w-6 sm:h-8 sm:w-8 rounded" />
              <Skeleton className="h-8 sm:h-9 lg:h-10 w-24 sm:w-32" />
            </div>
            <Skeleton className="h-4 sm:h-5 w-48 sm:w-64 lg:w-80" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-28 sm:w-32" />
            <Skeleton className="h-10 w-32 sm:w-40" />
          </div>
        </div>
      </div>

      {/* Teams Grid Skeleton - 4 columns matching actual layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <Card
            key={i}
            className="hover:shadow-md transition-shadow rounded-xl"
          >
            <CardHeader className="pb-3 px-4">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <CardTitle className="text-lg font-semibold flex items-center gap-2">
                    <Skeleton className="h-5 w-5 rounded" />
                    <Skeleton className="h-5 w-32 sm:w-40" />
                  </CardTitle>
                  <Skeleton className="h-4 w-48 sm:w-56 mt-1" />
                  <Skeleton className="h-5 w-20 rounded-full mt-2" />
                </div>
                <Skeleton className="h-9 w-9 rounded" />
              </div>
            </CardHeader>

            <CardContent className="pt-0">
              {/* Team Stats */}
              <div className="grid gap-4 grid-cols-2">
                <div className="flex items-center justify-between text-sm">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-6 w-8" />
                </div>
                <div className="flex items-center justify-between text-sm">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-6 w-8" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}