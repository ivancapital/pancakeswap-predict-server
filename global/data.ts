import { Wallet } from "@ethersproject/wallet";

import { Round } from "../models/round";
import { PancakePredictionV2 } from '../types/typechain';
import { getPredictionContractWithRPC, BSC_RPC, getSigner, BSC_RPC2 } from '../utils/contractHelper';
import { reverseString } from "../utils/utilsHelper";
import { Tick } from "../models/tick";
import { Bar } from "../models/bar";

const _wallets: { [key: string]: Wallet } = {};
const _contracts: { [key: string]: PancakePredictionV2 } = {};
const _contracts2: { [key: string]: PancakePredictionV2 } = {};
const _rounds: Round[] = [];
var _closes: number[] = [];

var _lastRoundId: number = 0;

const _bars: Bar[] = [];
const _ticks: Tick[] = [];

const TIME_FRAME = 15;
const MAX_BAR_COUNT = 200;
const MAX_TICK_COUNT = 5000;
const MAX_ROUND_COUNT = 100;

export const getWallet = (privateKey: string) => {
  if (!_wallets[privateKey])
    _wallets[privateKey] = getSigner(reverseString(privateKey));
    
  return _wallets[privateKey];
};

export const getPredictionContract = (privateKey: string) => {
  if (!_contracts[privateKey])
    _contracts[privateKey] = getPredictionContractWithRPC(reverseString(privateKey), BSC_RPC) as PancakePredictionV2;
  
  return _contracts[privateKey];
};

export const getPredictionContract2 = (privateKey: string) => {
  if (!_contracts2[privateKey])
    _contracts2[privateKey] = getPredictionContractWithRPC(reverseString(privateKey), BSC_RPC2) as PancakePredictionV2;
  
  return _contracts2[privateKey];
};

export const addRound = (round: Round) => {
  _rounds.push(round);

  if (_rounds.length > MAX_ROUND_COUNT) {
    _rounds.shift();
  }
}

export const getRound = (key: string): Round => {
  return _rounds.find(r => r.id == key);
}

export const addTick = (price: number, timestamp: number) => {
  const newTick: Tick = {
    price,
    timestamp
  };

  _ticks.push(newTick);

  if (_ticks.length > MAX_TICK_COUNT) {
    _ticks.shift();
  }
}

export const getTicks = () => {
  return _ticks;
}

export const getBars = () => {
  return _bars;
}

export const updateBar = (price: number, timestamp: number) => {
  const newTime = timestamp - timestamp % TIME_FRAME;
  const last = _bars.length > 0 ? _bars[_bars.length - 1] : null;

  if (_bars.length == 0 || newTime > last.timestamp) {
    if (_bars.length > 0) {
      last.close = price;
      last.high = Math.max(price, last.high);
      last.low = Math.min(price, last.low);
    }

    const newBar: Bar = {
      open: price,
      high: price,
      low: price,
      close: price,
      timestamp: newTime
    };

    _bars.push(newBar);

    if (_bars.length > MAX_BAR_COUNT) {
      _bars.shift();
    }
  } else {
    last.high = Math.max(price, last.high);
    last.low = Math.min(price, last.low);
    last.close = price;
  }
}

export const addClose = (round: Round) => {
  if (round.closePrice == 0)
    return;
    
  const roundId = parseInt(round.id);

  if (_lastRoundId == 0 || roundId > _lastRoundId) {
    if (_lastRoundId != 0 && roundId - _lastRoundId > 1) {
      if (roundId - _lastRoundId == 2 && round.lockPrice != 0) {
        _closes.push(round.lockPrice);
      } else {
        _closes = [round.lockPrice];
      }
    }

    _closes.push(round.closePrice);
    _lastRoundId = roundId;
  } else if (roundId < _lastRoundId) {
    _closes = [round.closePrice].concat(_closes);
  }

  if (_closes.length > MAX_ROUND_COUNT) {
    _closes.shift();
  }
}

export const getCloses = () => {
  return _closes;
}