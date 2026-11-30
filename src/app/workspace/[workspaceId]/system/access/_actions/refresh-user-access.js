'use server';

import { db } from "@/lib/db";
import { ensureWorkspaceAccess } from "@/lib/auth-utils";

export async function refreshUserAccessAction(workspaceId, userId) {
  try {
    await ensureWorkspaceAccess(workspaceId);
    if (!userId) {
      return { success: false, error: "User ID is required" };
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        displayName: true,
        username: true,
        email: true,
        avatar: true,
        isActive: true,
        role: true,
        roles: {
          select: {
            id: true,
            title: true,
            color: true,
            permissions: true,
          },
        },
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      return { success: false, error: "User not found" };
    }

    const permissionCount = new Set(
      (user.roles || []).flatMap((r) => (r.permissions || []).map((p) => p.id || p.value))
    ).size;

    return {
      success: true,
      data: user,
      permissionCount,
    };
  } catch (error) {
    console.error("[refreshUserAccessAction] Error:", error);
    return {
      success: false,
      error: error.message || "Failed to refresh user details",
    };
  }
}
