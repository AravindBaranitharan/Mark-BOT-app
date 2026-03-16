"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAblyChannels } from "@/contexts/ably-provider";

export interface Deadline {
  id: string;
  title: string;
  description?: string;
  dueDate: string;
  type: string;
  status: string;
  clientId?: string;
  client?: { id: string; name: string };
  assignedToId?: string;
  assignedTo?: { id: string; name: string; email: string };
  createdBy?: { id: string; name: string; email: string };
}

function normalizeDeadline(raw: any): Deadline {
  const dueDate =
    typeof raw.dueDate === "string"
      ? raw.dueDate
      : raw.dueDate instanceof Date
        ? raw.dueDate.toISOString()
        : raw.dueDate
          ? String(raw.dueDate)
          : "";
  const assignedToData = raw.assignedTo;
  const createdByData = raw.createdBy;
  return {
    id: raw.id,
    title: raw.title ?? "",
    description: raw.description,
    dueDate,
    type: raw.type ?? "custom",
    status: raw.status ?? "pending",
    clientId: raw.clientId,
    assignedToId: raw.assignedToId ?? undefined,
    assignedTo:
      assignedToData &&
      typeof assignedToData === "object" &&
      assignedToData !== null
        ? {
            id: assignedToData.id ?? (assignedToData as any).id,
            name: assignedToData.name ?? (assignedToData as any).name ?? "",
            email: assignedToData.email ?? (assignedToData as any).email ?? "",
          }
        : undefined,
    createdBy:
      createdByData &&
      typeof createdByData === "object" &&
      createdByData !== null
        ? {
            id: createdByData.id ?? (createdByData as any).id,
            name: createdByData.name ?? (createdByData as any).name ?? "",
            email: createdByData.email ?? (createdByData as any).email ?? "",
          }
        : undefined,
    client: raw.client
      ? { id: raw.client.id, name: raw.client.name ?? "" }
      : undefined,
  };
}

interface DeadlinesStreamContextValue {
  deadlines: Deadline[];
  loading: boolean;
  addOptimisticDeadline?: (deadline: Deadline) => void;
  removeOptimisticDeadline?: (tempId: string) => void;
  replaceOptimisticWithServer?: (tempId: string, serverDeadline: Deadline) => void;
}

const DeadlinesStreamContext =
  createContext<DeadlinesStreamContextValue | null>(null);

export function useDeadlinesStream() {
  return useContext(DeadlinesStreamContext);
}

interface DeadlinesStreamProviderProps {
  teamId: string;
  additionalTeamIds?: string[];
  onDeadlineCreated?: (deadline: Deadline) => void;
  onInitialDataReceived?: (deadlineIds: string[]) => void;
  children: ReactNode;
}

export function DeadlinesStreamProvider({
  teamId,
  additionalTeamIds = [],
  onDeadlineCreated,
  onInitialDataReceived,
  children,
}: DeadlinesStreamProviderProps) {
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [loading, setLoading] = useState(true);
  const onDeadlineCreatedRef = useRef(onDeadlineCreated);
  const onInitialDataReceivedRef = useRef(onInitialDataReceived);
  onDeadlineCreatedRef.current = onDeadlineCreated;
  onInitialDataReceivedRef.current = onInitialDataReceived;

  const additionalIdsParam = useMemo(
    () =>
      additionalTeamIds.length > 0
        ? `&additionalTeamIds=${additionalTeamIds.join(",")}`
        : "",
    [additionalTeamIds],
  );

  const channels = useMemo(() => {
    if (!teamId) return [];
    const ch: string[] = [
      "deadlines:created",
      "deadlines:updated",
      "deadlines:deleted",
      "deadlines:status-changed",
      `deadlines:team:${teamId}`,
    ];
    additionalTeamIds.forEach((id) => {
      if (id && !ch.includes(`deadlines:team:${id}`)) {
        ch.push(`deadlines:team:${id}`);
      }
    });
    return ch;
  }, [teamId, additionalTeamIds]);

  const handleDeadlineUpdate = useCallback(
    (data: { deadline?: any; deadlineId?: string; action?: string }) => {
      const updatedRaw = data.deadline;
      const action = data.action;

      if (action === "deleted") {
        const id = data.deadlineId || updatedRaw?.id;
        if (id) setDeadlines((prev) => prev.filter((d) => d.id !== id));
        return;
      }

      if (!updatedRaw?.id) return;
      const updatedDeadline = normalizeDeadline(updatedRaw);

      if (action === "created") {
        setDeadlines((prev) => {
          const serverDay = new Date(updatedDeadline.dueDate).toDateString();
          const withoutTempForSameDay = prev.filter((d) => {
            if (String(d.id || "").startsWith("temp-")) {
              const dDay = new Date(d.dueDate).toDateString();
              return dDay !== serverDay;
            }
            return true;
          });
          const exists = withoutTempForSameDay.some(
            (d) => d.id === updatedDeadline.id,
          );
          const next = exists
            ? withoutTempForSameDay.map((d) =>
                d.id === updatedDeadline.id ? updatedDeadline : d,
              )
            : [...withoutTempForSameDay, updatedDeadline];
          const byId = new Map<string, Deadline>();
          next.forEach((d) => byId.set(d.id, d));
          onDeadlineCreatedRef.current?.(updatedDeadline);
          return Array.from(byId.values()).sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
        });
        return;
      }

      if (action === "updated" || action === "status-changed") {
        setDeadlines((prev) => {
          const next = prev.some((d) => d.id === updatedDeadline.id)
            ? prev.map((d) =>
                d.id === updatedDeadline.id ? updatedDeadline : d,
              )
            : [...prev, updatedDeadline];
          const byId = new Map<string, Deadline>();
          next.forEach((d) => byId.set(d.id, d));
          return Array.from(byId.values()).sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
        });
      }
    },
    [],
  );

  useAblyChannels(channels, handleDeadlineUpdate);

  const addOptimisticDeadline = useCallback((deadline: Deadline) => {
    setDeadlines((prev) => {
      const byId = new Map(prev.map((d) => [d.id, d]));
      byId.set(deadline.id, deadline);
      return Array.from(byId.values()).sort(
        (a, b) =>
          new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      );
    });
  }, []);

  const removeOptimisticDeadline = useCallback((tempId: string) => {
    setDeadlines((prev) => prev.filter((d) => d.id !== tempId));
  }, []);

  const replaceOptimisticWithServer = useCallback(
    (tempId: string, serverDeadline: Deadline) => {
      if (!serverDeadline?.id) return;
      setDeadlines((prev) => {
        const mapped = prev.map((d) =>
          d.id === tempId ? serverDeadline : d,
        );
        const byId = new Map<string, Deadline>();
        mapped.forEach((d) => byId.set(d.id, d));
        return Array.from(byId.values()).sort(
          (a, b) =>
            new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
        );
      });
    },
    [],
  );

  const value: DeadlinesStreamContextValue = {
    deadlines,
    loading,
    addOptimisticDeadline,
    removeOptimisticDeadline,
    replaceOptimisticWithServer,
  };

  useEffect(() => {
    if (!teamId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetch(`/api/deadlines?teamId=${teamId}${additionalIdsParam}`)
      .then((r) => r.json())
      .then((result: { success?: boolean; data?: any[] }) => {
        if (result?.success && Array.isArray(result?.data)) {
          const list = result.data
            .map((raw: any) => normalizeDeadline(raw))
            .sort(
              (a: Deadline, b: Deadline) =>
                new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
            );
          setDeadlines(list);
          onInitialDataReceivedRef.current?.(list.map((d) => d.id));
        }
      })
      .finally(() => setLoading(false));
  }, [teamId, additionalIdsParam]);

  return (
    <DeadlinesStreamContext.Provider value={value}>
      {children}
    </DeadlinesStreamContext.Provider>
  );
}
