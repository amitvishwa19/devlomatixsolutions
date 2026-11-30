import { db } from "@/lib/db";
import { symmetricDecrypt } from "@/lib/encryption";
import { emitKonnectxEvent } from "@/lib/socket-bridge";
import { runAgentOrchestrator } from "./agent-orchestrator";

const BRIDGE_SCOPE = "FLOWGENIX_WA_BRIDGE";
const BRIDGE_KEY = "config";

function normalizeLast10(phone) {
  const digits = String(phone || "").split("@")[0].replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizeWhatsappRecipient(phone) {
  let clean = String(phone || "").split("@")[0].replace(/\D/g, "");
  if (clean.length === 10) clean = `91${clean}`;
  return clean;
}

export function decryptCloudCreds(credentialRow) {
  if (!credentialRow?.credentials) return null;
  let creds = null;
  const stored = credentialRow.credentials;
  try {
    if (typeof stored === "string" && stored.includes(":")) {
      creds = JSON.parse(symmetricDecrypt(stored));
    } else if (typeof stored === "string") {
      creds = JSON.parse(stored);
    } else {
      creds = stored;
    }
    if (creds?.enc) {
      creds = JSON.parse(symmetricDecrypt(creds.enc));
    }
  } catch (e) {
    console.error("[FlowGenix WA Bridge] Credential decrypt error:", e.message);
    return null;
  }
  return creds;
}

export async function getWhatsappBridgeConfig(workspaceId) {
  if (!workspaceId) return null;
  const row = await db.agentMemory.findUnique({
    where: {
      workspaceId_scope_key: {
        workspaceId,
        scope: BRIDGE_SCOPE,
        key: BRIDGE_KEY,
      },
    },
  }).catch(() => null);

  if (!row?.content) {
    return {
      enabled: false,
      credentialId: "",
      targetAgent: "agent/main",
      allowedPhones: "",
      allowAllSenders: false,
      triggerPrefix: "",
    };
  }

  try {
    return JSON.parse(row.content);
  } catch {
    return null;
  }
}

export async function saveWhatsappBridgeConfig(workspaceId, userId, config) {
  const clean = {
    enabled: Boolean(config?.enabled),
    credentialId: String(config?.credentialId || ""),
    targetAgent: String(config?.targetAgent || "agent/main"),
    allowedPhones: String(config?.allowedPhones || ""),
    allowAllSenders: Boolean(config?.allowAllSenders),
    triggerPrefix: String(config?.triggerPrefix || "").trim(),
  };

  await db.agentMemory.upsert({
    where: {
      workspaceId_scope_key: {
        workspaceId,
        scope: BRIDGE_SCOPE,
        key: BRIDGE_KEY,
      },
    },
    update: {
      content: JSON.stringify(clean),
      userId: userId || "system",
    },
    create: {
      workspaceId,
      scope: BRIDGE_SCOPE,
      key: BRIDGE_KEY,
      content: JSON.stringify(clean),
      userId: userId || "system",
    },
  });

  return clean;
}

export async function sendWhatsappCloudText({ accessToken, phoneNumberId, to, text }) {
  const cleanTo = normalizeWhatsappRecipient(to);
  if (!accessToken || !phoneNumberId || !cleanTo || !text) {
    return { success: false, error: "Missing WhatsApp Cloud parameters" };
  }

  // WhatsApp Cloud text body max length is 4096 chars
  const bodyText = String(text).slice(0, 4000);

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: cleanTo,
      type: "text",
      text: { preview_url: false, body: bodyText },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      success: false,
      error: data?.error?.message || `WhatsApp API error ${res.status}`,
    };
  }

  return {
    success: true,
    messageId: data?.messages?.[0]?.id || `wa_${Date.now()}`,
  };
}

export async function handleFlowgenixWhatsappMessage({
  workspaceId,
  userId,
  from,
  text,
  phoneNumberId,
  credential,
}) {
  try {
    if (!workspaceId || !from || !text?.trim()) return;

    const config = await getWhatsappBridgeConfig(workspaceId);
    if (!config?.enabled) return;

    if (config.credentialId && credential?.id && config.credentialId !== credential.id) {
      return;
    }

    const senderLast10 = normalizeLast10(from);
    if (!config.allowAllSenders) {
      const allowedList = String(config.allowedPhones || "")
        .split(",")
        .map((p) => normalizeLast10(p))
        .filter(Boolean);
      if (!allowedList.includes(senderLast10)) {
        return;
      }
    }

    let promptText = String(text).trim();
    if (config.triggerPrefix) {
      const prefix = config.triggerPrefix.toLowerCase();
      if (!promptText.toLowerCase().startsWith(prefix)) return;
      promptText = promptText.slice(prefix.length).trim();
      if (!promptText) return;
    }

    const cloudCreds = decryptCloudCreds(credential);
    const accessToken = cloudCreds?.accessToken || cloudCreds?.access_token;
    const activePhoneId = String(phoneNumberId || cloudCreds?.phoneNumberId || cloudCreds?.phone_number_id || "");
    if (!accessToken || !activePhoneId) return;

    const cleanRecipient = normalizeWhatsappRecipient(from);
    const contactJid = `${cleanRecipient}@s.whatsapp.net`;

    // Load recent conversation history for multi-turn context
    const recentMsgs = await db.whatsAppMessage.findMany({
      where: {
        jid: { in: [contactJid, `${senderLast10}@s.whatsapp.net`] },
      },
      orderBy: [{ timestamp: "desc" }, { createdAt: "desc" }],
      take: 10,
      select: { text: true, fromMe: true },
    }).catch(() => []);

    const history = recentMsgs
      .reverse()
      .filter((m) => m.text && String(m.text).trim())
      .map((m) => ({
        role: m.fromMe ? "assistant" : "user",
        content: String(m.text),
      }));

    history.push({ role: "user", content: promptText });

    const orchRes = await runAgentOrchestrator({
      workspaceId,
      model: config.targetAgent || "agent/main",
      messages: history,
      stream: false,
    });

    let replyText = "";
    if (orchRes?.success && orchRes.response && typeof orchRes.response.json === "function") {
      const payload = await orchRes.response.json().catch(() => null);
      replyText = payload?.choices?.[0]?.message?.content || "";
    } else if (orchRes?.error) {
      replyText = `FlowGenix Error: ${orchRes.error}`;
    }

    if (!replyText.trim()) return;

    const sendRes = await sendWhatsappCloudText({
      accessToken,
      phoneNumberId: activePhoneId,
      to: cleanRecipient,
      text: replyText,
    });

    if (!sendRes.success) {
      console.error("[FlowGenix WA Bridge] Send failed:", sendRes.error);
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const savedReply = await db.whatsAppMessage.create({
      data: {
        userId: userId || credential.userId,
        waId: sendRes.messageId,
        jid: contactJid,
        text: replyText,
        fromMe: true,
        timestamp: BigInt(nowSec),
        status: "SENT",
        metadata: {
          type: "text",
          source: "flowgenix_agent",
          phone_number_id: activePhoneId,
        },
      },
    }).catch(() => null);

    if (savedReply) {
      await emitKonnectxEvent(workspaceId, "konnectx:cloud:message:new", {
        workspaceId,
        jid: contactJid,
        message: {
          id: savedReply.id,
          waId: savedReply.waId,
          jid: savedReply.jid,
          text: savedReply.text,
          fromMe: true,
          timestamp: nowSec,
          status: "SENT",
          metadata: savedReply.metadata,
        },
      }).catch(() => {});
    }
  } catch (err) {
    console.error("[FlowGenix WA Bridge] Error:", err);
  }
}
