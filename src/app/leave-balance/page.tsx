"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarDays, CheckCircle2, XCircle, Clock, Users } from "lucide-react";
import { toast } from "sonner";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface LeaveBalance {
  paidLeavesUsed: number;
  unpaidLeavesUsed: number;
  remainingPaidLeaves: number;
  allowance?: number;
  carriedOver?: number;
  totalLeavesUsed: number;
  year: number;
  month: number;
}

interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface StaffBalance {
  user: StaffMember;
  balance: LeaveBalance | null;
}

export default function LeaveBalancePage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const isAdmin = ["DIRECTOR", "PROJECT_MANAGER"].includes(role);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [ownBalance, setOwnBalance] = useState<LeaveBalance | null>(null);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffBalances, setStaffBalances] = useState<StaffBalance[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchOwnBalance = useCallback(async () => {
    const res = await fetch(`/api/leave-balance?year=${year}&month=${month}`);
    const data = await res.json();
    if (data.success) setOwnBalance(data.data);
  }, [year, month]);

  const fetchStaffBalances = useCallback(async (staff: StaffMember[]) => {
    const results = await Promise.all(
      staff.map(async (u) => {
        const res = await fetch(`/api/leave-balance?userId=${u.id}&year=${year}&month=${month}`);
        const data = await res.json();
        return { user: u, balance: data.success ? data.data : null };
      })
    );
    setStaffBalances(results);
  }, [year, month]);

  useEffect(() => {
    if (!session?.user?.id) return;
    setLoading(true);
    if (isAdmin) {
      fetch("/api/staff")
        .then((r) => r.json())
        .then((d) => {
          const list: StaffMember[] = (d.data || d.staff || []).filter(
            (u: any) => u.role !== "CLIENT" && u.role !== "UNASSIGNED"
          );
          setStaffList(list);
          return fetchStaffBalances(list);
        })
        .finally(() => setLoading(false));
    } else {
      fetchOwnBalance().finally(() => setLoading(false));
    }
  }, [session?.user?.id, isAdmin, fetchOwnBalance, fetchStaffBalances]);

  const years = [now.getFullYear() - 1, now.getFullYear()];

  return (
    <DashboardLayout loading={loading} skeleton={<div className="h-48 bg-white rounded-2xl animate-pulse" />}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">HR</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Leave Balance</h1>
            <p className="text-sm text-[#6A6C6A] mt-0.5">2 paid leaves per month per staff member. Unused leaves carry over to the following months until the end of the year</p>
          </div>
          <div className="flex gap-2">
            <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
              <SelectTrigger className="h-9 rounded-xl border-[rgba(14,15,12,0.15)] w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m, i) => (
                  <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="h-9 rounded-xl border-[rgba(14,15,12,0.15)] w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isAdmin ? (
          /* Admin view — table of all staff */
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden">
            {staffBalances.length === 0 ? (
              <div className="py-16 text-center">
                <Users className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
                <p className="text-sm font-medium text-[#0E0F0C]">No staff found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[560px]">
                  <div className="grid grid-cols-12 gap-2 px-4 py-3 border-b border-[rgba(14,15,12,0.06)] text-xs font-semibold text-[#6A6C6A] uppercase tracking-wide">
                    <div className="col-span-4">Staff Member</div>
                    <div className="col-span-2 text-center">Paid Used</div>
                    <div className="col-span-2 text-center">Remaining</div>
                    <div className="col-span-2 text-center">Unpaid</div>
                    <div className="col-span-2 text-center">Status</div>
                  </div>
                  {staffBalances.map(({ user, balance }) => {
                    const paidUsed = balance?.paidLeavesUsed ?? 0;
                    const allowance = balance?.allowance ?? 2;
                    const carried = balance?.carriedOver ?? 0;
                    const remaining = balance?.remainingPaidLeaves ?? allowance;
                    const unpaid = balance?.unpaidLeavesUsed ?? 0;
                    const overLimit = paidUsed > allowance;
                    return (
                      <div key={user.id} className="grid grid-cols-12 gap-2 px-4 py-3.5 border-b border-[rgba(14,15,12,0.04)] hover:bg-[rgba(22,51,0,0.02)] transition-colors items-center last:border-0">
                        <div className="col-span-4">
                          <p className="text-sm font-medium text-[#0E0F0C]">{user.name}</p>
                          <p className="text-xs text-[#6A6C6A]">{user.role?.replace("_", " ")}</p>
                        </div>
                        <div className="col-span-2 text-center">
                          <span className={`text-sm font-semibold ${paidUsed > 0 ? "text-amber-600" : "text-[#0E0F0C]"}`}>{paidUsed}</span>
                          <span className="text-xs text-[#6A6C6A]"> / {allowance}</span>
                          {carried > 0 && (
                            <p className="text-[11px] text-[#6A6C6A]">{carried} carried over</p>
                          )}
                        </div>
                        <div className="col-span-2 text-center">
                          <span className={`text-sm font-semibold ${remaining === 0 ? "text-red-600" : "text-[#163300]"}`}>{remaining}</span>
                        </div>
                        <div className="col-span-2 text-center">
                          <span className={`text-sm font-semibold ${unpaid > 0 ? "text-red-600" : "text-[#6A6C6A]"}`}>{unpaid}</span>
                        </div>
                        <div className="col-span-2 text-center">
                          {overLimit ? (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-red-100 text-red-700">Over limit</span>
                          ) : remaining > 0 ? (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#9FE870]/30 text-[#163300]">OK</span>
                          ) : (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Exhausted</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Own balance view — cards */
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              {
                label: "Paid Used",
                value: ownBalance?.paidLeavesUsed ?? "—",
                sub: `of ${ownBalance?.allowance ?? 2} allowed${
                  (ownBalance?.carriedOver ?? 0) > 0
                    ? ` (${ownBalance?.carriedOver} carried over)`
                    : ""
                }`,
                icon: CheckCircle2,
                color: (ownBalance?.paidLeavesUsed ?? 0) > 0 ? "bg-amber-50" : "bg-[rgba(22,51,0,0.06)]",
                textColor: (ownBalance?.paidLeavesUsed ?? 0) > 0 ? "text-amber-600" : "text-[#163300]",
              },
              {
                label: "Paid Remaining",
                value: ownBalance?.remainingPaidLeaves ?? "—",
                sub: "available this month",
                icon: CalendarDays,
                color: (ownBalance?.remainingPaidLeaves ?? 1) === 0 ? "bg-red-50" : "bg-[rgba(22,51,0,0.06)]",
                textColor: (ownBalance?.remainingPaidLeaves ?? 1) === 0 ? "text-red-600" : "text-[#163300]",
              },
              {
                label: "Unpaid Used",
                value: ownBalance?.unpaidLeavesUsed ?? "—",
                sub: "deducted from salary",
                icon: XCircle,
                color: (ownBalance?.unpaidLeavesUsed ?? 0) > 0 ? "bg-red-50" : "bg-[rgba(22,51,0,0.06)]",
                textColor: (ownBalance?.unpaidLeavesUsed ?? 0) > 0 ? "text-red-600" : "text-[#163300]",
              },
              {
                label: "Total Leaves",
                value: ownBalance?.totalLeavesUsed ?? "—",
                sub: `in ${MONTHS[(ownBalance?.month ?? month) - 1]} ${ownBalance?.year ?? year}`,
                icon: Clock,
                color: "bg-[rgba(22,51,0,0.06)]",
                textColor: "text-[#163300]",
              },
            ].map(({ label, value, sub, icon: Icon, color, textColor }) => (
              <div key={label} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
                <div className={`w-9 h-9 rounded-xl ${color} flex items-center justify-center mb-3`}>
                  <Icon className={`w-4 h-4 ${textColor}`} />
                </div>
                <p className="text-2xl font-bold text-[#0E0F0C]">{value}</p>
                <p className="text-xs font-medium text-[#0E0F0C] mt-0.5">{label}</p>
                <p className="text-xs text-[#6A6C6A]">{sub}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
