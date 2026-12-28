import * as fs from 'fs';

import { formatEther } from "@ethersproject/units";

import { broadcastDataToSocketClients } from '../services/socket-api'
import { formatBigNumberToFixed } from '../utils/formatHelper'
import { addClose, addRound, getCloses } from '../global/data';
import { getRoundById_ } from '../routes/round';
import { logger } from '../monitor/logger';
import { BSC_RPC2, PREDICTION_OPERATOR_ADDRESS, getCurrentBlockData, getPredictionContractWithoutSigner, getPredictionContractWithoutSignerWithRPC, getRpcProvider } from "../utils/contractHelper";
import { delay } from "../utils/utilsHelper";
import { autoBetTimer } from "./autoBet";
import { resetTime } from '../strategies';

const REFRESH_ROUND_IN_MILISECONDS = 20 * 1000; // 20 seconds
const TIMER_INTERVAL_IN_MILISECONDS = 1000;
const INIT_CLOSE_COUNT = 60;
const INIT_TIMER = 300;

export const SERVER_STATUS_EVENT = "ServerStatusEvent";
const START_ROUND_EVENT = "StartRound";
const BET_BULL_EVENT = "BetBull";
const BET_BEAR_EVENT = "BetBear";
const ROUND_STATUS_EVENT = "RoundStatusEvent";
const RESET_TIMER_EVENT = "ResetTimerEvent";
const BET_EVENT = "BetEvent";
const BLOCK_EVENT = "BlockEvent";

const ROUND_DATA_FILENAME = "round-data.csv";

var _currentRound, _nextRound, _previousRound, _beforePreviousRound;
var _currentRoundId: number, _nextRoundId: number = 0;
var _paused: boolean = false;
var _timer = INIT_TIMER;
var _lastBlockNumber = 0;

const refreshCurrentRound = async () => {
  try {
    const contract = getPredictionContractWithoutSigner();
    const epochResponse = await contract.currentEpoch();
  
    const nextRoundId = parseInt(formatBigNumberToFixed(epochResponse.toJSON(), 0, 0));
    _nextRound = await getRoundById_(nextRoundId);
  
    if (nextRoundId != _nextRoundId) {
      // refresh round
      _currentRound = await getRoundById_(nextRoundId - 1);
      _previousRound = await getRoundById_(nextRoundId - 2);
  
      _nextRoundId = _nextRound.id;
      _currentRoundId = _currentRound.id;
      
      if (_previousRound.closePrice == 0) {
        logger.warn(`refreshCurrentRound previouse round close price is 0. ${_previousRound.id} refetching... id=${nextRoundId - 2}`);
        _previousRound = await getRoundById_(nextRoundId - 2);

        logger.info(`refreshCurrentRound refetch previousRoundId=${_previousRound.id} closePrice=${_previousRound.closePrice}`);
      }

      if (_previousRound.closePrice != 0) {
        addRound(_previousRound);

        if (getCloses().length == 0) {
          fillPrevCloses(_previousRound.id);
        }
        
        addClose(_previousRound);
      }
      
      // update next round execution block
      await delay(5000);
      await autoBetTimer(0, _nextRoundId);

      _timer = INIT_TIMER;
      resetTime();
      
      broadcastDataToSocketClients(RESET_TIMER_EVENT, {
        epoch: _currentRoundId,
      });
    }

    // refresh prediction status
    const paused = await contract.paused();
    if (paused != _paused) {
      logger.warn(`prediction status changed. paused=${paused}`);

      _paused = paused;
  
      broadcastDataToSocketClients(SERVER_STATUS_EVENT, {
        paused
      });
    }
  } catch (error) {
    logger.error(`refreshCurrentRound error => ${error}`);
  }
}

const fillPrevCloses = async (roundId: string) => {
  const id = parseInt(roundId);

  for (var i = 1; i <= INIT_CLOSE_COUNT; i++) {
    const round = await getRoundById_(id - i);
    addClose(round);
  }
}

export const getPredictionTimer = () => _timer;

export const getCurrentRound = async () => {
  if (!_currentRound || _currentRound.lockPrice == 0)
    await refreshCurrentRound();

  return _currentRound;
}

export const getNextRound = async () => {
  if (!_nextRound)
    await refreshCurrentRound();

  return _nextRound;
}

export const getPreviousRound = async () => {
  if (!_previousRound || _previousRound.lockPrice == 0)
    await refreshCurrentRound();

  return _previousRound;
}

export const getBeforePreviousRound = async () => {
  if (!_beforePreviousRound)
    await refreshCurrentRound();

  return _beforePreviousRound;
}

export const refreshNextRound = async () => {
  _nextRound = await getRoundById_(_nextRound.id);

  return _nextRound;
}

export const paused = () => _paused;

export const startPredictionService = async () => {
  // start polling
  setInterval(async () => {
    await refreshCurrentRound();
  }, REFRESH_ROUND_IN_MILISECONDS);

  logger.info(`listening prediction contract event...`);

  const predictionContract = getPredictionContractWithoutSignerWithRPC(BSC_RPC2);

  predictionContract.on(START_ROUND_EVENT, async data => {
    const epoch = formatBigNumberToFixed(data.toJSON(), 0, 0);

    logger.info(`round has been started. ${epoch}`);

    await refreshCurrentRound();
    
    broadcastDataToSocketClients(ROUND_STATUS_EVENT, {
      event: START_ROUND_EVENT,
      epoch
    });
  });

  predictionContract.on(BET_BULL_EVENT, (address, epoch, amount) => {
    const epochValue = formatBigNumberToFixed(epoch.toJSON(), 0, 0);
    const amountValue = formatEther(amount);
    
    //logger.info(`bet bull event ${address} ${epochValue} ${amountValue}`);

    broadcastDataToSocketClients(BET_EVENT, {
      position: 'bull',
      address,
      epoch: epochValue,
      amount: amountValue
    });
  });

  predictionContract.on(BET_BEAR_EVENT, (address, epoch, amount) => {
    const epochValue = formatBigNumberToFixed(epoch.toJSON(), 0, 0);
    const amountValue = formatEther(amount);

    //logger.info(`bet bear event ${address} ${epochValue} ${amountValue}`);
    //console.log(`bet bear event ${address} ${epochValue} ${amountValue}`);

    broadcastDataToSocketClients(BET_EVENT, {
      position: 'bear',
      address,
      epoch: epochValue,
      amount: amountValue
    });    
  });
  
  setInterval(async () => {
    if (_paused)
      return;
    
    _timer--;
    
    // update block number
    await updateBlockNumber();

    await autoBetTimer(0, _nextRoundId);
  }, TIMER_INTERVAL_IN_MILISECONDS);

  //mempool subscribe test
  // try {
  //   const contract = getPredictionContractWithWebSocketProvider();

  //   contract.on(BET_BEAR_EVENT, async (event) => {
  //     console.log(`new bear event`, event);
  //   });
  // } catch (err) {
  //   console.error('Error connecting to QuickNode:', err);
  // }  
}

const updateBlockNumber = async () => {
  if (_nextRoundId == 0)
    return;

  try {
    var [blockNumber, blockTimestamp] = await getCurrentBlockData();

    if (_lastBlockNumber != blockNumber) {
      _timer = _nextRound.lockAt - blockTimestamp;

      var nextRound = await getRoundById_(_nextRoundId);

      broadcastDataToSocketClients(BLOCK_EVENT, {
        block: { blockNumber, blockTimestamp },
        nextRound,
      });
    }

    _lastBlockNumber = blockNumber;
  } catch (error) {
    logger.error(`[updateBlockNumber] error `, error);
  }
}

const saveRoundData = (roundId: number, blockNumber: number, offset: number, total: string, bullAmount: string, bearAmount: string) => {
  const data = `${roundId},${blockNumber},${offset},${total},${bullAmount},${bearAmount}\r\n`;

  fs.appendFile(`tick/${ROUND_DATA_FILENAME}`, data, error => {
    if (error) {
      console.log('round data save error!', error);
    }
  });
}