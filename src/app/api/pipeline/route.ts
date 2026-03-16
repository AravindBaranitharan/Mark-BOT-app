import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { pipelineService, taskService } from "@/lib/db/services";
import {
  getCachedPipelineByUser,
  setCachedPipelineByUser,
  getCachedPipelineByClient,
  setCachedPipelineByClient,
} from "@/lib/cache/pipeline";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get("clientId");
    const userId = searchParams.get("userId");

    if (userId) {
      const cached = await getCachedPipelineByUser(userId);
      if (cached != null) {
        return NextResponse.json({ success: true, data: cached });
      }
      const tasks = await taskService.findAll(userId);
      await setCachedPipelineByUser(userId, tasks);
      return NextResponse.json({ success: true, data: tasks });
    }

    if (clientId) {
      const cached = await getCachedPipelineByClient(clientId);
      if (cached != null) {
        return NextResponse.json({ success: true, data: cached });
      }
      const pipelines = await pipelineService.findByClient(clientId);
      await setCachedPipelineByClient(clientId, pipelines);
      return NextResponse.json({
        success: true,
        data: pipelines,
      });
    }

    const effectiveUserId = session.user.id;
    const cached = await getCachedPipelineByUser(effectiveUserId);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }
    const tasks = await taskService.findAll(effectiveUserId);
    await setCachedPipelineByUser(effectiveUserId, tasks);
    return NextResponse.json({
      success: true,
      data: tasks,
    });
  } catch (error) {
    logger.error("Pipeline fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
