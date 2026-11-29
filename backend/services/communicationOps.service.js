// Admin operations over the EXISTING communication_deliveries table (no second delivery system): list/filter, masked recipients, idempotent retry.
import { getSupabase } from "../utils/supabase.js";
import { deliver } from "./communicationGateway.service.js";
import { logAuditEvent } from "./auditService.js";

const err = (message, status = 400, code = "VALIDATION_FAILED") => Object.assign(new Error(message), { status, code });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STATUS_FILTERS = Object.freeze(["failed", "pending", "retrying", "delivered", "sent", "bounced", "rejected", "dead_letter"]);
const RETRYABLE = ["failed", "dead_letter"];

export const maskRecipient = (value) => {
  const s = String(value || "");
  if (!s) return "";
  if (s.includes("@")) { const [l, d] = s.split("@"); const dot = d.lastIndexOf("."); return `${l.slice(0, 2)}***@${(d[0] || "")}***${dot > 0 ? d.slice(dot) : ""}`; }
  return s.length <= 4 ? "***" : `${s.slice(0, 3)}***${s.slice(-2)}`;
};

const present = (r) => ({
  id: r.id, channel: r.channel, eventType: r.event_type, status: r.status, recipient: maskRecipient(r.recipient),
  auctionId: r.metadata?.carId || null, subject: r.metadata?.subject || null,
  attempts: Number(r.retry_count || 0), lastError: r.last_error ? String(r.last_error).slice(0, 200) : null, nextRetryAt: r.next_retry_at || null,
  createdAt: r.created_at, sentAt: r.sent_at || null, deliveredAt: r.delivered_at || null,
  retryable: RETRYABLE.includes(r.status),
});

/** filters: status, auctionId, eventType, channel (default email), from, to, limit, offset */
export const listDeliveries = async (f = {}) => {
  const sb = getSupabase();
  const limit = Math.min(Math.max(Number(f.limit) || 50, 1), 200), offset = Math.max(Number(f.offset) || 0, 0);
  let q = sb.from("communication_deliveries").select("id,channel,event_type,status,recipient,metadata,retry_count,last_error,next_retry_at,created_at,sent_at,delivered_at", { count: "exact" });
  q = q.eq("channel", ["email", "sms", "whatsapp", "in_app"].includes(f.channel) ? f.channel : "email");
  if (f.auctionId) { if (!UUID.test(String(f.auctionId))) throw err("Invalid auction id"); q = q.eq("metadata->>carId", String(f.auctionId)); }
  if (f.eventType) q = q.eq("event_type", String(f.eventType).slice(0, 80)); else if (f.scope !== "all") q = q.like("event_type", "auction.%");
  if (f.from) q = q.gte("created_at", new Date(f.from).toISOString());
  if (f.to) q = q.lte("created_at", new Date(f.to).toISOString());
  const s = f.status ? String(f.status) : "";
  if (s) {
    if (!STATUS_FILTERS.includes(s)) throw err(`Unknown status filter: ${s}`);
    if (s === "pending") q = q.in("status", ["queued", "sending"]);
    else if (s === "retrying") q = q.eq("status", "failed").not("next_retry_at", "is", null);
    else if (s === "delivered") q = q.in("status", ["delivered", "read"]);
    else if (s === "rejected") q = q.eq("status", "failed").or("last_error.ilike.%reject%,last_error.ilike.%invalid%,last_error.ilike.%400%");
    else q = q.eq("status", s);
  }
  const { data, error, count } = await q.order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw error;
  return { total: count ?? (data || []).length, limit, offset, deliveries: (data || []).map(present) };
};

export const summary = async ({ auctionId } = {}) => {
  const out = {};
  for (const s of STATUS_FILTERS) out[s] = (await listDeliveries({ status: s, auctionId, limit: 1 })).total;
  return out;
};

/** Idempotent: claims the row with a conditional UPDATE so two admins/two clicks cannot send twice; a delivered/sent row is a no-op. */
export const retryOne = async (id, actor, req) => {
  if (!UUID.test(String(id))) throw err("Invalid delivery id");
  const sb = getSupabase();
  const { data: row, error } = await sb.from("communication_deliveries").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) throw err("Delivery not found", 404, "NOT_FOUND");
  if (!RETRYABLE.includes(row.status)) return { id, outcome: "skipped", status: row.status, reason: ["sent", "delivered", "read"].includes(row.status) ? "already_delivered" : "not_retryable" };
  const m = row.metadata || {};
  if (!m.message && !m.text && !m.body && !m.html) return { id, outcome: "skipped", status: row.status, reason: "no_content_to_resend" };
  const { data: claimed } = await sb.from("communication_deliveries").update({ status: "sending", retry_count: row.status === "dead_letter" ? 0 : row.retry_count, next_retry_at: null, updated_at: new Date().toISOString() }).eq("id", id).in("status", RETRYABLE).select("id");
  if (!claimed?.length) return { id, outcome: "skipped", status: "sending", reason: "already_being_retried" };
  const after = await deliver({ userId: row.user_id, channel: row.channel, eventType: row.event_type, templateCode: row.template_code, recipient: row.recipient, subject: m.subject, message: m.message || m.text || m.body, text: m.text || m.message || m.body, html: m.html, metadata: { ...m, retryOf: row.id, adminRetry: true }, deliveryId: row.id });
  await logAuditEvent({ action: "COMMUNICATION_DELIVERY_RETRIED", actor: actor.id, actorRole: actor.role, target: String(id), targetModel: "CommunicationDelivery", oldValue: { status: row.status }, newValue: { status: after?.status }, ipAddress: req?.ip, userAgent: req?.headers?.["user-agent"], details: { eventType: row.event_type, channel: row.channel, auctionId: m.carId || null }, severity: "info" });
  return { id, outcome: after?.status === "sent" || after?.status === "delivered" ? "sent" : "failed", status: after?.status };
};

export const retryBatch = async (ids, actor, req) => {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!list.length) throw err("Provide delivery ids to retry");
  if (list.length > 50) throw err("Retry at most 50 deliveries per request");
  const results = [];
  for (const id of list) results.push(await retryOne(id, actor, req).catch((e) => ({ id, outcome: "error", reason: e.message })));
  await logAuditEvent({ action: "COMMUNICATION_DELIVERY_BATCH_RETRIED", actor: actor.id, actorRole: actor.role, target: "communication_deliveries", targetModel: "CommunicationDelivery", details: { requested: list.length, sent: results.filter((r) => r.outcome === "sent").length, skipped: results.filter((r) => r.outcome === "skipped").length }, ipAddress: req?.ip, severity: "info" });
  return results;
};
