import { getEnv } from "@/lib/env";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface MailResult {
  transport: "console" | "resend";
  delivered: boolean;
  note?: string;
}

const RESEND_SEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Sends a transactional email.
 *
 * Phase 6 ships two transports:
 *  - `console` (default, zero-budget): logs the message and reports
 *    `delivered: false` so callers never claim an email was sent.
 *  - `resend`: real delivery through the Resend HTTP API when
 *    `EMAIL_PROVIDER=resend` and `RESEND_API_KEY` are configured.
 */
export async function sendMail(message: MailMessage): Promise<MailResult> {
  const env = getEnv();

  if (env.EMAIL_PROVIDER === "resend") {
    const apiKey = env.RESEND_API_KEY;
    if (!apiKey) {
      return {
        transport: "resend",
        delivered: false,
        note: "Resend is selected but RESEND_API_KEY is not configured.",
      };
    }

    try {
      const response = await fetch(RESEND_SEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM || "TinyTots AI Studio <noreply@tinytots.local>",
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        console.error("[mail] resend rejected the message", response.status, body.slice(0, 300));
        return {
          transport: "resend",
          delivered: false,
          note: `Resend responded with status ${response.status}.`,
        };
      }

      return { transport: "resend", delivered: true };
    } catch (error) {
      console.error("[mail] resend send failed", error);
      return {
        transport: "resend",
        delivered: false,
        note: "The Resend API could not be reached.",
      };
    }
  }

  console.info(
    `[mail:console] To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`,
  );

  return {
    transport: "console",
    delivered: false,
    note: getEnv().isProduction
      ? "No email provider is configured. Reset links are not displayed in production."
      : "Development transport: the message was printed to the server console.",
  };
}
