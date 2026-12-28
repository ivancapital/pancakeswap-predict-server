import { Request, Response, Router } from "express";
import { formatEther } from "@ethersproject/units";

import { formatBigNumberToFixed } from '../utils/formatHelper';
import * as predictionService from '../services/prediction';
import { getRound } from '../global/data';
import { logger } from '../monitor/logger';
import { Round } from "../models/round";
import { getPredictionContractWithoutSigner } from "../utils/contractHelper";

export const getRoundById = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.query.roundId) {
      return res.status(500).json({ error: "roundId parameter is required." });
    }

    var round = getRound(req.query.roundId.toString());
    if (!round || round.closePrice == 0 || round.lockPrice == 0) {
      round = await getRoundById_(req.query.roundId);
    }

    return res.status(200).send(round);
  } catch (error) {
    logger.error(`[getRoundById] error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const getRoundById_ = async (roundId): Promise<Round> => {
  const contract = getPredictionContractWithoutSigner();
  const roundData = await contract.rounds(roundId);

  const id = formatBigNumberToFixed(roundData[0].toJSON(), 0, 0);
  const startAt = formatBigNumberToFixed(roundData[1].toJSON(), 0, 0);
  const lockAt = formatBigNumberToFixed(roundData[2].toJSON(), 0, 0);
  const closeAt = formatBigNumberToFixed(roundData[3].toJSON(), 0, 0);
  const lockPrice = formatBigNumberToFixed(roundData[4].toJSON(), 3, 8);
  const closePrice = formatBigNumberToFixed(roundData[5].toJSON(), 3, 8);
  const lockRoundId = formatBigNumberToFixed(roundData[6].toJSON(), 0, 0);
  const closeRoundId = formatBigNumberToFixed(roundData[7].toJSON(), 0, 0);
  const totalAmount = formatEther(roundData[8]);
  const bullAmount = formatEther(roundData[9]);
  const bearAmount = formatEther(roundData[10]);

  const round: Round = {
    id,
    startAt,
    lockAt,
    closeAt,
    lockPrice: parseFloat(lockPrice),
    closePrice: parseFloat(closePrice),
    lockRoundId,
    closeRoundId,
    totalAmount: parseFloat(totalAmount),
    bullAmount: parseFloat(bullAmount),
    bearAmount: parseFloat(bearAmount)
  };

  return round;
};

export const getCurrentRound = async (req: Request, res: Response): Promise<Response> => {
  try {
    const round = await predictionService.getCurrentRound();

    return res.status(200).send(round);
  } catch (error) {
    logger.error(`[getCurrentRound] error => ${error}`);
    return res.status(500).json({ error });
  }
}

export const getNextRound = async (req: Request, res: Response): Promise<Response> => {
  try {
    const round = await predictionService.getNextRound();

    return res.status(200).send(round);
  } catch (error) {
    logger.error(`[getNextRound] error => ${error}`);
    return res.status(500).json({ error });
  }
}