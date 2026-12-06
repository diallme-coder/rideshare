'use strict';

const http = require('http');
const config = require('./config');
const logger = require('./lib/logger');
const db = require('./db');
const { createApp } = require('./app');
const { initSockets } = require('./sockets');
const { startScheduler } = require('./jobs/scheduler');

const app = createApp();
const server = http.createServer(app);
const io = initSockets(server);
const stopJobs = startScheduler();

server.listen(config.port, () => logger.info({ port: config.port, env: config.env }, 'ConakryGo API listening'));

function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  stopJobs();
  io.close();
  server.close(async () => {
    await db.pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error({ err }, 'unhandledRejection'));
