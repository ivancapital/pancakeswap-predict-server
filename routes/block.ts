import { Request, Response } from "express";

import { logger } from '../monitor/logger';
import { getCurrentBlockData } from "../utils/contractHelper";

export const getCurrentBlockInfo = async (req: Request, res: Response): Promise<Response> => {
  try {
    var [blockNumber, blockTimestamp] = await getCurrentBlockData();
    return res.status(200).send({blockNumber, blockTimestamp});
  } catch (error) {
    logger.error(`[getCurrentBlockInfo] error => ${error}`);
    return res.status(500).json({ error });
  }
};
