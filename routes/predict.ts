import { Request, Response } from "express";
import { parseEther } from "@ethersproject/units";
import reduce from 'awaity/reduce';
import { formatBigNumber, formatBigNumberToFixed } from '../utils/formatHelper';
import { parseUnits } from "ethers/lib/utils";

import { PancakePredictionV2 } from '../types/typechain';
import { callWithGasPrice, GAS_PRICE_GWEI, getPredictionContractWithoutSigner } from '../utils/contractHelper';
import { getWallet, getPredictionContract } from '../global/data';
import { logger } from '../monitor/logger';
import { checkPayload } from ".";
import { clearAutoBets, setFollowBet, setOddsBet } from "../services/autoBet";
import { FollowBet, OddsBet } from "../models/bet";

export const betUp = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }

    if (!data.betAmount) {
      return res.status(500).json({ error: "betAmount parameter is required." });
    }
    
    const response = await bet_(data.roundId, data.privateKey, data.betAmount.toString(), true, data.gasPrice);
    
    return res.status(200).send(response);
  } catch (error) {
    logger.error(`betUp error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const betDown = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }

    if (!data.betAmount) {
      return res.status(500).json({ error: "betAmount parameter is required." });
    }

    const response = await bet_(data.roundId, data.privateKey, data.betAmount.toString(), false, data.gasPrice);

    return res.status(200).send(response);
  } catch (error) {
    logger.error(`betDown error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const bet_ = async (roundId: string, privateKey: string, betAmount: string, isBull: boolean, gasPrice: string) => {
  var startDate = new Date();

  const signer = getWallet(privateKey);
  const predictionContract = getPredictionContract(privateKey) as PancakePredictionV2;

  if (!roundId) {
    const currentEpoch = await predictionContract.currentEpoch();
    const round = await predictionContract.rounds(currentEpoch);
    roundId = formatBigNumberToFixed(round.epoch, 0, 0);
  }

  logger.info(`bet ${isBull ? "up" : "down"} request submitted. ${roundId} ${betAmount} ${signer.address}`);
 
  const tx = await callWithGasPrice(
    predictionContract, 
    isBull ? 'betBull' : 'betBear',
    [roundId],
    { value: parseEther(betAmount) },
    gasPrice ? parseUnits(gasPrice, 'gwei').toString() : GAS_PRICE_GWEI.fast
  );

  await tx.wait();

  const spentSeconds = (new Date().getTime() - startDate.getTime()) / 1000;
  logger.info(`bet ${isBull ? "up" : "down"} success! ${roundId} ${betAmount} ${signer.address} spent seconds=${spentSeconds}`);

  return { 
    message: "bet success.",
    spentSeconds,
  };
};

export const claimAll = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }
    
    const response = await claimAll_(data.privateKey);
    
    return res.status(200).send(response);
  } catch (error) {
    logger.error(`claimAll error => ${error}`);
    return res.status(500).json({ error });
  }
}

export const claimAll_ = async (privateKey: string) => {
  const signer = getWallet(privateKey);
  const predictionContract = getPredictionContract(privateKey) as PancakePredictionV2;
  const lengthResponse = await predictionContract.getUserRoundsLength(signer.address);
  const length: number = parseInt(formatBigNumberToFixed(lengthResponse.toJSON(), 0, 0));

  const [rounds, ledgers] = await predictionContract.getUserRounds(
      signer.address, 0, length);
  
  var index: number = -1;
  var roundIds = await reduce(rounds, async (accum: string, round) => {
    index++;

    if (ledgers[index].claimed) {
      return accum;
    }

    const claimable = await claimable_(signer.address, round.toString());

    if (claimable.claimable) {
      return `${accum},${round.toString()}`;
    }

    return accum;
  }, "");

  if (roundIds == "") {
    return {
      address: signer.address,
      claimed: false
    };
  }

  roundIds = roundIds.toString().substring(1);
  
  return await claim_(privateKey, roundIds as string);
}

export const claim_ = async (privateKey: string, roundIds: string) => {
  const signer = getWallet(privateKey);
  const predictionContract = getPredictionContract(privateKey) as PancakePredictionV2;
  var epochs = roundIds.split(",").map(id => {
    //return parseUnits(id.trim()); 
    return id.trim(); // claim parameter changed from big number to number
  });

  logger.info(`claim request submitted. ${roundIds} ${signer.address}`);
  
  const tx = await predictionContract.claim(epochs);
  await tx.wait();

  logger.info(`claim success! ${roundIds} ${signer.address}`);

  return {
    address: signer.address,
    roundIds,
    claimed: true
  };
}

export const claimable_ = async (address: string, roundId: string) => {
  const contract = getPredictionContractWithoutSigner();
  const epoch = parseUnits(roundId);
  const result = await contract.claimable(roundId, address); // claimable parameter changed from epoch(big number) to roundId(number)

  return {
    address,
    roundId,
    claimable: result
  };
}

export const followBet = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.followBet) {
      return res.status(500).json({ error: "followBet parameter is required." });
    }

    const followBet = data.followBet as FollowBet;

    setFollowBet(followBet);

    return res.status(200).send({ success: true });
  } catch (error) {
    logger.error(`followBet error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const oddsBet = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.oddsBet) {
      return res.status(500).json({ error: "oddsBet parameter is required." });
    }

    const oddsBet = data.oddsBet as OddsBet;

    setOddsBet(oddsBet);

    return res.status(200).send({ success: true });
  } catch (error) {
    logger.error(`oddsBet error => ${error}`);
    return res.status(500).json({ error });
  }
};

export const clearBets = async (req: Request, res: Response): Promise<Response> => {
  try {
    clearAutoBets();

    return res.status(200).send({ success: true });
  } catch (error) {
    logger.error(`betUp error => ${error}`);
    return res.status(500).json({ error });
  }
};
