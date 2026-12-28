
import * as fs from 'fs';

import { refreshNextRound } from '../services/prediction';
import { logger } from '../monitor/logger';
import { ALERT_LEVEL, sendEmail } from '../monitor/email';

const OBSERVE_START_TIME = 20;
const OBSERVE_END_TIME = 20;

const MAX_ERROR_COUNT = 50;
const FILE_NAME = `./tick/indicators.csv`;

const SYMBOL_NAME = `BNBUSDT`;

const _params: { [key: string]: any } = {
  running: true,
  errors: 0,
};

export const onTimer = async (timer: number) => {
  if (!_params.running) {
    return;
  }

  if (parseInt(_params.errors) >= MAX_ERROR_COUNT) {
    logger.error(`reached max error count! error count=${_params.errors}`);
    _params.running = false;

    sendEmail(ALERT_LEVEL.ERROR, "Service Stop Notice", `Service has been stoped due to reaching max error count. ${_params.errors}`);
  }

  if (timer >= OBSERVE_END_TIME && timer <= OBSERVE_START_TIME) {
    logIndicators(timer);
  }
};

export const getParameter = (key: string) => {
  return _params[key];
}

export const getParameters = () => {
  return _params;
}

export const setParameters = (parameters) => {
  const data = JSON.parse(parameters);
  const keys = Object.keys(data);

  keys.forEach(key => {
    if (_params[key] != null) {
      _params[key] = data[key];
    }
  });

  return true;
}

const logIndicators = async (timer: number) => {
  try {
    const nextRound = await refreshNextRound();

    //logger.info(`nextRound Id=${nextRound.id} total amount=${nextRound.totalAmount} bull amount=${nextRound.bullAmount} bear amount=${nextRound.bearAmount} timer=${timer}`);
    // const scan1mData: any = (await getTradingViewScanData(SYMBOL_NAME, INTERVALS_ENUM["1m"]));
    // const scan5mData: any = (await getTradingViewScanData(SYMBOL_NAME, INTERVALS_ENUM["5m"]));

    var data = `${nextRound.id},${Math.floor(new Date().getTime() / 1000)},${timer},${nextRound.totalAmount.toFixed(2)},${nextRound.bullAmount.toFixed(2)},${nextRound.bearAmount.toFixed(2)},`;
    // data += `${scan1mData.oscillators.recommendation},${scan1mData.oscillators.totalScore.toFixed(2)},${scan1mData.oscillators.buyScore},${scan1mData.oscillators.sellScore},${scan1mData.oscillators.neutral},`;
    // data += `${scan1mData.moving_averages.recommendation},${scan1mData.moving_averages.totalScore.toFixed(2)},${scan1mData.moving_averages.buyScore},${scan1mData.moving_averages.sellScore},${scan1mData.moving_averages.neutral},`;
    // data += `${scan1mData.summary.recommendation},${scan1mData.summary.totalScore.toFixed(2)},${scan1mData.summary.buyScore},${scan1mData.summary.sellScore},${scan1mData.summary.neutral},`;
    // data += `${scan5mData.oscillators.recommendation},${scan5mData.oscillators.totalScore.toFixed(2)},${scan5mData.oscillators.buyScore},${scan5mData.oscillators.sellScore},${scan5mData.oscillators.neutral},`;
    // data += `${scan5mData.moving_averages.recommendation},${scan5mData.moving_averages.totalScore.toFixed(2)},${scan5mData.moving_averages.buyScore},${scan5mData.moving_averages.sellScore},${scan5mData.moving_averages.neutral},`;
    // data += `${scan5mData.summary.recommendation},${scan5mData.summary.totalScore.toFixed(2)},${scan5mData.summary.buyScore},${scan5mData.summary.sellScore},${scan5mData.summary.neutral}\r\n`;

    fs.appendFile(FILE_NAME, data, error => {
      if (error) {
        console.log('binance tick save error!', error);
      }
    });
  } catch (error) {
    logger.error(`logIndicators error => ${error}`);

    _params.errors = parseInt(_params.errors) + 1;
    sendEmail(ALERT_LEVEL.ERROR, "Log Indicators Error!", `error count=${_params.errors} ${error.toString()}`);
  }
}
