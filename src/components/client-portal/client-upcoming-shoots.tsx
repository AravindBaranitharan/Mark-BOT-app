"use client";

import { useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, MapPin } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  ClientShoot,
  RescheduleNote,
  StatusBadge,
  durationLabel,
  formatDate,
} from "./client-shoot-shared";

const PER_PAGE = 5;

interface ClientUpcomingShootsProps {
  upcoming: ClientShoot[];
  past: ClientShoot[];
  /** Opens the day panel for this shoot's day. */
  onSelect: (shoot: ClientShoot) => void;
  canRequest: (shoot: ClientShoot) => boolean;
  onRequestReschedule: (shoot: ClientShoot) => void;
}

function ShootItem({
  shoot,
  onSelect,
  showRequest,
  onRequestReschedule,
}: {
  shoot: ClientShoot;
  onSelect: (shoot: ClientShoot) => void;
  showRequest: boolean;
  onRequestReschedule: (shoot: ClientShoot) => void;
}) {
  return (
    <div className="p-3 border rounded-lg hover:bg-accent/50 transition-colors duration-150 motion-reduce:transition-none">
      <div className="flex items-start justify-between gap-2 mb-2">
        <button
          type="button"
          onClick={() => onSelect(shoot)}
          aria-label={`View ${shoot.title} on ${formatDate(shoot.date)}`}
          className="text-left font-medium text-sm rounded-sm min-w-0 break-words focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {shoot.title}
        </button>
        <StatusBadge status={shoot.status} />
      </div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <CalendarIcon className="h-3 w-3 shrink-0" />
          <span>{formatDate(shoot.date)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{durationLabel(shoot)}</span>
        </div>
        {shoot.location && (
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="break-words min-w-0">{shoot.location}</span>
          </div>
        )}
        {shoot.team && <div className="pl-[18px]">{shoot.team.name}</div>}
      </div>
      <RescheduleNote shoot={shoot} />
      {showRequest && (
        <div className="mt-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-full text-xs"
            onClick={() => onRequestReschedule(shoot)}
          >
            Request reschedule
          </Button>
        </div>
      )}
    </div>
  );
}

function PagedList({
  list,
  emptyLabel,
  ...itemProps
}: {
  list: ClientShoot[];
  emptyLabel: string;
  onSelect: (shoot: ClientShoot) => void;
  canRequest: (shoot: ClientShoot) => boolean;
  onRequestReschedule: (shoot: ClientShoot) => void;
}) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const current = Math.min(page, totalPages);
  const visible = list.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  if (list.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <CalendarIcon className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden />
        <p className="text-sm">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {visible.map((shoot) => (
          <ShootItem
            key={shoot.id}
            shoot={shoot}
            onSelect={itemProps.onSelect}
            showRequest={itemProps.canRequest(shoot)}
            onRequestReschedule={itemProps.onRequestReschedule}
          />
        ))}
      </div>
      {totalPages > 1 && (
        <div className="mt-4 pt-4 border-t flex items-center justify-between">
          <div className="text-xs text-muted-foreground">
            Page {current} of {totalPages}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label="Previous page"
              disabled={current === 1}
              onClick={() => setPage(Math.max(1, current - 1))}
              className="h-8 w-8 p-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label="Next page"
              disabled={current === totalPages}
              onClick={() => setPage(Math.min(totalPages, current + 1))}
              className="h-8 w-8 p-0"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export function ClientUpcomingShoots({
  upcoming,
  past,
  onSelect,
  canRequest,
  onRequestReschedule,
}: ClientUpcomingShootsProps) {
  return (
    <Card>
      <Tabs defaultValue="upcoming" className="gap-0">
        <CardHeader>
          <CardTitle>Upcoming shoots</CardTitle>
          <CardDescription>Soonest first. Past shoots are in the Past tab.</CardDescription>
          <TabsList className="mt-2 w-full">
            <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
            <TabsTrigger value="past">Past ({past.length})</TabsTrigger>
          </TabsList>
        </CardHeader>
        <CardContent className="mt-4">
          <TabsContent value="upcoming">
            <PagedList
              list={upcoming}
              emptyLabel="No upcoming shoots."
              onSelect={onSelect}
              canRequest={canRequest}
              onRequestReschedule={onRequestReschedule}
            />
          </TabsContent>
          <TabsContent value="past">
            <PagedList
              list={past}
              emptyLabel="No past shoots yet."
              onSelect={onSelect}
              canRequest={() => false}
              onRequestReschedule={onRequestReschedule}
            />
          </TabsContent>
        </CardContent>
      </Tabs>
    </Card>
  );
}
