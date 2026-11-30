import {
  makeWASocket,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion,
  DisconnectReason,
  Browsers,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { usePrismaAuthState as loadPrismaAuthState } from "../../konnectx-legacy/_lib/prisma-auth-adapter";
import { runAgentOrchestrator } from "./agent-orchestrator";
import { getWhatsappBridgeConfig } from "./whatsapp-bridge";

function sessionIdFor(workspaceId) {
  return `flowgenix_${workspaceId}`;
}

function normalizeLast10(raw) {
  const digits = String(raw || "").split("@")[0].split(":")[0].replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function extractText(msg) {
  let m = msg?.message;
  if (!m) return "";
  while (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage)?.message || m;
  }
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ""
  ).trim();
}

class FlowgenixWhatsappQrManager {
  constructor() {
    this.sessions = new Map();
    this.connectingPromises = new Map();
    this.sentMsgIds = new Set();
    this.recentHistory = new Map(); // jid -> [{ role, content }]
  }

  getState(workspaceId) {
    const sid = sessionIdFor(workspaceId);
    return (
      this.sessions.get(sid) || {
        sock: null,
        status: "DISCONNECTED",
        qrCode: null,
        phoneNumber: null,
        deviceName: null,
        lastError: null,
      }
    );
  }

  async connect(workspaceId, userId, { forceNewQr = false } = {}) {
    const sid = sessionIdFor(workspaceId);
    const existing = this.sessions.get(sid);

    if (existing?.sock && existing.status === "CONNECTED" && !forceNewQr) {
      return existing;
    }

    if (!forceNewQr && this.connectingPromises.has(sid)) {
      return this.connectingPromises.get(sid);
    }

    if (forceNewQr) {
      await this.disconnect(workspaceId, { clearAuth: true });
    } else if (existing?.sock) {
      try {
        existing.sock.end(undefined);
      } catch {}
    }

    const runConnect = (async () => {

    await db.whatsAppAuth.upsert({
      where: { sessionId: sid },
      update: { userId, status: "CONNECTING", updatedAt: new Date() },
      create: {
        sessionId: sid,
        userId,
        status: "CONNECTING",
        isActive: true,
        sessionName: `FlowGenix ${workspaceId}`,
      },
    });

    const stateObj = {
      sock: null,
      status: "CONNECTING",
      qrCode: null,
      phoneNumber: null,
      deviceName: null,
      lastError: null,
    };
    this.sessions.set(sid, stateObj);

    const { state, saveCreds } = await loadPrismaAuthState(sid);
    let version = [2, 3000, 1056470049];
    try {
      const waWebVer = await fetchLatestWaWebVersion();
      if (waWebVer?.version) version = waWebVer.version;
    } catch {
      try {
        const bVer = await fetchLatestBaileysVersion();
        if (bVer?.version) version = bVer.version;
      } catch {}
    }

    const sock = makeWASocket({
      version,
      auth: state,
      logger: pino({ level: "silent" }),
      browser: Browsers.ubuntu("Chrome"),
      printQRInTerminal: false,
      defaultQueryTimeoutMs: 60000,
    });

    stateObj.sock = sock;

    let resolveInitialQr;
    const initialQrPromise = new Promise((resolve) => {
      resolveInitialQr = resolve;
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const dataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
          stateObj.status = "QR_REQUIRED";
          stateObj.qrCode = dataUrl;
          resolveInitialQr?.();
          await db.whatsAppAuth.update({
            where: { sessionId: sid },
            data: { status: "QR_REQUIRED", qrCode: dataUrl },
          }).catch(() => {});
        } catch (err) {
          console.error("[FlowGenix QR] QR encode error:", err.message);
        }
      }

      if (connection === "open") {
        const myJid = sock.user?.id || "";
        const phone = myJid.split("@")[0].split(":")[0];
        stateObj.status = "CONNECTED";
        stateObj.qrCode = null;
        stateObj.phoneNumber = phone || null;
        stateObj.deviceName = sock.user?.name || "WhatsApp Linked";
        resolveInitialQr?.();

        await db.whatsAppAuth.update({
          where: { sessionId: sid },
          data: {
            status: "CONNECTED",
            qrCode: null,
            phoneNumber: stateObj.phoneNumber,
            deviceName: stateObj.deviceName,
            connectedAt: new Date(),
            lastConnectedAt: new Date(),
          },
        }).catch(() => {});
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const errMsg = lastDisconnect?.error?.message || "Connection closed";
        console.warn(`[FlowGenix QR] Connection closed (${sid}): code=${statusCode} msg=${errMsg}`);
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;
        stateObj.sock = null;
        stateObj.status = loggedOut ? "DISCONNECTED" : "CONNECTING";
        stateObj.lastError = loggedOut ? null : `${errMsg} (code ${statusCode ?? "unknown"})`;
        if (loggedOut) stateObj.qrCode = null;

        await db.whatsAppAuth.update({
          where: { sessionId: sid },
          data: {
            status: loggedOut ? "DISCONNECTED" : "CONNECTING",
            ...(loggedOut ? { qrCode: null, credentials: null } : {}),
          },
        }).catch(() => {});

        if (!loggedOut && (statusCode === DisconnectReason.restartRequired || statusCode === 428 || statusCode === 515)) {
          setTimeout(() => {
            this.connect(workspaceId, userId, { forceNewQr: false }).catch(() => {});
          }, 2000);
        } else {
          stateObj.status = "DISCONNECTED";
          resolveInitialQr?.();
        }
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      console.log(`[FlowGenix QR] messages.upsert: type=${type} count=${messages?.length || 0} myPhone=${stateObj.phoneNumber || sock.user?.id || ""} myLid=${sock.user?.lid || ""}`);
      if (type !== "notify" || !Array.isArray(messages)) return;

      for (const msg of messages) {
        try {
          const msgId = msg?.key?.id;
          const remoteJid = msg?.key?.remoteJid || "";
          if (!remoteJid || remoteJid === "status@broadcast" || remoteJid.endsWith("@g.us")) {
            console.log(`[FlowGenix QR] skipped jid=${remoteJid}`);
            continue;
          }
          if (msgId && this.sentMsgIds.has(msgId)) {
            this.sentMsgIds.delete(msgId);
            console.log(`[FlowGenix QR] skipped own echo msgId=${msgId}`);
            continue;
          }

          const text = extractText(msg);
          if (!text) {
            console.log(`[FlowGenix QR] skipped empty/non-text msg from ${remoteJid}`);
            continue;
          }

          const myLast10 = normalizeLast10(stateObj.phoneNumber || sock.user?.id);
          const myLid = String(sock.user?.lid || "").split("@")[0].split(":")[0];
          const remoteUser = String(remoteJid).split("@")[0].split(":")[0];
          const altLast10 = normalizeLast10(msg?.key?.remoteJidAlt || msg?.key?.participant);
          const senderLast10 = normalizeLast10(remoteJid);

          const isSelfChat = Boolean(
            (myLast10 && (senderLast10 === myLast10 || altLast10 === myLast10)) ||
            (myLid && remoteUser && myLid === remoteUser)
          );

          console.log(`[FlowGenix QR] Incoming msg: jid=${remoteJid} alt=${msg?.key?.remoteJidAlt || ""} fromMe=${Boolean(msg.key?.fromMe)} isSelfChat=${isSelfChat} text="${text.slice(0, 60)}"`);

          // Ignore our own outbound messages to other people; allow self-chat ("Message Yourself")
          if (msg.key?.fromMe && !isSelfChat) {
            console.log(`[FlowGenix QR] skipped outbound msg to other chat`);
            continue;
          }

          const config = await getWhatsappBridgeConfig(workspaceId);
          if (config && config.enabled === false && !isSelfChat) {
            console.log(`[FlowGenix QR] skipped: WhatsApp bridge is disabled in settings`);
            continue;
          }

          if (!isSelfChat && config && !config.allowAllSenders) {
            const allowed = String(config.allowedPhones || "")
              .split(",")
              .map(normalizeLast10)
              .filter(Boolean);
            if (allowed.length > 0 && !allowed.includes(senderLast10) && !allowed.includes(altLast10)) {
              console.log(`[FlowGenix QR] skipped: sender ${senderLast10} not in allowedPhones`);
              continue;
            }
          }

          let promptText = text;
          if (config?.triggerPrefix) {
            const p = config.triggerPrefix.toLowerCase();
            if (!promptText.toLowerCase().startsWith(p)) {
              console.log(`[FlowGenix QR] skipped: missing triggerPrefix "${config.triggerPrefix}"`);
              continue;
            }
            promptText = promptText.slice(p.length).trim();
            if (!promptText) continue;
          }

          const hist = this.recentHistory.get(remoteJid) || [];
          const nextHist = [...hist.slice(-10), { role: "user", content: promptText }];

          console.log(`[FlowGenix QR] Running agent "${config?.targetAgent || "agent/main"}" for ${remoteJid}...`);
          const orchRes = await runAgentOrchestrator({
            workspaceId,
            model: config?.targetAgent || "agent/main",
            messages: nextHist,
            stream: false,
          });

          let replyText = "";
          if (orchRes?.success && orchRes.response && typeof orchRes.response.json === "function") {
            const payload = await orchRes.response.json().catch(() => null);
            replyText = payload?.choices?.[0]?.message?.content || "";
          } else if (orchRes?.error) {
            replyText = `FlowGenix Error: ${orchRes.error}`;
          }

          console.log(`[FlowGenix QR] Agent reply length=${replyText.length}`);
          if (!replyText.trim()) continue;

          const sent = await sock.sendMessage(remoteJid, { text: replyText.slice(0, 4000) });
          console.log(`[FlowGenix QR] Sent reply to ${remoteJid}, id=${sent?.key?.id || "none"}`);
          if (sent?.key?.id) {
            this.sentMsgIds.add(sent.key.id);
          }

          this.recentHistory.set(remoteJid, [
            ...nextHist.slice(-9),
            { role: "assistant", content: replyText },
          ]);
        } catch (err) {
          console.error("[FlowGenix QR] Message handling error:", err.message);
        }
      }
    });

    // Wait briefly (up to 8s) for initial QR or open event so UI gets QR/connected immediately
    await Promise.race([
      initialQrPromise,
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);

    return stateObj;
    })();

    this.connectingPromises.set(sid, runConnect);
    try {
      return await runConnect;
    } finally {
      this.connectingPromises.delete(sid);
    }
  }

  async disconnect(workspaceId, { clearAuth = true } = {}) {
    const sid = sessionIdFor(workspaceId);
    const existing = this.sessions.get(sid);
    if (existing?.sock) {
      try {
        if (clearAuth) await existing.sock.logout().catch(() => {});
        existing.sock.end(undefined);
      } catch {}
    }
    this.sessions.delete(sid);

    if (clearAuth) {
      const dbAuth = await db.whatsAppAuth.findUnique({
        where: { sessionId: sid },
        select: { id: true },
      }).catch(() => null);
      if (dbAuth) {
        await db.whatsAppSessionKey.deleteMany({
          where: { whatsappAuthId: dbAuth.id },
        }).catch(() => {});
      }
    }

    await db.whatsAppAuth.updateMany({
      where: { sessionId: sid },
      data: {
        status: "DISCONNECTED",
        qrCode: null,
        ...(clearAuth ? { credentials: null, phoneNumber: null } : {}),
      },
    }).catch(() => {});
  }

  async sendText(workspaceId, userId, toPhone, text) {
    const sid = sessionIdFor(workspaceId);
    let stateObj = this.sessions.get(sid);

    if (!stateObj?.sock || stateObj.status !== "CONNECTED") {
      stateObj = await this.connect(workspaceId, userId, { forceNewQr: false });
      const deadline = Date.now() + 8000;
      while ((!stateObj?.sock || stateObj.status !== "CONNECTED") && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 500));
        stateObj = this.sessions.get(sid);
      }
    }

    if (!stateObj?.sock || stateObj.status !== "CONNECTED") {
      return { success: false, error: "WhatsApp QR session is not connected yet." };
    }

    const rawTarget = toPhone || stateObj.phoneNumber || stateObj.sock.user?.id || "";
    let clean = String(rawTarget).split("@")[0].split(":")[0].replace(/\D/g, "");
    if (clean.length === 10) clean = `91${clean}`;
    if (!clean) return { success: false, error: "No connected phone number found." };

    const targetJid = `${clean}@s.whatsapp.net`;
    const body = String(text || "Hello from FlowGenix! Test message to self.").slice(0, 4000);
    const sent = await stateObj.sock.sendMessage(targetJid, { text: body });
    if (sent?.key?.id) {
      this.sentMsgIds.add(sent.key.id);
    }
    console.log(`[FlowGenix QR] Test message sent to ${targetJid}, id=${sent?.key?.id || "none"}`);
    return { success: true, messageId: sent?.key?.id || null, to: clean };
  }
}

const MANAGER_VERSION = 3;

if (globalThis.__flowgenixWaQrManager && globalThis.__flowgenixWaQrManagerVersion !== MANAGER_VERSION) {
  for (const s of globalThis.__flowgenixWaQrManager.sessions?.values() || []) {
    try { s.sock?.end(undefined); } catch {}
  }
  globalThis.__flowgenixWaQrManager = null;
}

globalThis.__flowgenixWaQrManagerVersion = MANAGER_VERSION;

export const flowgenixWhatsappQr =
  globalThis.__flowgenixWaQrManager ||
  (globalThis.__flowgenixWaQrManager = new FlowgenixWhatsappQrManager());
