import type { QrTarget } from "./types";

/**
 * MeetingInvitation.qrTarget is a plain string column. "LOCATION" / "REGISTRATION"
 * / "PAYMENT" are stored as-is; an admin-uploaded QR image (2026-12-04) is stored as
 * `CUSTOM:{"url":"…","caption":"…"}` so no schema change is needed. Kept apart from
 * actions.ts because a "use server" file may only export async functions.
 */
export const DEFAULT_CUSTOM_QR_CAPTION = "Scan the QR";

export function encodeQrTarget(target: QrTarget, customUrl: string, customCaption: string): string {
  if (target !== "CUSTOM") return target;
  return `CUSTOM:${JSON.stringify({ url: customUrl, caption: customCaption })}`;
}

export function decodeQrTarget(stored: string | null | undefined): { target: QrTarget; customUrl: string; customCaption: string } {
  if (stored?.startsWith("CUSTOM:")) {
    try {
      const parsed = JSON.parse(stored.slice("CUSTOM:".length)) as { url?: unknown; caption?: unknown };
      const url = typeof parsed.url === "string" ? parsed.url : "";
      const caption = typeof parsed.caption === "string" && parsed.caption ? parsed.caption : DEFAULT_CUSTOM_QR_CAPTION;
      if (url) return { target: "CUSTOM", customUrl: url, customCaption: caption };
    } catch {
      /* fall through to the default */
    }
    return { target: "LOCATION", customUrl: "", customCaption: DEFAULT_CUSTOM_QR_CAPTION };
  }
  const target = stored === "REGISTRATION" || stored === "PAYMENT" ? stored : "LOCATION";
  return { target, customUrl: "", customCaption: DEFAULT_CUSTOM_QR_CAPTION };
}
