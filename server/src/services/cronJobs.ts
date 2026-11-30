import cron from "node-cron";
import axios from "axios";
import prisma from "../prisma";
import { updateDomainCertificateState } from "./domainCertificateState";
import { evaluateCertificateAlerts } from "./evaluateCertificateAlerts";
import { getNextCronRun } from "../utils/cronSchedule";

const CHECK_ALL_CONCURRENCY = 10;

async function checkAllCerts(): Promise<void> {
  console.log(`[CronJob] Starting cert check for all domains at ${new Date().toISOString()}`);

  const domains = await prisma.domain.findMany();
  console.log(`[CronJob] Found ${domains.length} domains to check`);

  for (let index = 0; index < domains.length; index += CHECK_ALL_CONCURRENCY) {
    const batch = domains.slice(index, index + CHECK_ALL_CONCURRENCY);
    await Promise.all(
      batch.map(async (domain) => {
        try {
          const updated = await updateDomainCertificateState(domain.id, domain.domain);
          console.log(
            `[CronJob] Checked ${domain.domain}: expires=${updated.certExpiresAt?.toISOString() || "N/A"}, error=${updated.certError || "none"}`,
          );
        } catch (err) {
          console.error(`[CronJob] Error checking ${domain.domain}:`, err);
        }
      }),
    );
  }

  console.log(`[CronJob] Cert check complete at ${new Date().toISOString()}`);
}

async function sendCertificateNotifications(): Promise<void> {
  const users = await prisma.user.findMany({
    where: { emailVerifiedAt: { not: null }, domains: { some: {} } },
    select: { id: true },
  });
  for (const { id } of users) {
    try {
      const result = await evaluateCertificateAlerts(id);
      if (result === "sent" || result === "undelivered") {
        console.log(`[CronJob] Account ${id} certificate notification: ${result}`);
      }
    } catch (err) {
      console.error(`[CronJob] Certificate alert evaluation failed for account ${id}:`, err);
    }
  }
}

async function pingHealthcheck(): Promise<void> {
  const pingUrl = process.env.HEALTHCHECKS_PING_URL;
  if (!pingUrl) {
    return;
  }

  try {
    await axios.get(pingUrl, { timeout: 10000 });
    console.log("[CronJob] Healthcheck ping sent successfully");
  } catch (err) {
    console.error("[CronJob] Healthcheck ping failed:", err);
  }
}

export function initCronJobs(): void {
  const cronExpression = process.env.CERT_CHECK_CRON || "0 * * * *";

  if (!cron.validate(cronExpression) || getNextCronRun(cronExpression) === null) {
    throw new Error(`Invalid CERT_CHECK_CRON expression: ${cronExpression}`);
  }

  console.log(`[CronJob] Initializing cron jobs with schedule: ${cronExpression}`);

  cron.schedule(cronExpression, async () => {
    try {
      await checkAllCerts();
      await sendCertificateNotifications();
      await pingHealthcheck();
    } catch (err) {
      console.error("[CronJob] Error in scheduled task:", err);
    }
  });

  console.log("[CronJob] Cron jobs initialized");
}
