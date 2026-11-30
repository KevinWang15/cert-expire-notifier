import prisma from "../prisma";
import { sendNotification } from "./notificationService";
import {
  buildCertificateNotificationEmail,
  domainsExpiringBy,
  domainsWithCheckFailures,
  MS_PER_DAY,
  hasSentCertificateNotificationToday,
} from "./certificateNotifications";
import { resolveNotificationThresholdDays } from "./notificationSettings";

export type AlertEvaluation = "not_due" | "already_sent" | "sent" | "undelivered";

async function evaluateLatest(userId: number): Promise<AlertEvaluation> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      emailVerifiedAt: true,
      email: true,
      name: true,
      notificationThresholdDays: true,
      domains: {
        where: {
          OR: [{ certExpiresAt: { not: null }, certError: null }, { certError: { not: null } }],
        },
        orderBy: [{ certExpiresAt: "asc" }, { domain: "asc" }],
        select: {
          domain: true,
          certExpiresAt: true,
          certIp: true,
          notes: true,
          certError: true,
        },
      },
    },
  });
  if (!user?.emailVerifiedAt) return "not_due";
  const thresholdDays = resolveNotificationThresholdDays(user.notificationThresholdDays);
  const thresholdDate = new Date(Date.now() + thresholdDays * MS_PER_DAY);
  const expiringDomains = domainsExpiringBy(user.domains, thresholdDate);
  const failedDomains = domainsWithCheckFailures(user.domains);
  if (!expiringDomains.length && !failedDomains.length) return "not_due";
  if (await hasSentCertificateNotificationToday(user.id)) return "already_sent";

  const alert = await buildCertificateNotificationEmail({
    user,
    expiringDomains,
    failedDomains,
    thresholdDays,
  });
  const result = await sendNotification({
    userId: user.id,
    to: user.email,
    subject: alert.subject,
    purpose: "CERT_ALERT",
    domains: alert.domainNames,
    preview: alert.preview,
    html: alert.html,
    text: alert.text,
    shortText: alert.shortText,
  });
  return result.sent ? "sent" : "undelivered";
}

// Both the scheduler and HTTP API run in the same notifier process.
// Serialize per account so concurrent evaluations share the persistent daily delivery check.
const pending = new Map<number, Promise<AlertEvaluation>>();

export async function evaluateCertificateAlerts(userId: number): Promise<AlertEvaluation> {
  const previous = pending.get(userId);
  const current = previous
    ? previous.then(
        () => evaluateLatest(userId),
        () => evaluateLatest(userId),
      )
    : evaluateLatest(userId);
  pending.set(userId, current);
  try {
    return await current;
  } finally {
    if (pending.get(userId) === current) pending.delete(userId);
  }
}
