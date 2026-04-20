import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db/prisma";
import { InvoiceStatus } from "@prisma/client";
import { startOfMonth, subMonths, format } from "date-fns";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();

    // ── Revenue trend: last 6 months from invoices ────────────────────────
    const revenueTrend = await Promise.all(
      Array.from({ length: 6 }, (_, i) => {
        const monthStart = startOfMonth(subMonths(now, 5 - i));
        const monthEnd = startOfMonth(subMonths(now, 4 - i));
        return prisma.invoice
          .aggregate({
            where: {
              status: InvoiceStatus.PAID,
              paidDate: { gte: monthStart, lt: monthEnd },
            },
            _sum: { amount: true },
          })
          .then((res) => ({
            label: format(monthStart, "MMM"),
            value: Number(res._sum.amount ?? 0),
            color: "#9FE870",
          }));
      })
    );

    // ── Invoice status breakdown ──────────────────────────────────────────
    const invoiceCounts = await prisma.invoice.groupBy({
      by: ["status"],
      _count: true,
      _sum: { amount: true },
    });

    const statusColors: Record<string, string> = {
      PAID: "#9FE870",
      SENT: "#60a5fa",
      OVERDUE: "#f87171",
      DRAFT: "#d1d5db",
      CANCELLED: "#9ca3af",
    };

    const invoiceStatus = invoiceCounts.map((s) => ({
      label: s.status.charAt(0) + s.status.slice(1).toLowerCase(),
      value: s._count,
      amount: Number(s._sum.amount ?? 0),
      color: statusColors[s.status] || "#d1d5db",
    }));

    // ── Financial summary ─────────────────────────────────────────────────
    const [paidSum, sentSum, overdueSum] = await Promise.all([
      prisma.invoice.aggregate({ where: { status: InvoiceStatus.PAID }, _sum: { amount: true } }),
      prisma.invoice.aggregate({ where: { status: InvoiceStatus.SENT }, _sum: { amount: true } }),
      prisma.invoice.aggregate({ where: { status: InvoiceStatus.OVERDUE }, _sum: { amount: true } }),
    ]);

    const totalRevenue = Number(paidSum._sum.amount ?? 0);
    const outstanding = Number(sentSum._sum.amount ?? 0);
    const overdue = Number(overdueSum._sum.amount ?? 0);
    const invoiceTotal = totalRevenue + outstanding;
    const collectionRate = invoiceTotal > 0 ? Math.round((totalRevenue / invoiceTotal) * 100) : 0;

    // ── Shoot stats ───────────────────────────────────────────────────────
    const shootStats = await prisma.shoot.groupBy({
      by: ["status"],
      _count: true,
    });

    const shootByStatus: Record<string, number> = {};
    for (const s of shootStats) shootByStatus[s.status] = s._count;

    const shootsThisMonth = await prisma.shoot.count({
      where: { date: { gte: startOfMonth(now) } },
    });

    // ── Task completion ────────────────────────────────────────────────────
    const taskStats = await prisma.task.groupBy({ by: ["status"], _count: true });
    const taskByStatus: Record<string, number> = {};
    for (const t of taskStats) taskByStatus[t.status] = t._count;
    const totalTasks = Object.values(taskByStatus).reduce((a, b) => a + b, 0);
    const completedTasks = taskByStatus["COMPLETED"] ?? 0;

    const taskProgress = [
      { label: "Completed", value: completedTasks, total: totalTasks, status: "completed", color: "#9FE870" },
      { label: "In Progress", value: taskByStatus["IN_PROGRESS"] ?? 0, total: totalTasks, status: "in-progress", color: "#60a5fa" },
      { label: "To Do", value: taskByStatus["TODO"] ?? 0, total: totalTasks, status: "pending", color: "#fbbf24" },
    ];

    // ── Reels / content stats ──────────────────────────────────────────────
    const reelStats = await prisma.reel.groupBy({ by: ["videoStatus"], _count: true });
    const reelByStatus: Record<string, number> = {};
    for (const r of reelStats) reelByStatus[r.videoStatus ?? "unknown"] = r._count;

    const reelStatusColors: Record<string, string> = {
      posted: "#9FE870",
      Posted: "#9FE870",
      completed: "#9FE870",
      delivered: "#60a5fa",
      in_qc: "#a78bfa",
      in_editing: "#fbbf24",
      stashed: "#34d399",
      not_started: "#d1d5db",
    };

    const reelDistribution = Object.entries(reelByStatus).map(([status, count]) => ({
      label: status === "not_started" ? "Not Started" : status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " "),
      value: count,
      color: reelStatusColors[status] || "#d1d5db",
    }));

    // ── Client stats ──────────────────────────────────────────────────────
    const totalClients = await prisma.client.count({ where: { isActive: true, isClosed: false } });
    const totalStaff = await prisma.user.count({ where: { isActive: true, role: { not: "CLIENT" } } });

    // ── Attendance this month ─────────────────────────────────────────────
    const attendanceStats = await prisma.attendance.groupBy({
      by: ["status"],
      where: { date: { gte: startOfMonth(now) } },
      _count: true,
    });
    const attendanceByStatus: Record<string, number> = {};
    for (const a of attendanceStats) attendanceByStatus[a.status] = a._count;

    // ── Shoot timeline (last 6 months, count of shoots) ───────────────────
    const shootTimeline = await Promise.all(
      Array.from({ length: 6 }, (_, i) => {
        const monthStart = startOfMonth(subMonths(now, 5 - i));
        const monthEnd = startOfMonth(subMonths(now, 4 - i));
        return prisma.shoot
          .count({ where: { date: { gte: monthStart, lt: monthEnd } } })
          .then((count) => ({
            label: format(monthStart, "MMM"),
            value: count,
            color: "#163300",
          }));
      })
    );

    return NextResponse.json({
      revenueTrend,
      invoiceStatus,
      financialSummary: {
        totalRevenue,
        outstanding,
        overdue,
        collectionRate,
      },
      shootStats: {
        ...shootByStatus,
        thisMonth: shootsThisMonth,
        timeline: shootTimeline,
      },
      taskProgress,
      reelDistribution,
      summary: {
        totalClients,
        totalStaff,
        completedTasks,
        totalTasks,
      },
      attendanceThisMonth: attendanceByStatus,
    });
  } catch (error) {
    console.error("[analytics]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
