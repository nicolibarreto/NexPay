import app from "./app.js";
import { appConfig } from "./config/env.js";
import { database } from "./database.js";
import { logEvent } from "./logger.js";

const server = app.listen(appConfig.port, () => {
  logEvent("info", "server.started", { port: appConfig.port });
});

function shutdown(): void {
  server.close(() => {
    database.close();
    logEvent("info", "server.stopped");
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
