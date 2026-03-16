import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function PipelineSkeleton() {
  return (
    <div className="space-y-8">
      {/* Header Skeleton */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2 mb-2">
            <Skeleton className="h-8 w-8 rounded" />
            <Skeleton className="h-9 w-40" />
          </div>
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-10 w-44" />
      </div>

      {/* Search and Filters Skeleton */}
      <div className="flex flex-col md:flex-row gap-4">
        <Skeleton className="h-10 flex-1" />
        <div className="flex gap-2">
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>

      {/* Kanban Board Skeleton - 4 columns */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {["TODO", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map(
          (status, columnIndex) => (
            <Card key={columnIndex} className="bg-muted/30">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold">
                    <Skeleton className="h-5 w-24" />
                  </CardTitle>
                  <Skeleton className="h-5 w-8 rounded-full" />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Task Cards */}
                {Array.from({ length: 4 }).map((__, cardIndex) => (
                  <div
                    key={cardIndex}
                    className="rounded-lg border bg-background p-4 space-y-3 hover:shadow-md transition-shadow"
                  >
                    {/* Task Title */}
                    <Skeleton className="h-5 w-full" />
                    {/* Task Description */}
                    <Skeleton className="h-4 w-3/4" />
                    {/* Task Meta */}
                    <div className="flex items-center justify-between pt-2 border-t">
                      <div className="flex items-center gap-2">
                        <Skeleton className="h-6 w-6 rounded-full" />
                        <Skeleton className="h-4 w-20" />
                      </div>
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )
        )}
      </div>
    </div>
  );
}


