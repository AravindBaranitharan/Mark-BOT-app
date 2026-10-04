"use client";

import { Clapperboard, Clock, MapPin, Users } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  ClientShoot,
  RescheduleNote,
  STATUS_COLOR,
  StatusBadge,
  durationLabel,
} from "./client-shoot-shared";

interface ClientDaySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: Date | null;
  /** Shoots already filtered to the selected day. */
  shoots: ClientShoot[];
  canRequest: (shoot: ClientShoot) => boolean;
  onRequestReschedule: (shoot: ClientShoot) => void;
}

/** Read-only day panel for clients: details + reschedule action/notes only. */
export function ClientDaySheet({
  open,
  onOpenChange,
  date,
  shoots,
  canRequest,
  onRequestReschedule,
}: ClientDaySheetProps) {
  if (!date) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="w-full max-w-[90vw] sm:max-w-[400px] px-4 flex flex-col max-h-screen data-[state=open]:duration-150 data-[state=closed]:duration-150 motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none"
      >
        <SheetHeader className="px-0 py-4 pr-8 flex-shrink-0">
          <SheetTitle className="text-lg">
            {date.toLocaleDateString("en-US", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </SheetTitle>
          <SheetDescription>
            {shoots.length === 0
              ? "No shoots on this day"
              : `${shoots.length} shoot${shoots.length !== 1 ? "s" : ""}`}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-3 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2 pb-6">
          {shoots.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No shoots scheduled for this day.
            </div>
          ) : (
            shoots.map((shoot) => (
              <div
                key={shoot.id}
                className="p-4 border rounded-lg"
                style={{
                  borderLeftWidth: "4px",
                  borderLeftColor: STATUS_COLOR[shoot.status] || "#94a3b8",
                }}
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Clapperboard
                      className="h-5 w-5 mt-0.5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                    <div className="min-w-0">
                      <h4 className="font-semibold break-words">{shoot.title}</h4>
                      {shoot.shootType && (
                        <p className="text-xs text-muted-foreground capitalize">
                          {shoot.shootType.replace(/_/g, " ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={shoot.status} />
                </div>

                <div className="space-y-2 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0" aria-hidden />
                    <span>{durationLabel(shoot)}</span>
                  </div>
                  {shoot.team && (
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 shrink-0" aria-hidden />
                      <span>{shoot.team.name}</span>
                    </div>
                  )}
                  {shoot.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                      <span className="break-words min-w-0">{shoot.location}</span>
                    </div>
                  )}
                </div>

                <RescheduleNote shoot={shoot} />

                {canRequest(shoot) && (
                  <div className="mt-3 pt-3 border-t">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => onRequestReschedule(shoot)}
                    >
                      Request reschedule
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
