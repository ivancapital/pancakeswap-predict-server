import { formatEther } from "@ethersproject/units";

import { broadcastDataToSocketClients } from '../services/socket-api'
import { getRoundById_ } from '../routes/round';
import { logger } from '../monitor/logger';
import { getPredictionContractWithoutSigner } from "../utils/contractHelper";
import { PancakePredictionV2 } from "../types/typechain";
import { BetStatus, FollowBet, OddsBet } from "../models/bet";
import { bet_ } from "../routes/predict";

var _followBet: FollowBet = null;
var _oddsBet: OddsBet = null;
var _betStatus: { [key: string]: BetStatus } = {};
var _contract = null;

const AUTO_BET_EVENT = 'AutoBetEvent';

export const setFollowBet = (bet: FollowBet) => {
  _followBet = bet;
}

export const setOddsBet = (bet: OddsBet) => {
  _oddsBet = bet;
}

export const clearAutoBets = () => {
  _followBet = null;
  _oddsBet = null;
  _betStatus = {};
}

export const autoBetTimer = async (timer: number, nextRoundId: number) => {
  if (timer == 0) {
    clearAutoBets();
    return;
  }

  if (_followBet != null)
    doFollowBet(timer, nextRoundId);
  
  if (_oddsBet != null)
    doOddsBet(timer, nextRoundId);
}

const doFollowBet = async (timer: number, nextRoundId: number) => {
  if (_followBet.betTime != timer)
    return;

  var message = '';

  try {
    // get followings bet stauts
    var status1 = await getBetStatus(_followBet.followings, nextRoundId);
    var status2 = await getBetStatus(_followBet.againstFollowings, nextRoundId);

    logger.info(`[doFollowBet] followings status`, status1, status2, _followBet.followings, _followBet.againstFollowings);

    // check if there is followings bet
    if (status1[0] == -1 && status2[0] == -1)
      return;

    // check if followings position and against followings position is same
    if (status1[0] != -1 && status2[0] != -1 && status1[0] == status2[0]) {
      logger.info(`[doFollowBet] more than two following bets positions are different.`);
      return;
    }

    var position = status1[0] != -1 ? status1[0] : (status2[0] == 0 ? 1 : 0);
    var followingBetAmount = status1[0] != -1 ? status1[1] : status2[1];
    var betAmount = _followBet.betAmount;
    var isBull = position == 0;

    if (followingBetAmount < _followBet.minFollowingBetAmount) {
      logger.warn(`[doFollowBet] followings bet amount is less than minFollowingBetAmount. followingBetAmount=${followingBetAmount} min=${_followBet.minFollowingBetAmount}`);
      return;
    }

    if (betAmount == 0) {
      betAmount = Math.round(followingBetAmount * _followBet.betPercentage / 100 * 100) / 100;
      betAmount = Math.max(betAmount, _followBet.minBetAmount);
      betAmount = Math.min(betAmount, _followBet.maxBetAmount);
    }

    // do bet
    logger.info(`[doFollowBet] executing bet... isBull=${isBull} betAmount=${betAmount} roundId=${nextRoundId}`, _followBet);

    await bet_(nextRoundId.toString(), _followBet.privateKey, betAmount.toString(), isBull, _followBet.gasPrice.toString());

    message = `${isBull ? "Bull": "Bear" } FollowingBet Success. betAmount=${betAmount}`;

    _followBet = null;
  } catch (error) {
    logger.error(`[doFollowBet] error=`, error);
    message = `FollowingBet Error! ${error}`;
  }

  broadcastDataToSocketClients(AUTO_BET_EVENT, {
    message,
  });
}

const getBetStatus = async (followings: string[], nextRoundId: number) => {
  if (_contract == null)
    _contract = getPredictionContractWithoutSigner() as PancakePredictionV2;

  var minBetAmount = 0;
  var position = -1;

  for (var address of followings) {
    if (_betStatus[address] == null || _betStatus[address].position == -1) {
      const result = await _contract.ledger(nextRoundId, address);

      const betStatus: BetStatus = {
        address,
        position: result.position,
        amount: parseFloat(formatEther(result.amount))
      };

      _betStatus[address] = betStatus;
    }

    var status = _betStatus[address];
    if (status.amount == 0)
      continue;

    if (position != -1 && position != status.position) {
      logger.warn(`[getBetStatus] followings has different position. address=${address} nextRoundId=${nextRoundId}`);
      return [-1, 0];
    }

    minBetAmount = Math.max(minBetAmount, status.amount);
    position = status.position;
  }

  return [position, minBetAmount];
}

const doOddsBet = async (timer: number, nextRoundId: number) => {
  if (_oddsBet.betTime != timer)
    return;

  var message = '';

  try {
    // get next round info
    var nextRound = await getRoundById_(nextRoundId);
      
    var totalAmount = nextRound.totalAmount;
    var upOdds = totalAmount / nextRound.bullAmount;
    var downOdds = totalAmount / nextRound.bearAmount;

    // check bet condition
    if (totalAmount < _oddsBet.minPoolSize) {
      logger.info(`[doOddsBet] pool size is not enoungh. poolSize=${totalAmount.toFixed(2)} minPoolSize=${_oddsBet.minPoolSize}`);
      return;
    }

    var position = -1;
    if (upOdds >= _oddsBet.minOdds && upOdds <= _oddsBet.maxOdds)
      position = 0;
    else if (downOdds >= _oddsBet.minOdds && downOdds <= _oddsBet.maxOdds)
      position = 1;

    if (position == -1) {
      logger.info(`[doOddsBet] bet odds is out of range. upOdds=${upOdds.toFixed(2)} downOdds=${downOdds.toFixed(2)} minOdds=${_oddsBet.minOdds} maxOdds=${_oddsBet.maxOdds}`);
      return;
    }

    // do bet
    var betAmount = _oddsBet.betAmount;
    var isBull = position == 0;

    logger.info(`[doOddsBet] executing bet... isBull=${isBull} betAmount=${betAmount} roundId=${nextRoundId} poolSize=${totalAmount} upOdds=${upOdds} downOdds=${downOdds}`);

    await bet_(nextRoundId.toString(), _oddsBet.privateKey, betAmount.toString(), isBull, _oddsBet.gasPrice.toString());

    message = `${isBull ? "Bull": "Bear" } OddsBet Success. betAmount=${betAmount} poolSize=${totalAmount} upOdds=${upOdds} downOdds=${downOdds}`;

    _oddsBet = null;
  } catch (error) {
    logger.error(`[doOddsBet] error=`, error);
    message = `OddsBet Error! ${error}`;
  }

  broadcastDataToSocketClients(AUTO_BET_EVENT, {
    message,
  });
}