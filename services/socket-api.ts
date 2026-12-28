import { Application } from "express";

import { startChainlinkService } from './chainlink';
import { paused, SERVER_STATUS_EVENT, startPredictionService} from './prediction';
import { logger } from '../monitor/logger';

const CONNECT_EVENT = "connection";
const DISCONNECT_EVENT = "disconnect";

const _sockets = {};

export const startSocketServer = async (app: Application) => {
  let http = require("http").Server(app);
  let io = require("socket.io")(http);

  io.on(CONNECT_EVENT, (socket: any) => {
    logger.info(`A new socket connected. ${socket.id}`);

    _sockets[socket.id] = socket;

    socket.on(DISCONNECT_EVENT, () => {
      logger.info(`Socket disconnected. ${socket.id}`);
      
      if (!_sockets[socket.id])
        return;

      delete _sockets[socket.id];
    });

    socket.emit(SERVER_STATUS_EVENT, JSON.stringify({ paused: paused() }));
  });

  const server = http.listen(process.env.SOCKET_PORT, function() {
    logger.info(`socket server listening on ${process.env.SOCKET_PORT} port...`);
  });

  await startChainlinkService();
  await startPredictionService();
};

export const broadcastDataToSocketClients = (eventName: String, data) => {
  for (const id in _sockets) {
    const socket = _sockets[id];
    
    if (!socket)
      return;

    socket.emit(eventName, JSON.stringify(data));
  }
}