import { Request, Response } from "express";

import { getStrategyParameters, runPredictionStrategy, setStrategyParameters } from "../strategies";
import { logger } from '../monitor/logger';
import { decryptPayload } from ".";

export const runStrategy = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.query.data) {
      return res.status(500).json({ error: "data parameter is required." });
    }

    const data = decryptPayload(req.query.data.toString());

    if (!data) {
      return res.status(500).json({ error: "invalid data parameter" });
    }
        
    if (!data.strategyId) {
      return res.status(500).json({ error: "strategyId parameter is required." });
    }
        
    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }

    await runPredictionStrategy(data.strategyId, data.privateKey);

    return res.status(200).send({
      success: true
    });
  } catch (error) {
    logger.error(`runStrategy error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const getStrategyVariables = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.query.data) {
      return res.status(500).json({ error: "data parameter is required." });
    }

    const data = decryptPayload(req.query.data.toString());

    if (!data) {
      return res.status(500).json({ error: "invalid data parameter" });
    }
  
    if (!data.strategyId) {
      return res.status(500).json({ error: "strategyId parameter is required." });
    }

    return res.status(200).send(getStrategyParameters(data.strategyId));
  } catch (error) {
    logger.error(`getStrategyVariables error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const setStrategyVariables = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.body.data) {
      return res.status(500).json({ error: "data parameter is required." });
    }

    const data = decryptPayload(req.body.data.toString());
    
    if (!data) {
      return res.status(500).json({ error: "invalid data parameter" });
    }
        
    if (!data.strategyId) {
      return res.status(500).json({ error: "strategyId parameter is required." });
    }

    if (!data.variables) {
      return res.status(500).json({ error: "variables parameter is required." });
    }

    logger.info(`set parameter request`, data.strategyId, data.variables);

    const result = setStrategyParameters(data.strategyId, data.variables);

    logger.info(`set parameter success. strategyId=${data.strategyId}`);

    return res.status(200).send({ result });
  } catch (error) {
    logger.error(`setStrategyVariables error => ${error}`);
    return res.status(500).json({ error });
  }
};