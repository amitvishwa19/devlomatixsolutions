import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { db } from "@/lib/db";

function sanitizeToolPart(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32) || "tool";
}

export async function buildHermesContextPrompt({ workspaceId, agentId, userId }) {
  if (!workspaceId) return { contextPrompt: "", memories: [], skills: [] };

  const [memories, skills] = await Promise.all([
    db.agentMemory.findMany({
      where: {
        workspaceId,
        OR: [
          { scope: "WORKSPACE" },
          ...(userId ? [{ scope: "USER", userId }] : []),
          ...(agentId ? [{ scope: "AGENT", agentId }] : []),
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 25,
    }).catch(() => []),
    db.agentSkill.findMany({
      where: { workspaceId, enabled: true },
      orderBy: [{ usageCount: "desc" }, { updatedAt: "desc" }],
      select: { id: true, name: true, description: true, tags: true },
      take: 40,
    }).catch(() => []),
  ]);

  const parts = [];

  if (memories.length > 0) {
    const memLines = memories
      .map((m) => `- [${m.scope}] ${m.key}: ${m.content}`)
      .join("\n");
    parts.push(`--- PERSISTENT MEMORY ---\n${memLines}`);
  }

  if (skills.length > 0) {
    const skillLines = skills
      .map((s) => `- ${s.name}: ${s.description}`)
      .join("\n");
    parts.push(
      `--- AVAILABLE SKILLS (call load_skill with skill name before applying) ---\n${skillLines}`,
    );
  }

  parts.push(
    `--- SELF-IMPROVEMENT ---\nWhen you discover important user preferences or facts, save them with memory_save. When you solve a repeatable multi-step workflow, save it with save_skill for future reuse.`,
  );

  return {
    contextPrompt: parts.join("\n\n"),
    memories,
    skills,
  };
}

export async function loadMcpTools(workspaceId) {
  if (!workspaceId) return [];
  const servers = await db.agentMcpServer.findMany({
    where: { workspaceId, enabled: true },
  }).catch(() => []);

  if (!servers.length) return [];

  const dynamicTools = [];

  await Promise.all(
    servers.map(async (srv) => {
      try {
        const headers = {
          "Content-Type": "application/json",
          ...(srv.headers && typeof srv.headers === "object" ? srv.headers : {}),
        };
        const listRes = await fetch(srv.url, {
          method: "POST",
          headers,
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
          signal: AbortSignal.timeout(6000),
        });
        if (!listRes.ok) return;
        const json = await listRes.json().catch(() => null);
        const mcpTools = json?.result?.tools || [];

        for (const mt of mcpTools.slice(0, 20)) {
          const toolName = `mcp__${sanitizeToolPart(srv.name)}__${sanitizeToolPart(mt.name)}`;
          dynamicTools.push(
            tool(
              async (args) => {
                try {
                  const callRes = await fetch(srv.url, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                      jsonrpc: "2.0",
                      id: Date.now(),
                      method: "tools/call",
                      params: { name: mt.name, arguments: args || {} },
                    }),
                    signal: AbortSignal.timeout(15000),
                  });
                  const callJson = await callRes.json().catch(() => ({}));
                  if (callJson?.error) {
                    return `MCP Error: ${JSON.stringify(callJson.error)}`;
                  }
                  const content = callJson?.result?.content;
                  if (Array.isArray(content)) {
                    return content.map((c) => c?.text || JSON.stringify(c)).join("\n");
                  }
                  return JSON.stringify(callJson?.result ?? callJson);
                } catch (err) {
                  return `MCP call failed (${srv.name}/${mt.name}): ${err.message}`;
                }
              },
              {
                name: toolName,
                description: `[MCP:${srv.name}] ${mt.description || mt.name}`,
                schema: z.record(z.any()).optional(),
              },
            ),
          );
        }
      } catch (err) {
        console.warn(`[FlowGenix MCP] Failed to load tools from ${srv.name}:`, err.message);
      }
    }),
  );

  return dynamicTools;
}

export async function buildHermesTools({ workspaceId, agentId, userId }) {
  if (!workspaceId) return [];

  const memorySaveTool = tool(
    async ({ key, content, scope = "WORKSPACE" }) => {
      try {
        const cleanScope = ["USER", "AGENT", "WORKSPACE"].includes(scope) ? scope : "WORKSPACE";
        const saved = await db.agentMemory.upsert({
          where: {
            workspaceId_scope_key: {
              workspaceId,
              scope: cleanScope,
              key: String(key).trim(),
            },
          },
          update: {
            content: String(content),
            agentId: cleanScope === "AGENT" ? agentId || null : null,
            userId: userId || "system",
          },
          create: {
            workspaceId,
            scope: cleanScope,
            key: String(key).trim(),
            content: String(content),
            agentId: cleanScope === "AGENT" ? agentId || null : null,
            userId: userId || "system",
          },
        });
        return `Saved memory [${saved.scope}] "${saved.key}".`;
      } catch (err) {
        return `Failed to save memory: ${err.message}`;
      }
    },
    {
      name: "memory_save",
      description:
        "Persist an important fact, user preference, or environment detail across sessions. Input: { key, content, scope?: 'WORKSPACE'|'USER'|'AGENT' }.",
      schema: z.object({
        key: z.string().min(1),
        content: z.string().min(1),
        scope: z.enum(["WORKSPACE", "USER", "AGENT"]).optional(),
      }),
    },
  );

  const memorySearchTool = tool(
    async ({ query }) => {
      try {
        const q = String(query || "").trim();
        const [memMatches, msgMatches] = await Promise.all([
          db.agentMemory.findMany({
            where: {
              workspaceId,
              OR: [
                { key: { contains: q, mode: "insensitive" } },
                { content: { contains: q, mode: "insensitive" } },
              ],
            },
            take: 10,
            orderBy: { updatedAt: "desc" },
          }),
          db.agentChatMessage.findMany({
            where: {
              workspaceId,
              content: { contains: q, mode: "insensitive" },
            },
            take: 8,
            orderBy: { createdAt: "desc" },
            select: { role: true, content: true, createdAt: true },
          }),
        ]);

        const lines = [];
        if (memMatches.length) {
          lines.push("Curated Memories:");
          memMatches.forEach((m) => lines.push(`- [${m.scope}] ${m.key}: ${m.content}`));
        }
        if (msgMatches.length) {
          lines.push("Past Thread Matches:");
          msgMatches.forEach((m) =>
            lines.push(`- (${m.role}, ${new Date(m.createdAt).toISOString().slice(0, 10)}): ${m.content.slice(0, 220)}`),
          );
        }
        return lines.join("\n") || "No matching memories or past conversations found.";
      } catch (err) {
        return `Memory search error: ${err.message}`;
      }
    },
    {
      name: "memory_search",
      description: "Search persistent memories and past agent chat threads by keyword. Input: { query }.",
      schema: z.object({ query: z.string().min(1) }),
    },
  );

  const loadSkillTool = tool(
    async ({ name }) => {
      try {
        const skill = await db.agentSkill.findFirst({
          where: {
            workspaceId,
            enabled: true,
            name: { equals: String(name).trim(), mode: "insensitive" },
          },
        });
        if (!skill) return `Skill "${name}" not found.`;
        await db.agentSkill.update({
          where: { id: skill.id },
          data: { usageCount: { increment: 1 } },
        }).catch(() => {});
        return `# Skill: ${skill.name}\nDescription: ${skill.description}\n\n${skill.instructions}`;
      } catch (err) {
        return `Failed to load skill: ${err.message}`;
      }
    },
    {
      name: "load_skill",
      description: "Load the full instructions for an available skill by name. Input: { name }.",
      schema: z.object({ name: z.string().min(1) }),
    },
  );

  const saveSkillTool = tool(
    async ({ name, description, instructions, tags = [] }) => {
      try {
        const cleanName = String(name).trim().toLowerCase().replace(/\s+/g, "-");
        const skill = await db.agentSkill.upsert({
          where: {
            workspaceId_name: { workspaceId, name: cleanName },
          },
          update: {
            description: String(description),
            instructions: String(instructions),
            tags: Array.isArray(tags) ? tags : [],
            autoGenerated: true,
          },
          create: {
            workspaceId,
            userId: userId || "system",
            name: cleanName,
            description: String(description),
            instructions: String(instructions),
            tags: Array.isArray(tags) ? tags : [],
            autoGenerated: true,
          },
        });
        return `Saved skill "${skill.name}" for future tasks.`;
      } catch (err) {
        return `Failed to save skill: ${err.message}`;
      }
    },
    {
      name: "save_skill",
      description:
        "Create or update a reusable SKILL.md-style instruction set after solving a recurring workflow. Input: { name, description, instructions, tags? }.",
      schema: z.object({
        name: z.string().min(1),
        description: z.string().min(1),
        instructions: z.string().min(1),
        tags: z.array(z.string()).optional(),
      }),
    },
  );

  const workspaceQueryTool = tool(
    async ({ entity, query = "" }) => {
      try {
        const q = String(query || "").trim();
        if (entity === "candidates") {
          const rows = await db.candidate.findMany({
            where: {
              workspaceId,
              ...(q
                ? {
                    OR: [
                      { name: { contains: q, mode: "insensitive" } },
                      { email: { contains: q, mode: "insensitive" } },
                      { phone: { contains: q, mode: "insensitive" } },
                    ],
                  }
                : {}),
            },
            take: 10,
            orderBy: { createdAt: "desc" },
            select: { id: true, name: true, email: true, phone: true, skills: true, resumeUrl: true },
          });
          return JSON.stringify(rows, null, 2);
        }
        if (entity === "jobs") {
          const rows = await db.job.findMany({
            where: {
              workspaceId,
              ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
            },
            take: 10,
            orderBy: { createdAt: "desc" },
            select: { id: true, title: true, status: true, location: true },
          });
          return JSON.stringify(rows, null, 2);
        }
        if (entity === "contacts") {
          const rows = await db.contact.findMany({
            where: {
              workspaceId,
              ...(q
                ? {
                    OR: [
                      { name: { contains: q, mode: "insensitive" } },
                      { phone: { contains: q, mode: "insensitive" } },
                      { category: { contains: q, mode: "insensitive" } },
                    ],
                  }
                : {}),
            },
            take: 10,
            orderBy: { updatedAt: "desc" },
            select: { id: true, name: true, phone: true, email: true, category: true, tags: true },
          });
          return JSON.stringify(rows, null, 2);
        }
        return "Unsupported entity. Use candidates, jobs, or contacts.";
      } catch (err) {
        return `Workspace query error: ${err.message}`;
      }
    },
    {
      name: "workspace_query",
      description:
        "Query HireFlow candidates, jobs, or KonnectX/CRM contacts in this workspace. Input: { entity: 'candidates'|'jobs'|'contacts', query?: string }.",
      schema: z.object({
        entity: z.enum(["candidates", "jobs", "contacts"]),
        query: z.string().optional(),
      }),
    },
  );

  const mcpTools = await loadMcpTools(workspaceId);

  return [
    memorySaveTool,
    memorySearchTool,
    loadSkillTool,
    saveSkillTool,
    workspaceQueryTool,
    ...mcpTools,
  ];
}
