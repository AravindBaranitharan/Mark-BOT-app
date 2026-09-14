import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { hasPermission } from "@/lib/rbac/guard";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Return empty array for now since we're not storing custom team types in DB yet
    // The predefined types are handled in the frontend
    return NextResponse.json({
      success: true,
      data: [],
    });
  } catch (error) {
    logger.error("Team types fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors can create team types
    if (!hasPermission(userRole, "MANAGE_TEAM_TYPES")) {
      return NextResponse.json(
        { success: false, error: "Only directors can create team types" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { name, description, color } = body;

    // For now, return a mock response since we're not storing in DB yet
    // In a real implementation, you would save this to a team_types table
    const newTeamType = {
      id: `custom-${Date.now()}`,
      name,
      description,
      color: color || "#3B82F6",
    };

    return NextResponse.json({
      success: true,
      data: newTeamType,
      message: "Team type created successfully",
    });
  } catch (error) {
    logger.error("Team type creation error:", error);

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
