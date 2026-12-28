import { Request, Response } from "express";

import { getCurrentChainlinkTick } from "../services/chainlink";
import { logger } from '../monitor/logger';

export const getCurrentChainlinkQuote = async (req: Request, res: Response): Promise<Response> => {
  try {
    return res.status(200).send(getCurrentChainlinkTick());
  } catch (error) {
    logger.error(`getCurrentQuote error => ${error}`);
    return res.status(500).json({ error });
  }
};