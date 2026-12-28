import express, { Application } from 'express';
import dotenv from 'dotenv';

import { assignRoutes } from './routes';
import { startSocketServer } from './services/socket-api';
import { logger } from './monitor/logger';
import { startBinanceService } from './services/binance';

dotenv.config();

const app: Application = express();

// body parsing middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// routes
assignRoutes(app);

// start server
try {
  app.listen(process.env.HTTP_PORT, (): void => {
    logger.info(`http server listening on ${process.env.HTTP_PORT} port...`);
  });
} catch (error) {
  logger.error(`start server error! ${error}`);
}

// start socket server
(async () => {
  await startBinanceService();
  await startSocketServer(app);
})();