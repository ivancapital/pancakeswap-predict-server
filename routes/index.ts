import { Application, Request, Response } from 'express';

import { getCurrentChainlinkQuote } from './quote';
import { getRoundById, getCurrentRound, getNextRound } from './round';
import { betUp, betDown, claimAll, clearBets, oddsBet, followBet } from './predict';
import { getBalance, getPrivateKeys, getPublicBalance, transfer } from './account';
import { decryptData } from '../utils/utilsHelper';
import { getCurrentBlockInfo } from './block';
import { getStrategyVariables, runStrategy, setStrategyVariables } from './strategy';

export const assignRoutes = (app: Application) => {
  app.get("/", async (req: Request, res: Response): Promise<Response> => {
    return res.status(200).send("*** prediction server is running! ***");
  });

  // quote
  app.get("/api/quote/chainlink/current", getCurrentChainlinkQuote);

  // blockchain
  app.get("/api/block/current", getCurrentBlockInfo);

  // round
  app.get("/api/round", getRoundById);
  app.get("/api/round/current", getCurrentRound);
  app.get("/api/round/next", getNextRound);

  // predict
  app.get("/api/predict/betUp", betUp);
  app.get("/api/predict/betDown", betDown);
  app.get("/api/predict/followBet", followBet);
  app.get("/api/predict/oddsBet", oddsBet);
  app.get("/api/predict/clearAutoBets", clearBets);
  app.get("/api/predict/claimAll", claimAll);
  
  // account
  app.get("/api/account/balance", getBalance);
  app.get("/api/account/publicBalance", getPublicBalance);
  app.get("/api/account/transfer", transfer);
  app.get("/api/account/privateKeys", getPrivateKeys);

  // strategy
  app.get("/api/strategy/run", runStrategy);
  app.get("/api/strategy/variables", getStrategyVariables);
  app.post("/api/strategy/variables", setStrategyVariables); 
};

export const decryptPayload = (payload: string) => {
  try {
    var decoded = Buffer.from(payload, 'base64').toString('binary');
    var decrypted = decryptData(decoded);

    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

export const checkPayload = (req: Request) => {
  if (!req.query.data) {
    return [false, { error: "data parameter is required." }];
  }

  const data = decryptPayload(req.query.data.toString());

  if (!data) {
    return [false, { error: "invalid data parameter" }];
  }

  return [true, data];
}