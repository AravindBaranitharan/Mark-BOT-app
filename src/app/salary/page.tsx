"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Plus, Wallet, TrendingDown, AlertCircle, CheckCircle2,
  Loader2, Trash2, IndianRupee, Users,
} from "lucide-react";
import { format } from "date-fns";
import { computeLop, LOP_DAYS_IN_MONTH } from "@/lib/salary/lop";

const rs = (n: number) =>
  `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface SalaryRecord {
  id: string;
  year: number;
  month: number;
  baseSalary: number;
  advances: number;
  deductions: number; // LOP deduction + other deductions
  netSalary: number;
  leavesTaken: number;
  lopDays: number;
  lopDeduction: number;
  paidOn?: string | null;
  notes?: string | null;
  user: { id: string; name: string; email: string; salary?: string; position?: string };
}

interface LeavePreview {
  paidLeaves: number;
  lopDays: number;
  totalLeaves: number;
  unapprovedAbsentDays: number;
  unapprovedPaidDays: number;
  unapprovedLopDays: number;
  allowance: number;
  carriedOver: number;
  monthlySalary: number | null;
  /** The saved record for this month has its Loss of Pay waived */
  lopWaived?: boolean;
}

interface SalaryAdvance {
  id: string;
  amount: number;
  reason?: string | null;
  date: string;
  repaidOn?: string | null;
  notes?: string | null;
  user: { id: string; name: string; email: string };
  approvedBy?: { id: string; name: string } | null;
}

interface StaffUser {
  id: string;
  name?: string | null;
  email: string;
  salary?: string | null;
  position?: string | null;
}

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

export default function SalaryPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<SalaryRecord[]>([]);
  const [advances, setAdvances] = useState<SalaryAdvance[]>([]);
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedUserId, setSelectedUserId] = useState("all");

  // Create salary record dialog
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordSaving, setRecordSaving] = useState(false);
  const [rForm, setRForm] = useState({
    userId: "", year: String(new Date().getFullYear()),
    month: String(new Date().getMonth() + 1),
    baseSalary: "", advances: "0", deductions: "0", paidOn: "", notes: "",
  });
  // Leave taken that month (paid vs Loss of Pay) for the selected staff/month
  const [leave, setLeave] = useState<LeavePreview | null>(null);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [applyLop, setApplyLop] = useState(true);

  // Create advance dialog
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [advanceSaving, setAdvanceSaving] = useState(false);
  const [aForm, setAForm] = useState({ userId: "", amount: "", reason: "", date: format(new Date(), "yyyy-MM-dd"), notes: "" });

  const userRole = (session?.user as any)?.role as UserRole;
  const canAccess = userRole === UserRole.DIRECTOR || userRole === UserRole.ACCOUNTANT;

  useEffect(() => {
    if (status === "authenticated" && !canAccess) router.replace("/dashboard");
  }, [status, canAccess, router]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ year: String(selectedYear) });
    if (selectedUserId !== "all") params.set("userId", selectedUserId);
    const res = await fetch(`/api/salary?${params}`);
    const data = await res.json();
    if (data.success) {
      setRecords(data.records || []);
      setAdvances(data.advances || []);
    }
    setLoading(false);
  }, [selectedYear, selectedUserId]);

  const fetchStaff = useCallback(async () => {
    const res = await fetch("/api/staff");
    const data = await res.json();
    setStaff(data.data || data.staff || []);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { if (canAccess) fetchStaff(); }, [canAccess, fetchStaff]);

  // Load leave / LOP days whenever staff, year or month changes in the dialog
  useEffect(() => {
    if (!recordOpen || !rForm.userId) {
      setLeave(null);
      return;
    }
    let cancelled = false;
    setLeaveLoading(true);
    setLeave(null);
    // A waiver applies to one staff member and month only; never carry it over
    setApplyLop(true);
    const params = new URLSearchParams({
      userId: rForm.userId, year: rForm.year, month: rForm.month,
    });
    fetch(`/api/salary/lop-preview?${params}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.success) {
          setLeave(d.data);
          // Reopening a month a Director already waived must start waived, not re-apply the deduction
          setApplyLop(!d.data.lopWaived);
          // Pre-fill the salary from the staff profile if nothing is typed yet
          if (d.data.monthlySalary != null) {
            setRForm((f) => (f.baseSalary === "" ? { ...f, baseSalary: String(d.data.monthlySalary) } : f));
          }
        } else {
          setLeave(null);
          toast.error(d.error || "Could not load leave details");
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLeave(null);
        toast.error("Could not load leave details. Check your connection and reselect the staff member.");
      })
      .finally(() => { if (!cancelled) setLeaveLoading(false); });
    return () => { cancelled = true; };
  }, [recordOpen, rForm.userId, rForm.year, rForm.month]);

  const breakdown = computeLop({
    monthlySalary: parseFloat(rForm.baseSalary || "0"),
    lopDays: applyLop ? leave?.lopDays ?? 0 : 0,
    advances: parseFloat(rForm.advances || "0"),
    otherDeductions: parseFloat(rForm.deductions || "0"),
  });

  const handleCreateRecord = async () => {
    if (!rForm.userId || !rForm.baseSalary) { toast.error("Staff and base salary required"); return; }
    setRecordSaving(true);
    const res = await fetch("/api/salary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...rForm, applyLop }),
    });
    const data = await res.json();
    setRecordSaving(false);
    if (data.success) {
      toast.success("Salary record saved");
      setRecordOpen(false);
      setApplyLop(true);
      setRForm({ userId: "", year: String(selectedYear), month: String(new Date().getMonth() + 1), baseSalary: "", advances: "0", deductions: "0", paidOn: "", notes: "" });
      fetchData();
    } else {
      toast.error(data.error || "Failed to save");
    }
  };

  const handleCreateAdvance = async () => {
    if (!aForm.userId || !aForm.amount || !aForm.date) { toast.error("Staff, amount and date required"); return; }
    setAdvanceSaving(true);
    const res = await fetch("/api/salary/advances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(aForm),
    });
    const data = await res.json();
    setAdvanceSaving(false);
    if (data.success) {
      toast.success("Advance recorded");
      setAdvanceOpen(false);
      setAForm({ userId: "", amount: "", reason: "", date: format(new Date(), "yyyy-MM-dd"), notes: "" });
      fetchData();
    } else {
      toast.error(data.error || "Failed to save");
    }
  };

  const handleMarkRepaid = async (id: string) => {
    const res = await fetch(`/api/salary/advances/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repaidOn: new Date().toISOString() }),
    });
    if (res.ok) {
      toast.success("Marked as repaid");
      fetchData();
    }
  };

  const handleDeleteAdvance = async (id: string) => {
    if (!confirm("Delete this advance record?")) return;
    const res = await fetch(`/api/salary/advances/${id}`, { method: "DELETE" });
    if (res.ok) { toast.success("Deleted"); fetchData(); }
  };

  const totalPayroll = records.reduce((sum, r) => sum + Number(r.netSalary), 0);
  const totalAdvances = advances.filter((a) => !a.repaidOn).reduce((sum, a) => sum + Number(a.amount), 0);
  const paidCount = records.filter((r) => r.paidOn).length;

  const years = Array.from({ length: 3 }, (_, i) => new Date().getFullYear() - i);

  if (!canAccess && status === "authenticated") return null;

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Salary & Advances</h1>
            <p className="text-sm text-muted-foreground mt-1">Track monthly payroll and staff advances</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setAdvanceOpen(true)}>
              <TrendingDown className="h-4 w-4 mr-2" />
              Record Advance
            </Button>
            <Button onClick={() => setRecordOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Add Salary Record
            </Button>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "Total Payroll", value: `Rs. ${totalPayroll.toLocaleString()}`, icon: IndianRupee, color: "bg-primary/10 text-primary" },
            { label: "Records", value: records.length, icon: Users, color: "bg-blue-100 text-blue-700" },
            { label: "Paid", value: paidCount, icon: CheckCircle2, color: "bg-green-100 text-green-700" },
            { label: "Outstanding Advances", value: `Rs. ${totalAdvances.toLocaleString()}`, icon: AlertCircle, color: "bg-amber-100 text-amber-700" },
          ].map(({ label, value, icon: Icon, color }) => (
            <Card key={label} className="border border-border/80">
              <CardContent className="flex items-center gap-3 p-4">
                <div className={`flex h-10 w-10 items-center justify-center rounded-full ${color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="text-xl font-bold">{value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(parseInt(v))}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={selectedUserId} onValueChange={setSelectedUserId}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="All staff" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Staff</SelectItem>
              {staff.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Tabs defaultValue="records">
          <TabsList>
            <TabsTrigger value="records">Salary Records</TabsTrigger>
            <TabsTrigger value="advances">
              Advances
              {advances.filter((a) => !a.repaidOn).length > 0 && (
                <Badge variant="destructive" className="ml-2 h-5 w-5 p-0 flex items-center justify-center text-xs">
                  {advances.filter((a) => !a.repaidOn).length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="records" className="mt-4">
            <Card className="border border-border/80">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff</TableHead>
                      <TableHead>Month</TableHead>
                      <TableHead className="text-right">Base</TableHead>
                      <TableHead className="text-right">Leaves / LOP</TableHead>
                      <TableHead className="text-right">LOP deduction</TableHead>
                      <TableHead className="text-right">Other deductions</TableHead>
                      <TableHead className="text-right">Advances</TableHead>
                      <TableHead className="text-right">Net</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-16 text-muted-foreground">
                          <Wallet className="h-10 w-10 mx-auto mb-3 opacity-30" />
                          <p className="text-sm">No salary records for {selectedYear}</p>
                        </TableCell>
                      </TableRow>
                    ) : records.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <p className="font-medium text-sm">{r.user.name || r.user.email}</p>
                          {r.user.position && <p className="text-xs text-muted-foreground">{r.user.position}</p>}
                        </TableCell>
                        <TableCell className="text-sm">{MONTHS[r.month - 1]} {r.year}</TableCell>
                        <TableCell className="text-right text-sm">Rs. {Number(r.baseSalary).toLocaleString()}</TableCell>
                        <TableCell className="text-right text-sm">
                          {r.leavesTaken} / <span className={r.lopDays > 0 ? "text-red-600 font-medium" : ""}>{r.lopDays}</span>
                        </TableCell>
                        <TableCell className="text-right text-sm text-red-600">
                          {Number(r.lopDeduction) > 0 ? `- ${rs(Number(r.lopDeduction))}` : "—"}
                        </TableCell>
                        <TableCell className="text-right text-sm text-red-600">
                          {Number(r.deductions) - Number(r.lopDeduction) > 0
                            ? `- ${rs(Number(r.deductions) - Number(r.lopDeduction))}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right text-sm text-amber-600">
                          {Number(r.advances) > 0 ? `- ${rs(Number(r.advances))}` : "—"}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-sm">{rs(Number(r.netSalary))}</TableCell>
                        <TableCell>
                          {r.paidOn ? (
                            <Badge className="bg-green-100 text-green-700 border-0 text-xs">
                              Paid {format(new Date(r.paidOn), "dd MMM")}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">Pending</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="advances" className="mt-4">
            <Card className="border border-border/80">
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {advances.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-16 text-muted-foreground">
                          <TrendingDown className="h-10 w-10 mx-auto mb-3 opacity-30" />
                          <p className="text-sm">No advance records</p>
                        </TableCell>
                      </TableRow>
                    ) : advances.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium text-sm">{a.user.name || a.user.email}</TableCell>
                        <TableCell className="text-sm">{format(new Date(a.date), "dd MMM yyyy")}</TableCell>
                        <TableCell className="text-right font-semibold text-sm">Rs. {Number(a.amount).toLocaleString()}</TableCell>
                        <TableCell className="text-sm text-muted-foreground max-w-48 truncate">{a.reason || "—"}</TableCell>
                        <TableCell>
                          {a.repaidOn ? (
                            <Badge className="bg-green-100 text-green-700 border-0 text-xs">
                              Repaid {format(new Date(a.repaidOn), "dd MMM")}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-red-600 border-red-300">Outstanding</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {!a.repaidOn && (
                              <Button size="sm" variant="ghost" className="h-7 text-xs text-green-700 hover:bg-green-50" onClick={() => handleMarkRepaid(a.id)}>
                                Repaid
                              </Button>
                            )}
                            {userRole === UserRole.DIRECTOR && (
                              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteAdvance(a.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Add Salary Record Dialog */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Salary Record</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Staff Member</Label>
              {/* Clearing baseSalary lets the new staff member's profile salary pre-fill */}
              <Select value={rForm.userId} onValueChange={(v) => setRForm((f) => ({ ...f, userId: v, baseSalary: "" }))}>
                <SelectTrigger><SelectValue placeholder="Select staff" /></SelectTrigger>
                <SelectContent>
                  {staff.map((u) => <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Year</Label>
                <Select value={rForm.year} onValueChange={(v) => setRForm((f) => ({ ...f, year: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Month</Label>
                <Select value={rForm.month} onValueChange={(v) => setRForm((f) => ({ ...f, month: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{MONTHS.map((m, i) => <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Base Salary (Rs.)</Label>
              <Input type="number" placeholder="e.g. 35000" value={rForm.baseSalary} onChange={(e) => setRForm((f) => ({ ...f, baseSalary: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Advances deducted</Label>
                <Input type="number" placeholder="0" value={rForm.advances} onChange={(e) => setRForm((f) => ({ ...f, advances: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Other deductions</Label>
                <Input type="number" placeholder="0" value={rForm.deductions} onChange={(e) => setRForm((f) => ({ ...f, deductions: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Paid on (optional)</Label>
              <Input type="date" value={rForm.paidOn} onChange={(e) => setRForm((f) => ({ ...f, paidOn: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input placeholder="Optional notes" value={rForm.notes} onChange={(e) => setRForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
            {rForm.baseSalary && (
              <div className="rounded-lg bg-muted/50 p-3 text-sm space-y-1.5">
                <div className="flex justify-between"><span className="text-muted-foreground">Monthly salary</span><span>{rs(breakdown.monthlySalary)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Per-day salary (÷ {LOP_DAYS_IN_MONTH})</span><span>{rs(breakdown.perDaySalary)}</span></div>
                {rForm.userId && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Leaves taken</span>
                      <span>
                        {leaveLoading || !leave ? "…" : `${leave.totalLeaves} (${leave.paidLeaves} paid, ${leave.lopDays} LOP)`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Paid leave allowed</span>
                      <span>
                        {leaveLoading || !leave ? "…" : `${leave.allowance} day${leave.allowance === 1 ? "" : "s"}${leave.carriedOver > 0 ? ` (incl. ${leave.carriedOver} carried over)` : ""}`}
                      </span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-red-600">
                  <span>LOP deduction ({breakdown.lopDays} day{breakdown.lopDays === 1 ? "" : "s"})</span>
                  <span>- {rs(breakdown.lopDeduction)}</span>
                </div>
                {breakdown.otherDeductions > 0 && (
                  <div className="flex justify-between text-red-600"><span>Other deductions</span><span>- {rs(breakdown.otherDeductions)}</span></div>
                )}
                {breakdown.advances > 0 && (
                  <div className="flex justify-between text-amber-600"><span>Advances</span><span>- {rs(breakdown.advances)}</span></div>
                )}
                <div className="flex justify-between border-t pt-1.5 font-semibold">
                  <span>Net salary</span><span>{rs(breakdown.netSalary)}</span>
                </div>
                {leave && leave.unapprovedAbsentDays > 0 && (
                  <p className="rounded bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800">
                    {leave.unapprovedAbsentDays} day{leave.unapprovedAbsentDays === 1 ? "" : "s"} marked Absent with no
                    leave request. {leave.unapprovedPaidDays} used the paid allowance and {leave.unapprovedLopDays} count as
                    Loss of Pay.
                  </p>
                )}
                {userRole === UserRole.DIRECTOR && leave && leave.lopDays > 0 && (
                  <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <Switch checked={applyLop} onCheckedChange={setApplyLop} />
                    Apply LOP deduction (Director can waive)
                  </label>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecordOpen(false)}>Cancel</Button>
            {/* Net shown excludes LOP until leave details load, so don't allow saving blind */}
            <Button onClick={handleCreateRecord} disabled={recordSaving || leaveLoading || !leave}>
              {recordSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Advance Dialog */}
      <Dialog open={advanceOpen} onOpenChange={setAdvanceOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Record Salary Advance</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Staff Member</Label>
              <Select value={aForm.userId} onValueChange={(v) => setAForm((f) => ({ ...f, userId: v }))}>
                <SelectTrigger><SelectValue placeholder="Select staff" /></SelectTrigger>
                <SelectContent>
                  {staff.map((u) => <SelectItem key={u.id} value={u.id}>{u.name || u.email}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Amount (Rs.)</Label>
              <Input type="number" placeholder="e.g. 5000" value={aForm.amount} onChange={(e) => setAForm((f) => ({ ...f, amount: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={aForm.date} onChange={(e) => setAForm((f) => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Input placeholder="e.g. Medical emergency" value={aForm.reason} onChange={(e) => setAForm((f) => ({ ...f, reason: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdvanceOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateAdvance} disabled={advanceSaving}>
              {advanceSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Record Advance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
