import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function DashboardSkeleton() {
  return (
    <div className="space-y-10">
      {/* Header Skeleton */}
      <header className="flex flex-col gap-2">
        <Skeleton className="h-8 sm:h-9 lg:h-10 w-40 sm:w-48 lg:w-56" />
        <Skeleton className="h-4 sm:h-5 w-64 sm:w-80 lg:w-96" />
      </header>

      {/* Stats Cards Skeleton - Responsive grid: 1 col mobile, 2 cols tablet, 4 cols desktop */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="border border-border/80 bg-card p-3">
            <CardContent className="flex items-center gap-4 p-3">
              {/* Icon Circle */}
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                <Skeleton className="h-5 w-5 rounded" />
              </div>
              {/* Text Content */}
              <div className="flex flex-col gap-1 min-w-0">
                <Skeleton className="h-3 sm:h-4 w-16 sm:w-20" />
                <Skeleton className="h-7 sm:h-8 lg:h-9 w-12 sm:w-16 lg:w-20" />
                <Skeleton className="h-3 w-20 sm:w-24" />
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* Attendance Section Skeleton - Only shown for Directors and Project Managers */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Today's Attendance Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Skeleton className="h-5 w-5 rounded" />
              <Skeleton className="h-6 w-40" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-6 w-24" />
              </div>
              <div className="text-right">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-5 w-20 mt-1" />
              </div>
            </div>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-32" />
            <div className="flex gap-2 pt-2">
              <Skeleton className="h-10 flex-1" />
              <Skeleton className="h-10 flex-1" />
            </div>
            <div className="border-t pt-4 space-y-2">
              <Skeleton className="h-9 w-full" />
            </div>
          </CardContent>
        </Card>

        {/* Attendance Calendar Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Skeleton className="h-5 w-5 rounded" />
              <Skeleton className="h-6 w-40" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-8 w-8 rounded" />
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-8 w-8 rounded" />
            </div>
            <Skeleton className="h-[300px] w-full rounded" />
          </CardContent>
        </Card>

        {/* Attendance Summary Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Skeleton className="h-5 w-5 rounded" />
              <Skeleton className="h-6 w-40" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-5 w-8" />
                </div>
              ))}
            </div>
            <div className="border-t pt-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-6 w-16" />
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Main Content Grid - Upcoming Shoots (2 cols) + Pending Invoices (1 col) - Responsive */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Upcoming Shoots Card - 2 columns */}
        <Card className="lg:col-span-2 border border-border/80">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg font-semibold">
              <Skeleton className="h-5 w-5 rounded" />
              <Skeleton className="h-6 w-48" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-2 rounded-lg border border-border/80 bg-muted/30 p-4 md:flex-row md:items-center md:justify-between"
                >
                  <div className="space-y-1">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-32" />
                  </div>
                  <div className="flex flex-col gap-1 md:text-right">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Pending Invoices Card - 1 column */}
        <Card className="border border-border/80">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">
              <Skeleton className="h-6 w-40" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-full flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-muted-foreground/40 bg-muted/20 p-8">
              <Skeleton className="h-10 w-10 rounded" />
              <div className="space-y-2 text-center">
                <Skeleton className="h-4 w-48 mx-auto" />
                <Skeleton className="h-3 w-64 mx-auto" />
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Client Inventory Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-40" />
        </div>
        {/* Client Cards Grid - Responsive: 1 col mobile, 2 cols tablet, 3 cols lg, 4 cols xl */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <Card
              key={i}
              className="border border-border/80 bg-card hover:shadow-lg transition-shadow"
            >
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  {/* Avatar */}
                  <Skeleton className="h-10 w-10 rounded-full" />
                  {/* Client Info */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-5 w-5 rounded" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <Skeleton className="h-6 w-12 rounded-full" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
