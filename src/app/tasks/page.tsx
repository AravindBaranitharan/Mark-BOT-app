"use client";

import { Suspense } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { BoardSkeleton } from "@/components/tasks/board-states";
import { TasksView } from "@/components/tasks/tasks-view";

export default function TasksPage() {
  // The board manages its own loading states. `loading` is deliberately not
  // passed to DashboardLayout: it would unmount the board on every client
  // switch or refresh.
  return (
    <DashboardLayout skeleton={<BoardSkeleton />}>
      {/* useSearchParams (deep links) needs a Suspense boundary */}
      <Suspense fallback={<BoardSkeleton />}>
        <TasksView />
      </Suspense>
    </DashboardLayout>
  );
}
