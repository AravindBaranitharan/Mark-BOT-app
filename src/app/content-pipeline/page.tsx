"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Clapperboard, ScrollText, Package, ChevronDown, ChevronRight,
  CalendarDays, GitBranch, CheckCircle2, Clock, AlertTriangle,
} from "lucide-react";

interface Client { id: string; name: string; company?: string }
interface Script { id: string; title: string; status: string; platform?: string; shootId?: string }
interface Asset { id: string; name: string; type: string; status: string; shootId?: string }
interface Shoot {
  id: string;
  title?: string;
  date: string;
  status: string;
  shootType?: string;
  location?: string;
  client: Client;
  scripts: Script[];
  assets: Asset[];
}
interface ClientGroup {
  client: Client;
  shoots: Shoot[];
}

const SHOOT_STATUS_COLORS: Record<string, string> = {
  SCHEDULED: "bg-blue-100 text-blue-700",
  COMPLETED: "bg-[#9FE870]/40 text-[#163300]",
  CANCELLED: "bg-gray-100 text-gray-500",
  POSTPONED: "bg-amber-100 text-amber-700",
  IN_PROGRESS: "bg-purple-100 text-purple-700",
};

const SCRIPT_STATUS_COLORS: Record<string, string> = {
  DRAFT: "bg-gray-100 text-gray-600",
  APPROVED: "bg-[#9FE870]/40 text-[#163300]",
  PENDING_REVIEW: "bg-amber-100 text-amber-700",
  REJECTED: "bg-red-100 text-red-700",
};

const ASSET_STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  APPROVED: "bg-[#9FE870]/40 text-[#163300]",
  REJECTED: "bg-red-100 text-red-700",
  DELIVERED: "bg-blue-100 text-blue-700",
};

export default function ContentPipelinePage() {
  const { data: session } = useSession();
  const [groups, setGroups] = useState<ClientGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterClient, setFilterClient] = useState("all");
  const [expandedShoots, setExpandedShoots] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [shootsRes, scriptsRes, assetsRes] = await Promise.all([
        fetch("/api/shoots"),
        fetch("/api/scripts"),
        fetch("/api/assets"),
      ]);
      const [shootsData, scriptsData, assetsData] = await Promise.all([
        shootsRes.json(),
        scriptsRes.json(),
        assetsRes.json(),
      ]);

      const shoots: any[] = shootsData.data || [];
      const scripts: any[] = scriptsData.data || [];
      const assets: any[] = assetsData.data || [];

      // Build shoot map with attached scripts and assets
      const shootMap = new Map<string, Shoot>();
      for (const s of shoots) {
        shootMap.set(s.id, {
          id: s.id,
          title: s.title,
          date: s.date,
          status: s.status,
          shootType: s.shootType,
          location: s.location,
          client: s.client,
          scripts: [],
          assets: [],
        });
      }

      for (const sc of scripts) {
        if (sc.shootId && shootMap.has(sc.shootId)) {
          shootMap.get(sc.shootId)!.scripts.push({
            id: sc.id,
            title: sc.title,
            status: sc.status,
            platform: sc.platform,
            shootId: sc.shootId,
          });
        }
      }

      for (const a of assets) {
        if (a.shootId && shootMap.has(a.shootId)) {
          shootMap.get(a.shootId)!.assets.push({
            id: a.id,
            name: a.name,
            type: a.type,
            status: a.status,
            shootId: a.shootId,
          });
        }
      }

      // Group by client
      const clientMap = new Map<string, ClientGroup>();
      for (const shoot of shootMap.values()) {
        if (!shoot.client) continue;
        const cid = shoot.client.id;
        if (!clientMap.has(cid)) {
          clientMap.set(cid, { client: shoot.client, shoots: [] });
        }
        clientMap.get(cid)!.shoots.push(shoot);
      }

      // Sort shoots by date desc within each client
      const result = Array.from(clientMap.values()).map((g) => ({
        ...g,
        shoots: g.shoots.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
      }));
      result.sort((a, b) => a.client.name.localeCompare(b.client.name));

      setGroups(result);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user?.id) fetchData();
  }, [session?.user?.id, fetchData]);

  const toggleShoot = (id: string) => {
    setExpandedShoots((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const filteredGroups = filterClient === "all"
    ? groups
    : groups.filter((g) => g.client.id === filterClient);

  const totalShoots = groups.reduce((s, g) => s + g.shoots.length, 0);
  const totalScripts = groups.reduce((s, g) => s + g.shoots.reduce((ss, sh) => ss + sh.scripts.length, 0), 0);
  const totalAssets = groups.reduce((s, g) => s + g.shoots.reduce((ss, sh) => ss + sh.assets.length, 0), 0);

  return (
    <DashboardLayout loading={loading} skeleton={<div className="space-y-4">{[1,2,3].map((i) => <div key={i} className="h-24 bg-white rounded-2xl animate-pulse" />)}</div>}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Production</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Content Flow</h1>
            <p className="text-sm text-[#6A6C6A] mt-0.5">Shoots → Scripts → Assets by client</p>
          </div>
          <Select value={filterClient} onValueChange={setFilterClient}>
            <SelectTrigger className="h-9 rounded-xl border-[rgba(14,15,12,0.15)] w-48">
              <SelectValue placeholder="All clients" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Clients</SelectItem>
              {groups.map((g) => (
                <SelectItem key={g.client.id} value={g.client.id}>{g.client.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Shoots", value: totalShoots, icon: Clapperboard, color: "bg-[rgba(22,51,0,0.06)]", tc: "text-[#163300]" },
            { label: "Scripts", value: totalScripts, icon: ScrollText, color: "bg-blue-50", tc: "text-blue-600" },
            { label: "Assets", value: totalAssets, icon: Package, color: "bg-purple-50", tc: "text-purple-600" },
          ].map(({ label, value, icon: Icon, color, tc }) => (
            <div key={label} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
              <div className={`w-9 h-9 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon className={`w-4 h-4 ${tc}`} />
              </div>
              <p className="text-2xl font-bold text-[#0E0F0C]">{value}</p>
              <p className="text-xs text-[#6A6C6A] mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Client groups */}
        <div className="space-y-3">
          {filteredGroups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] py-16 text-center">
              <GitBranch className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#0E0F0C]">No shoots found</p>
            </div>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.client.id} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden">
                {/* Client header */}
                <div className="px-4 py-3 bg-[rgba(22,51,0,0.03)] border-b border-[rgba(14,15,12,0.06)] flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-[#0E0F0C]">{group.client.name}</span>
                    {group.client.company && (
                      <span className="text-xs text-[#6A6C6A] ml-2">{group.client.company}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[#6A6C6A]">
                    <span className="flex items-center gap-1"><Clapperboard className="w-3 h-3" />{group.shoots.length}</span>
                    <span className="flex items-center gap-1"><ScrollText className="w-3 h-3" />{group.shoots.reduce((s, sh) => s + sh.scripts.length, 0)}</span>
                    <span className="flex items-center gap-1"><Package className="w-3 h-3" />{group.shoots.reduce((s, sh) => s + sh.assets.length, 0)}</span>
                  </div>
                </div>

                {/* Shoots */}
                <div className="divide-y divide-[rgba(14,15,12,0.04)]">
                  {group.shoots.map((shoot) => {
                    const expanded = expandedShoots.has(shoot.id);
                    const hasChildren = shoot.scripts.length > 0 || shoot.assets.length > 0;
                    return (
                      <div key={shoot.id}>
                        <button
                          onClick={() => hasChildren && toggleShoot(shoot.id)}
                          className={`w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[rgba(22,51,0,0.02)] transition-colors ${hasChildren ? "cursor-pointer" : "cursor-default"}`}
                        >
                          <span className="w-4 flex-shrink-0 text-[#6A6C6A]">
                            {hasChildren ? (
                              expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
                            ) : null}
                          </span>
                          <Clapperboard className="w-4 h-4 flex-shrink-0 text-[#6A6C6A]" />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm font-medium text-[#0E0F0C]">
                              {shoot.title || "Untitled Shoot"}
                            </span>
                            <span className="text-xs text-[#6A6C6A] ml-2">
                              {new Date(shoot.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}
                            </span>
                            {shoot.shootType && <span className="text-xs text-[#6A6C6A] ml-1">· {shoot.shootType}</span>}
                          </div>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${SHOOT_STATUS_COLORS[shoot.status] ?? "bg-gray-100 text-gray-600"}`}>
                            {shoot.status}
                          </span>
                          <div className="flex items-center gap-2 text-xs text-[#6A6C6A] flex-shrink-0">
                            {shoot.scripts.length > 0 && (
                              <span className="flex items-center gap-1"><ScrollText className="w-3 h-3" />{shoot.scripts.length}</span>
                            )}
                            {shoot.assets.length > 0 && (
                              <span className="flex items-center gap-1"><Package className="w-3 h-3" />{shoot.assets.length}</span>
                            )}
                          </div>
                        </button>

                        {/* Expanded: scripts and assets */}
                        {expanded && (
                          <div className="pl-11 pr-4 pb-3 space-y-1.5 bg-[rgba(22,51,0,0.01)]">
                            {shoot.scripts.length > 0 && (
                              <div className="space-y-1">
                                <p className="text-xs font-semibold text-[#6A6C6A] uppercase tracking-wide mt-2 mb-1 flex items-center gap-1.5">
                                  <ScrollText className="w-3 h-3" /> Scripts
                                </p>
                                {shoot.scripts.map((sc) => (
                                  <div key={sc.id} className="flex items-center gap-2 py-1.5 px-3 rounded-xl bg-white border border-[rgba(14,15,12,0.06)]">
                                    <span className="text-sm text-[#0E0F0C] flex-1 truncate">{sc.title}</span>
                                    {sc.platform && <span className="text-xs text-[#6A6C6A]">{sc.platform}</span>}
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${SCRIPT_STATUS_COLORS[sc.status] ?? "bg-gray-100 text-gray-600"}`}>
                                      {sc.status?.replace("_", " ")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {shoot.assets.length > 0 && (
                              <div className="space-y-1">
                                <p className="text-xs font-semibold text-[#6A6C6A] uppercase tracking-wide mt-2 mb-1 flex items-center gap-1.5">
                                  <Package className="w-3 h-3" /> Assets
                                </p>
                                {shoot.assets.map((a) => (
                                  <div key={a.id} className="flex items-center gap-2 py-1.5 px-3 rounded-xl bg-white border border-[rgba(14,15,12,0.06)]">
                                    <span className="text-sm text-[#0E0F0C] flex-1 truncate">{a.name}</span>
                                    <span className="text-xs text-[#6A6C6A]">{a.type}</span>
                                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${ASSET_STATUS_COLORS[a.status] ?? "bg-gray-100 text-gray-600"}`}>
                                      {a.status}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
