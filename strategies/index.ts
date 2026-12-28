import * as fs from 'fs';

import * as ComplexTrade from './complex-trade';
import * as TrendTrade from './trend-trade';
import * as MonitorForLog from './monitor';
import { getCurrentBinanceTick } from '../services/binance';
import { getCurrentChainlinkTick } from '../services/chainlink';
import { getNextRound, getPredictionTimer } from '../services/prediction';
import { paused } from '../services/prediction';
import { logger } from '../monitor/logger';
import { getWallet } from '../global/data';
import { getBalance_ } from '../routes/account';
import { convertDateToString } from '../utils/utilsHelper';
import { ALERT_LEVEL, sendEmail } from '../monitor/email';

var _strategy: STRATEGIES;
var _privateKey: string;

const TIMER_INTERVAL_MILISECONDS = 1000; // 1 second
const PRICE_OUTDATE_SECONDS: number = 60;

export enum STRATEGIES {
  STRONG_TREND_TRADE = 'Strong Trend Trade',
  COMPLEX_TRADE = 'Complex Trade',
  MONITOR_FOR_LOG = 'Monitor For Log',
}

export const resetTime = () => {
  switch(_strategy) {
    case STRATEGIES.STRONG_TREND_TRADE:
      TrendTrade.resetValues();
      break;
    case STRATEGIES.COMPLEX_TRADE:
      ComplexTrade.resetValues();
      break;
  }
}

export const getPrivateKey = () => _privateKey;

export const runPredictionStrategy = async (strategy: STRATEGIES, privateKey: string) => {
  _strategy = strategy;
  _privateKey = privateKey;

  setInterval(() => {
    timer();
  }, TIMER_INTERVAL_MILISECONDS);

  const wallet = getWallet(privateKey);
  const balance = (await getBalance_(privateKey)).balance;

  resetTime();

  const message = `${strategy} strategy started. address=${wallet.address} balance=${balance}`;

  logger.info(message);
  sendEmail(ALERT_LEVEL.INFO, "Prediction Start!", message);
}

export const logTrade = (fileName, epoch, position, amount, profit, totalProfit, balance, address) => {
  const time = convertDateToString(new Date());
  const trade = `${time},${epoch},${position},${amount},${profit},${totalProfit},${balance},${address}\r\n`;

  try {
    if (!fs.existsSync(fileName)) {
      const header = `Time,Epoch,Position,Amount,Profit,TotalProfit,Balance,Address\r\n`;
      fs.appendFileSync(fileName, header);
    }

    fs.appendFileSync(fileName, trade);
  } catch (error) {
    console.log('logTrade error!', error);
  }
}

export const getStrategyParameters = (strategyId: STRATEGIES) => {
  switch(strategyId) {
    case STRATEGIES.COMPLEX_TRADE:
      return ComplexTrade.getParameters();
    case STRATEGIES.STRONG_TREND_TRADE:
      return TrendTrade.getParameters();      
    case STRATEGIES.MONITOR_FOR_LOG:
      return MonitorForLog.getParameters();            
  }
}

export const setStrategyParameters = (strategyId: STRATEGIES, parameters) => {
  switch(strategyId) {
    case STRATEGIES.COMPLEX_TRADE:
      return ComplexTrade.setParameters(parameters);
    case STRATEGIES.STRONG_TREND_TRADE:
      return TrendTrade.setParameters(parameters);
    case STRATEGIES.MONITOR_FOR_LOG:
      return MonitorForLog.setParameters(parameters);   
    default: return false;
  }
}

const timer = async () => {
  const timer = getPredictionTimer();
  
  switch(_strategy) {
    case STRATEGIES.COMPLEX_TRADE:
      ComplexTrade.onTimer(timer);
      break;    
    case STRATEGIES.STRONG_TREND_TRADE:
      TrendTrade.onTimer(timer);
      break;
    case STRATEGIES.MONITOR_FOR_LOG:
      MonitorForLog.onTimer(timer);
      break;      
  }
}

const priceOutdated = () => {
  const binanceTick = getCurrentBinanceTick();
  const chainlinkTick = getCurrentChainlinkTick();

  const binanceOffset: number = (Date.now() - binanceTick.timestamp * 1000) / 1000;
  const chainlinkOffset: number = (Date.now() - chainlinkTick.timestamp * 1000) / 1000;

  const outDated = binanceOffset > PRICE_OUTDATE_SECONDS || chainlinkOffset > PRICE_OUTDATE_SECONDS;

  if (outDated) {
    logger.warn(`price data is outdated! binance=${binanceTick.timestamp} chainlink=${chainlinkTick.timestamp} now=${Date.now()}`);
  }

  return outDated;
}