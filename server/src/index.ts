import { emailEnabled } from "./env";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import routes from "./routes";
import prisma from "./prisma";
import { API_PREFIX } from "@shared/config/runtime";
import { initCronJobs } from "./services/cronJobs";
import { logCertCheckProxyConfig } from "./services/certChecker";

import { getPublicAppUrl } from "./utils/url";
import { escapeHtml } from "./utils/html";

const basePath = new URL(getPublicAppUrl()).pathname.replace(/\/+$/, "");
if (basePath.startsWith("//")) throw new Error("Invalid public application path");
const app = express();
const site = express.Router();
app.use(basePath || "/", site);
site.use(express.json({ limit: "1mb" }));
site.use(cors({ credentials: true }));
site.use(API_PREFIX, routes);

const candidateStaticDirs = [
  path.resolve(__dirname, "public"),
  path.resolve(__dirname, "../../client/dist"),
];
const staticDir = candidateStaticDirs.find((dir) => fs.existsSync(dir));

if (staticDir) {
  const index = fs
    .readFileSync(path.join(staticDir, "index.html"), "utf8")
    .replace('data-email-enabled="true"', () => `data-email-enabled="${emailEnabled}"`)
    .replace('<base href="/"', () => '<base href="' + escapeHtml(basePath + "/") + '"');
  site.get("/index.html", (_req, res) => res.type("html").send(index));
  site.use(express.static(staticDir, { index: false, redirect: false }));

  site.get(/.*/, (req, res) => {
    if (path.extname(req.path)) {
      res.status(404).json({ error: "Not Found" });
      return;
    }
    res.type("html").send(index);
  });
}

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => {
  console.log("Server listening on http://localhost:" + port);
  logCertCheckProxyConfig();
  initCronJobs();
});

async function shutdown(signal: string) {
  console.log("Received " + signal + "; shutting down...");
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
