/**
 * Email service — uses Resend REST API (https://resend.com)
 * Set RESEND_API_KEY in .env to enable. Falls back to no-op when not configured.
 * Free tier: 3,000 emails/month. Sign up at resend.com.
 *
 * Required env vars:
 *   RESEND_API_KEY=re_xxxxxxxxxxxx
 *   EMAIL_FROM=Mark Bot ERP <noreply@yourdomain.com>
 */

const RESEND_API = "https://api.resend.com/emails";

interface EmailAttachment {
  filename: string;
  content: string; // base64
}

interface EmailPayload {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}

async function sendEmail(payload: EmailPayload): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "Mark Bot ERP <noreply@wynza.in>";

  if (!apiKey) {
    // Email not configured — log and skip silently
    console.log(`[Email] Skipped (RESEND_API_KEY not set). To: ${Array.isArray(payload.to) ? payload.to.join(", ") : payload.to} | Subject: ${payload.subject}`);
    return;
  }

  try {
    const res = await fetch(RESEND_API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(payload.to) ? payload.to : [payload.to],
        subject: payload.subject,
        html: payload.html,
        ...(payload.replyTo ? { reply_to: payload.replyTo } : {}),
        ...(payload.attachments?.length ? { attachments: payload.attachments } : {}),
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error(`[Email] Send failed: ${res.status} ${err}`);
    } else {
      const data = await res.json();
      console.log(`[Email] Sent successfully. ID: ${data.id} | To: ${payload.to}`);
    }
  } catch (err) {
    console.error("[Email] Network error:", err);
  }
}

// ─── branded HTML wrapper ─────────────────────────────────────────────────────

function wrap(content: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:40px 20px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
        <!-- Header -->
        <tr>
          <td style="background:#163300;padding:24px 32px;">
            <span style="color:#9FE870;font-size:20px;font-weight:900;letter-spacing:-0.5px;">Mark Bot</span>
            <span style="color:rgba(159,232,112,0.6);font-size:13px;margin-left:8px;">Digital Marketing</span>
          </td>
        </tr>
        <!-- Body -->
        <tr><td style="padding:32px;">${content}</td></tr>
        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px;background:#f9fafb;border-top:1px solid #f0f0f0;">
            <p style="margin:0;font-size:12px;color:#9ca3af;">This email was sent by Mark Bot ERP. Do not reply to this email.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── email templates ──────────────────────────────────────────────────────────

export async function sendLeaveApprovedEmail(opts: {
  to: string;
  userName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  approverName: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: "Your leave request has been approved — Mark Bot ERP",
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Leave Approved ✓</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.userName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your <strong>${opts.leaveType.replace("_", " ")}</strong> leave request from
        <strong>${opts.startDate}</strong> to <strong>${opts.endDate}</strong> has been
        <span style="color:#163300;font-weight:600;">approved</span> by ${opts.approverName}.
      </p>
      <div style="background:#f0fde8;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:13px;color:#163300;">Enjoy your time off. See you when you're back!</p>
      </div>
    `),
  });
}

export async function sendLeaveRejectedEmail(opts: {
  to: string;
  userName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  approverName: string;
  reason?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: "Your leave request has been declined — Mark Bot ERP",
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Leave Request Declined</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.userName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your <strong>${opts.leaveType.replace("_", " ")}</strong> leave request from
        <strong>${opts.startDate}</strong> to <strong>${opts.endDate}</strong> has been
        <span style="color:#dc2626;font-weight:600;">declined</span> by ${opts.approverName}.
      </p>
      ${opts.reason ? `<div style="background:#fef2f2;border-radius:12px;padding:16px 20px;margin-bottom:24px;"><p style="margin:0;font-size:13px;color:#b91c1c;">Reason: ${opts.reason}</p></div>` : ""}
      <p style="margin:0;font-size:14px;color:#6A6C6A;">Please speak to your manager for more details.</p>
    `),
  });
}

export async function sendShootScheduledEmail(opts: {
  to: string | string[];
  shootTitle: string;
  date: string;
  location?: string;
  clientName: string;
  teamName?: string;
  contactPerson?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: `Shoot Scheduled: ${opts.shootTitle} — Mark Bot ERP`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">New Shoot Scheduled 📷</h2>
      <p style="margin:0 0 24px;color:#6A6C6A;font-size:14px;">A shoot has been scheduled. Details below:</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
        ${[
          ["Title", opts.shootTitle],
          ["Client", opts.clientName],
          ["Date", opts.date],
          ...(opts.location ? [["Location", opts.location]] : []),
          ...(opts.teamName ? [["Team", opts.teamName]] : []),
          ...(opts.contactPerson ? [["Contact", opts.contactPerson]] : []),
        ]
          .map(
            ([label, value]) => `
          <tr>
            <td style="padding:8px 0;font-size:13px;color:#9ca3af;width:120px;">${label}</td>
            <td style="padding:8px 0;font-size:14px;color:#0E0F0C;font-weight:500;">${value}</td>
          </tr>`
          )
          .join("")}
      </table>
      <a href="${process.env.NEXTAUTH_URL || "http://localhost:3000"}/calendar"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        View in Calendar →
      </a>
    `),
  });
}

export async function sendInvoiceSentEmail(opts: {
  to: string;
  clientName: string;
  invoiceNumber: string;
  amount: string;
  dueDate: string;
  pdfBytes?: Uint8Array;
}) {
  const attachments: EmailAttachment[] = opts.pdfBytes
    ? [{ filename: `${opts.invoiceNumber}.pdf`, content: Buffer.from(opts.pdfBytes).toString("base64") }]
    : [];
  await sendEmail({
    to: opts.to,
    subject: `Invoice ${opts.invoiceNumber} from Mark Bot Digital Marketing`,
    attachments: attachments.length ? attachments : undefined,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Invoice from Mark Bot</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Dear ${opts.clientName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Please find your invoice below. Kindly process payment before the due date.
      </p>
      <div style="background:#f0fde8;border-radius:12px;padding:20px 24px;margin-bottom:24px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <p style="margin:0 0 4px;font-size:12px;color:#6A6C6A;text-transform:uppercase;letter-spacing:0.5px;">Invoice Number</p>
            <p style="margin:0;font-size:18px;font-weight:700;color:#163300;">${opts.invoiceNumber}</p>
          </div>
          <div style="text-align:right;">
            <p style="margin:0 0 4px;font-size:12px;color:#6A6C6A;text-transform:uppercase;letter-spacing:0.5px;">Amount Due</p>
            <p style="margin:0;font-size:24px;font-weight:900;color:#163300;">₹${opts.amount}</p>
          </div>
        </div>
        <hr style="border:none;border-top:1px solid rgba(22,51,0,0.1);margin:16px 0;">
        <p style="margin:0;font-size:13px;color:#163300;font-weight:500;">Due by ${opts.dueDate}</p>
      </div>
      <p style="margin:0;font-size:13px;color:#6A6C6A;">For any queries, contact your account manager.</p>
    `),
  });
}

export async function sendAssetApprovedEmail(opts: {
  to: string;
  uploaderName: string;
  assetName: string;
  approverName: string;
  clientName?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: `Asset approved: ${opts.assetName} — Mark Bot ERP`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Asset Approved ✓</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.uploaderName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your asset <strong>${opts.assetName}</strong>${opts.clientName ? ` for <strong>${opts.clientName}</strong>` : ""} has been
        <span style="color:#163300;font-weight:600;">approved</span> by ${opts.approverName}.
      </p>
      <div style="background:#f0fde8;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:13px;color:#163300;">The asset is now ready for client delivery.</p>
      </div>
      <a href="${process.env.NEXTAUTH_URL || "http://localhost:3000"}/assets"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        View Assets →
      </a>
    `),
  });
}

export async function sendAssetRejectedEmail(opts: {
  to: string;
  uploaderName: string;
  assetName: string;
  approverName: string;
  reason?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: `Asset needs revision: ${opts.assetName} — Mark Bot ERP`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Asset Needs Revision</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.uploaderName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your asset <strong>${opts.assetName}</strong> has been
        <span style="color:#dc2626;font-weight:600;">rejected</span> by ${opts.approverName} and requires revision.
      </p>
      ${opts.reason ? `<div style="background:#fef2f2;border-radius:12px;padding:16px 20px;margin-bottom:24px;"><p style="margin:0 0 4px;font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;">Feedback</p><p style="margin:0;font-size:13px;color:#b91c1c;">${opts.reason}</p></div>` : ""}
      <a href="${process.env.NEXTAUTH_URL || "http://localhost:3000"}/assets"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        View Assets →
      </a>
    `),
  });
}

export async function sendShootPostponedEmail(opts: {
  to: string | string[];
  shootTitle: string;
  oldDate: string;
  newDate: string;
  location?: string;
  clientName: string;
  teamName?: string;
  contactPerson?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: `Shoot Postponed: ${opts.shootTitle} — Mark Bot ERP`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Shoot Postponed 📅</h2>
      <p style="margin:0 0 24px;color:#6A6C6A;font-size:14px;">The following shoot has been rescheduled to a new date.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
        ${[
          ["Title", opts.shootTitle],
          ["Client", opts.clientName],
          ["Previous Date", opts.oldDate],
          ["New Date", opts.newDate],
          ...(opts.location ? [["Location", opts.location]] : []),
          ...(opts.teamName ? [["Team", opts.teamName]] : []),
          ...(opts.contactPerson ? [["Contact", opts.contactPerson]] : []),
        ]
          .map(
            ([label, value]) => `
          <tr>
            <td style="padding:8px 0;font-size:13px;color:#9ca3af;width:120px;">${label}</td>
            <td style="padding:8px 0;font-size:14px;color:#0E0F0C;font-weight:500;${label === "New Date" ? "color:#163300;" : ""}">${value}</td>
          </tr>`
          )
          .join("")}
      </table>
      <a href="${process.env.NEXTAUTH_URL || "http://localhost:3000"}/calendar"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        View in Calendar →
      </a>
    `),
  });
}

export async function sendShootCancelledEmail(opts: {
  to: string | string[];
  shootTitle: string;
  date: string;
  location?: string;
  clientName: string;
  teamName?: string;
  contactPerson?: string;
}) {
  await sendEmail({
    to: opts.to,
    subject: `Shoot Cancelled: ${opts.shootTitle} — Mark Bot ERP`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Shoot Cancelled ❌</h2>
      <p style="margin:0 0 24px;color:#6A6C6A;font-size:14px;">The following shoot has been cancelled.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
        ${[
          ["Title", opts.shootTitle],
          ["Client", opts.clientName],
          ["Date", opts.date],
          ...(opts.location ? [["Location", opts.location]] : []),
          ...(opts.teamName ? [["Team", opts.teamName]] : []),
          ...(opts.contactPerson ? [["Contact", opts.contactPerson]] : []),
        ]
          .map(
            ([label, value]) => `
          <tr>
            <td style="padding:8px 0;font-size:13px;color:#9ca3af;width:120px;">${label}</td>
            <td style="padding:8px 0;font-size:14px;color:#0E0F0C;font-weight:500;">${value}</td>
          </tr>`
          )
          .join("")}
      </table>
      <div style="background:#fef2f2;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
        <p style="margin:0;font-size:13px;color:#b91c1c;">Please check with your manager for further instructions.</p>
      </div>
      <a href="${process.env.NEXTAUTH_URL || "http://localhost:3000"}/calendar"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        View in Calendar →
      </a>
    `),
  });
}

export async function sendAccountCreatedEmail(opts: {
  to: string;
  name: string;
  email: string;
  tempPassword: string;
  loginUrl?: string;
  isClient?: boolean;
}) {
  const url = opts.loginUrl || `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/auth/login`;
  await sendEmail({
    to: opts.to,
    subject: "Your Mark Bot ERP account is ready",
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Welcome to Mark Bot! 🎉</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.name},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your ${opts.isClient ? "client portal" : "team"} account has been created.
        Use the credentials below to log in.
      </p>
      <div style="background:#f8f8f8;border-radius:12px;padding:20px 24px;margin-bottom:24px;border:1px solid #e5e7eb;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding:6px 0;font-size:13px;color:#9ca3af;width:100px;">Email</td>
            <td style="padding:6px 0;font-size:14px;color:#0E0F0C;font-weight:500;">${opts.email}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;font-size:13px;color:#9ca3af;">Password</td>
            <td style="padding:6px 0;font-size:14px;color:#0E0F0C;font-weight:600;font-family:monospace;">${opts.tempPassword}</td>
          </tr>
        </table>
      </div>
      <p style="margin:0 0 20px;font-size:13px;color:#dc2626;font-weight:500;">
        ⚠️ Please change your password after your first login.
      </p>
      <a href="${url}"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        Log in to Mark Bot →
      </a>
    `),
  });
}

export async function sendBuyerWelcomeEmail(opts: {
  to: string;
  buyerName: string;
  organizationName: string;
  email: string;
  tempPassword: string;
  loginUrl?: string;
  trialDays?: number;
}) {
  const url = opts.loginUrl || `${process.env.NEXTAUTH_URL || "https://app.markbot.in"}/auth/login`;
  const trialNote = opts.trialDays
    ? `<p style="margin:0 0 20px;font-size:13px;color:#454745;">Your ${opts.trialDays}-day trial is now active. Add your team and start managing content right away.</p>`
    : "";
  await sendEmail({
    to: opts.to,
    subject: `Welcome to Mark Bot — ${opts.organizationName} is live`,
    html: wrap(`
      <h2 style="margin:0 0 8px;color:#0E0F0C;font-size:22px;">Welcome to Mark Bot</h2>
      <p style="margin:0 0 20px;color:#6A6C6A;font-size:14px;">Hi ${opts.buyerName},</p>
      <p style="margin:0 0 24px;color:#454745;font-size:15px;line-height:1.6;">
        Your workspace <strong>${opts.organizationName}</strong> has been provisioned on Mark Bot.
        You are signed in as the Director — invite your team, add your clients, and run your agency from one dashboard.
      </p>
      ${trialNote}
      <div style="background:#f8f8f8;border-radius:12px;padding:20px 24px;margin-bottom:24px;border:1px solid #e5e7eb;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding:6px 0;font-size:13px;color:#9ca3af;width:120px;">Login URL</td>
            <td style="padding:6px 0;font-size:14px;color:#0E0F0C;font-weight:500;"><a href="${url}" style="color:#163300;">${url}</a></td>
          </tr>
          <tr>
            <td style="padding:6px 0;font-size:13px;color:#9ca3af;">Email</td>
            <td style="padding:6px 0;font-size:14px;color:#0E0F0C;font-weight:500;">${opts.email}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;font-size:13px;color:#9ca3af;">Temp password</td>
            <td style="padding:6px 0;font-size:14px;color:#0E0F0C;font-weight:600;font-family:monospace;">${opts.tempPassword}</td>
          </tr>
        </table>
      </div>
      <p style="margin:0 0 20px;font-size:13px;color:#dc2626;font-weight:500;">
        For security, you will be asked to change this password on your first login.
      </p>
      <a href="${url}"
         style="display:inline-block;background:#163300;color:#9FE870;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;text-decoration:none;">
        Open Mark Bot →
      </a>
    `),
  });
}
