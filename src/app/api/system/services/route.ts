import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { checkServiceHealth } from "@/lib/system/service-health";

export const dynamic = "force-dynamic";

/**
 * Live connectivity status of external integrations (S3, Redis, Resend, Ably)
 * for the Settings → System tab. Director-only, matching that page.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "DIRECTOR") {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const services = await checkServiceHealth();
  return NextResponse.json({
    success: true,
    data: { services, checkedAt: new Date().toISOString() },
  });
}
