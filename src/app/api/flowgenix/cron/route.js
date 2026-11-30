import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runAgentOrchestrator } from "@/app/workspace/[workspaceId]/flowgenix/_lib/agent-orchestrator";

/**
 * POST /api/flowgenix/cron
 * Executes enabled AgentSchedule tasks for a workspace (or all workspaces if called by cron).
 */
export async function POST(req) {
  try {
    const authHeader = req.headers.get("authorization") || "";
    const expectedSecret = process.env.API_SECRET || process.env.INTERNAL_SERVICE_SECRET;
    const body = await req.json().catch(() => ({}));

    if (expectedSecret && authHeader !== `Bearer ${expectedSecret}` && !body.workspaceId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const where = {
      enabled: true,
      ...(body.scheduleId ? { id: body.scheduleId } : {}),
      ...(body.workspaceId ? { workspaceId: body.workspaceId } : {}),
    };

    const schedules = await db.agentSchedule.findMany({ where, take: 20 });
    const results = [];

    for (const sched of schedules) {
      try {
        const res = await runAgentOrchestrator({
          workspaceId: sched.workspaceId,
          model: "agent/main",
          messages: [{ role: "user", content: sched.prompt }],
          stream: false,
        });

        let outputText = "";
        const respObj = res?.response;
        if (respObj && typeof respObj.json === "function") {
          const data = await respObj.json().catch(() => null);
          outputText = data?.choices?.[0]?.message?.content || "";
        }

        await db.agentSchedule.update({
          where: { id: sched.id },
          data: {
            lastRunAt: new Date(),
            lastOutput: outputText.slice(0, 4000),
          },
        });

        results.push({ id: sched.id, name: sched.name, ok: true, outputLength: outputText.length });
      } catch (err) {
        results.push({ id: sched.id, name: sched.name, ok: false, error: err.message });
      }
    }

    return NextResponse.json({ success: true, executed: results.length, results });
  } catch (error) {
    console.error("[FlowGenix Cron Error]", error);
    return NextResponse.json({ error: error.message || "Cron execution failed" }, { status: 500 });
  }
}
