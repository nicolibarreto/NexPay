import app from "./app.js";
import { appConfig } from "./config/env.js";
import { database } from "./database.js";

const server = app.listen(appConfig.port, () => {
  console.log(`NexPay API disponível em http://localhost:${appConfig.port}`);
});

function shutdown(): void {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
