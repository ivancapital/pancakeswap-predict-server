
import { getCurrentRound, getNextRound, getPreviousRound } from '../services/prediction';
import { getCurrentBinanceTick } from '../services/binance';
import { fetchPrice, getCurrentChainlinkTick } from '../services/chainlink';
import { bet_, claim_, claimable_ } from '../routes/predict';
import { getBalance_, transfer_ } from '../routes/account';
import { getRoundById_ } from '../routes/round';
import { getBars, getCloses, getWallet } from '../global/data';
import { logger } from '../monitor/logger';
import { ALERT_LEVEL, sendEmail } from '../monitor/email';
import { getPrivateKey, logTrade } from '../strategies';
import { Trade } from '../models/bet';
import { PriceData } from '../models/tick';

const CLAIM_TIME = 240;

const MAX_ERROR_COUNT = 20; // need to be checked when you want to run for a long time without monitoring
const MIN_BALANCE = 0.1;
const LOG_FILE_NAME = "trend-trade-history.csv";
const MIN_BNB_PRICE = 1000000;

const ERROR_RETRY_COUNT = 3;

const _trades: { [key: string]: Trade } = {};
const _params: { [key: string]: any } = {
  running: 1,
  errors: 0,
  betTime: 10,
  bullBetAmount: 0.35,
  bearBetAmount: 0.35,
  maShortPeriod: 6,
  maLongPeriod: 18,
  maLong2Period: 30,
  minPoolSize: 0.5,
  condition: "l10T <= -0.2 && bPrevO >= -4 && bPrevO <= 2 && avgBH >= 0.2 ? 3 : 0",
  transferAmount: 5,
  transferBalance: 10,
  bullProfit: 0,
  bullWinCount: 0,
  bullLostCount: 0,
  bearProfit: 0,
  bearWinCount: 0,
  bearLostCount: 0
};

var _prices: PriceData[] = [];
var _oracleChangedPrices: PriceData[] = [];

var _lastOracleTime: number = 0;
var _totalProfit: number = 0;
var _hasBet: boolean = false;

export const onTimer = async (timer: number) => {
  if (_params.running == 0) {
    return;
  }

  if (parseInt(_params.errors) >= MAX_ERROR_COUNT) {
    logger.error(`reached max error count! error count=${_params.errors}`);
    _params.running = 0;

    sendEmail(ALERT_LEVEL.ERROR, "Service Stop Notice", `Service has been stoped due to reaching max error count. ${_params.errors}`);
  }

  if (timer == CLAIM_TIME) {
    console.log(`check claim time ${Math.floor(timer / 60).toString().padStart(2, '0')}:${(timer % 60).toString().padStart(2, '0')}`);
    checkClaimWithRetry();
    return;
  }

  if (timer > _params.betTime) {
    calcIndicators(timer);
    return;
  }

  if (timer <= _params.betTime && timer >= _params.betTime - 2 && !_hasBet) {
    console.log(`check bet time ${Math.floor(timer / 60).toString().padStart(2, '0')}:${(timer % 60).toString().padStart(2, '0')}`);
    await checkBet(timer);
    return;
  }
};

export const resetValues = () => {
  _prices = [];
  _oracleChangedPrices = [];

  _hasBet = false;
}

export const getParameters = () => {
  return _params;
}

export const setParameters = (parameters) => {
  const data = JSON.parse(parameters);
  const keys = Object.keys(data);

  keys.forEach(key => {
    if (_params[key] != null) {
      if (key == "condition")
        _params[key] = data[key];
      else
        _params[key] = parseFloat(data[key]);
    }
  });

  return true;
}

const calcIndicators = (timer: number) => {
  const binanceTick = getCurrentBinanceTick();
  const chainlinkTick = getCurrentChainlinkTick();

  if (binanceTick.price == 0 || chainlinkTick.price == 0) {
    return;
  }

  const priceData: PriceData = {
    binanceTimestamp: Date.now() / 1000,
    binancePrice: binanceTick.price,
    chainlinkTimestamp: chainlinkTick.timestamp,
    chainlinkPrice: chainlinkTick.price,
  }

  _prices.push(priceData);

  if (chainlinkTick.timestamp != _lastOracleTime) {
    _oracleChangedPrices.push(priceData);
  }

  _lastOracleTime = chainlinkTick.timestamp;
}

const checkClaimWithRetry = async () => {
  var retry = 0;
  var success:boolean = false;

  while (!success && retry++ < ERROR_RETRY_COUNT) {
    success = await checkClaim();
  }

  if (!success) {
    _params.errors = parseInt(_params.errors) + 1;
    sendEmail(ALERT_LEVEL.ERROR, "CheckClaim Error!", `error count=${_params.errors} retry count=${retry}}`);
  }
}

const checkClaim = async () => {
  const currentRound = await getCurrentRound();
  const previousRoundId = currentRound.id - 1;
  const privateKey = getPrivateKey();
  const wallet = getWallet(privateKey);

  try {
    const claimable = await claimable_(wallet.address, previousRoundId.toString());
    const trade = _trades[previousRoundId.toString()];
    
    if (claimable.claimable && trade) {
      const round = await getRoundById_(previousRoundId);
      const betAmount = trade.isBull ? round.bullAmount : round.bearAmount;
      const odds = round.totalAmount / betAmount;
      const profit = odds * trade.amount * 0.97 - trade.amount;
      const offset = round.closePrice - round.lockPrice;

      _totalProfit += profit;

      if (trade.isBull) {
        _params.bullProfit += profit;
        _params.bullWinCount++;
      } else {
        _params.bearProfit += profit;
        _params.bearWinCount++;
      }

      var totalCount = _params.bullWinCount + _params.bullLostCount + _params.bearWinCount + _params.bearLostCount;

      logger.info(`you won! claim found. roundId=${previousRoundId} position=${trade.isBull ? "Up" : "Down"} betAmount=${trade.amount} profit=${profit.toFixed(3)}`);

      await claim_(privateKey, previousRoundId.toString());

      const balance = (await getBalance_(privateKey)).balance;

      logger.info(`claim success. profit=${profit.toFixed(3)} balance=${balance}`);
      var message = `Congratulation! You earned ${profit.toFixed(3)} BNB. Round = ${previousRoundId} BetAmount = ${trade.amount} Balance = ${balance.toFixed(3)} Pool Size = ${round.totalAmount.toFixed(2)} Odds = ${odds.toFixed(2)} Offset = ${offset.toFixed(2)} \r\n\r\n${trade.comment}\r\n\r\n`;
      message += `Total Profit = ${_params.bullProfit + _params.bearProfit} Total Bull Profit = ${_params.bullProfit} Total Bear Profit = ${_params.bearProfit}\r\n`;
      message += `Total Bets = ${totalCount} (${Math.round((_params.bullWinCount + _params.bearWinCount) / totalCount * 100)}% Win Rate) `;
      message += `Total Bull Bets = ${_params.bullWinCount + _params.bullLostCount} (${Math.round(_params.bullWinCount / (_params.bullWinCount + _params.bullLostCount) * 100)}% Win Rate) `;
      message += `Total Bear Bets = ${_params.bearWinCount + _params.bearLostCount} (${Math.round(_params.bearWinCount / (_params.bearWinCount + _params.bearLostCount) * 100)}% Win Rate) `;

      sendEmail(ALERT_LEVEL.INFO, "Bet Win!", message);

      logTrade(LOG_FILE_NAME, previousRoundId, trade.isBull ? "Bull" : "Bear", trade.amount, profit, _totalProfit, balance, wallet.address);

      if (balance >= parseFloat(_params.transferBalance)) {
        const amount = _params.transferAmount;
        const address = process.env.TREASURY_WALLET_ADDRESS;

        if (parseFloat(amount) > 0 && address != "") {
          await transfer_(privateKey, address, amount.toString());
          const balance = (await getBalance_(privateKey)).balance;
  
          logger.info(`transfer success. balance=${balance}`);
  
          sendEmail(ALERT_LEVEL.INFO, "Profit Transfer Success!", `Amount=${amount} BNB Treasury Wallet=${address}`);
        }
      }

      delete _trades[previousRoundId.toString()];
    } else if (trade) {
      const round = await getRoundById_(previousRoundId);
      const betAmount = trade.isBull ? round.bullAmount : round.bearAmount;
      const odds = round.totalAmount / betAmount;
      const offset = round.closePrice - round.lockPrice;

      _totalProfit -= trade.amount;

      if (trade.isBull) {
        _params.bullProfit -= trade.amount;
        _params.bullLostCount++;
      } else {
        _params.bearProfit -= trade.amount;
        _params.bearLostCount++;
      }

      var totalCount = _params.bullWinCount + _params.bullLostCount + _params.bearWinCount + _params.bearLostCount;

      const balance = (await getBalance_(privateKey)).balance;

      logger.info(`you lost! roundId=${previousRoundId} betAmount=${trade.amount} profit=${-trade.amount}`);

      var message = `Sorry, You lost ${trade.amount} BNB. Round = ${previousRoundId} BetAmount = ${trade.amount} Balance = ${balance.toFixed(3)} Pool Size = ${round.totalAmount.toFixed(2)} Odds = ${odds.toFixed(2)} Offset = ${offset.toFixed(2)}\r\n\r\n${trade.comment}\r\n\r\n`;
      message += `Total Profit = ${_params.bullProfit + _params.bearProfit} Total Bull Profit = ${_params.bullProfit} Total Bear Profit = ${_params.bearProfit}\r\n`;
      message += `Total Bets = ${totalCount} (${Math.round((_params.bullWinCount + _params.bearWinCount) / totalCount * 100)}% Win Rate) `;
      message += `Total Bull Bets = ${_params.bullWinCount + _params.bullLostCount} (${Math.round(_params.bullWinCount / (_params.bullWinCount + _params.bullLostCount) * 100)}% Win Rate) `;
      message += `Total Bear Bets = ${_params.bearWinCount + _params.bearLostCount} (${Math.round(_params.bearWinCount / (_params.bearWinCount + _params.bearLostCount) * 100)}% Win Rate) `;
      
      sendEmail(ALERT_LEVEL.INFO, "Bet Lost!", message);

      logTrade(LOG_FILE_NAME, previousRoundId, trade.isBull ? "Bull" : "Bear", trade.amount, -trade.amount, _totalProfit, balance, wallet.address);
    
      delete _trades[previousRoundId.toString()];
    }
  } catch (error) {
    logger.error(`checkClaim error => ${error}`);
    return false;
  }

  return true;
}

const calculateAverage = array => {
  return array.reduce((a: number, b: number) => a + b) / array.length;
}

const calculateMA = (array, period) => {
  const prices = array.slice(-period);

  return calculateAverage(prices);
}

const getLastAverageBinancePrice = () => {
  const binanceTick = getCurrentBinanceTick();
  const prices = _prices.filter(p => p.binanceTimestamp >= binanceTick.timestamp - 3).map(p => p.binancePrice);

  return prices.length == 0 ? binanceTick.price : calculateAverage(prices);
}

const checkBet = async (timer) => {
  try {
    // check price
    await fetchPrice();
    
    const binanceTick = getCurrentBinanceTick();
    const chainlinkTick = getCurrentChainlinkTick();

    if (binanceTick.price == 0 || chainlinkTick.price == 0) {
      logger.warn(`checkBet invalid prices binance=${binanceTick.price} chainlink=${chainlinkTick.price}`);
      return;
    }

    // check offset
    const currentRound = await getCurrentRound();
    const previousRound = await getPreviousRound();
    const binancePrice = getLastAverageBinancePrice();

    const offset = chainlinkTick.price - currentRound.lockPrice;
    const bcOffset = binancePrice - chainlinkTick.price;
    const beforePrevOffset = previousRound.closePrice - previousRound.lockPrice;
    const chainlinkTime = chainlinkTick.timestamp;
    const timeOffset = (Date.now() - chainlinkTime * 1000) / 1000;

    // time offset, chainlink value sensitivity, chainlink time sensitivity
    // const chainlinkAverageCount = 3;
    // var lastPrices = _oracleChangedPrices.filter((v, i) => i >= _oracleChangedPrices.length - 3);
    // var offsetSum = 0;

    // for (var i = 0; i < lastPrices.length; i++) {
    //   if (i != 0)
    //     offsetSum += lastPrices[i].binancePrice - lastPrices[i].chainlinkPrice;
    // }

    // const cValueSensitivity = offsetSum / chainlinkAverageCount;

    // heights
    const bars = getBars();
    // const roundHeight = Math.abs(_maxAllTimeBPrice - _minAllTimeBPrice);
    const avgBarHeight = calculateAverage(bars.map(b => Math.abs(b.high - b.low)));

    // trends
    // var prices = _prices.filter((v, i) => i < _prices.length - 45).map(v => v.binancePrice);
    // const beforeLast45sTrend = prices.length == 0 ? 0 : prices[prices.length-1] - calculateAverage(prices);

    // prices = _prices.filter((v, i) => i >= _prices.length - 45).map(v => v.binancePrice);
    // const last45sTrend = prices.length == 0 ? 0 : prices[prices.length-1] - calculateAverage(prices);

    var prices = _prices.filter((v, i) => i >= _prices.length - 10).map(v => v.binancePrice);
    const last10sTrend = prices.length == 0 ? 0 : prices[prices.length-1] - calculateAverage(prices);

    prices = _prices.map(v => v.binancePrice);
    const avgTrend = prices.length == 0 ? 0 : prices[prices.length-1] - calculateAverage(prices);

    // avgerage bc offsets
    // prices = _prices.filter((v, i) => i < _prices.length - 45).map(v => v.binancePrice - v.chainlinkPrice);
    // const beforeLast45sAvgBCOffset = prices.length == 0 ? 0 : calculateAverage(prices);

    // prices = _prices.filter((v, i) => i >= _prices.length - 45).map(v => v.binancePrice - v.chainlinkPrice);
    // const last45sAvgBCOffset = prices.length == 0 ? 0 : calculateAverage(prices);
    
    // prices = _prices.map(v => v.binancePrice - v.chainlinkPrice);
    // const avgBCOffset = prices.length == 0 ? 0 : calculateAverage(prices);

    // ma
    const maShortPeriod = parseInt(_params.maShortPeriod);
    const maLongPeriod = parseInt(_params.maLongPeriod);
    const maLong2Period = parseInt(_params.maLong2Period);

    var closes = getCloses().slice();
    closes.push(chainlinkTick.price);

    const maShort = calculateMA(closes, maShortPeriod);
    const maShortOffset = chainlinkTick.price - maShort;
    const maLong = calculateMA(closes, maLongPeriod);
    const maLongOffset = chainlinkTick.price - maLong;
    const maLong2 = calculateMA(closes, maLong2Period);
    const maLong2Offset = chainlinkTick.price - maLong2;

    // wave height and count
    // var waveCount:number = 0;
    
    // const MIN_WAVE_HEIGHT = 0.4;
    // const minWaveHeight = Math.max(Math.abs(_maxAllTimeBPrice - _minAllTimeBPrice) / 3, MIN_WAVE_HEIGHT);

    // var max = 0;
    // var min = MIN_BNB_PRICE;
    // var startPrice = _prices[0].binancePrice;
    // var sumWaveHeight = 0, prevStartPrice = 0;
    // var wavePosition = Position.HOUSE;

    // for (var i = 0; i < _prices.length; i++) {
    //   var price = _prices[i].binancePrice;
    //   var waveOffset = price - startPrice;
    //   var position = waveOffset > 0 ? Position.BULL : Position.BEAR;

    //   min = Math.min(price, min);
    //   max = Math.max(price, max);

    //   if (Math.abs(waveOffset) >= minWaveHeight && wavePosition != position) {
    //     if (prevStartPrice != 0)
    //       sumWaveHeight += Math.abs(startPrice - prevStartPrice);

    //     prevStartPrice = startPrice;
    //     wavePosition = position;

    //     waveCount++;
    //   }

    //   if (price <= min && wavePosition == Position.BEAR) {
    //     min = price;
    //     max = price;
    //     startPrice = price;
    //   }

    //   if (price >= max && wavePosition == Position.BULL) {
    //     min = price;
    //     max = price;
    //     startPrice = price;
    //   }
    // }

    // if (prevStartPrice != 0)
    //   sumWaveHeight += Math.abs(startPrice - prevStartPrice);

    // const avgWaveHeight = waveCount > 0 ? sumWaveHeight / waveCount : 0;

    // pool size
    const poolSize = (currentRound.totalAmount + previousRound.totalAmount) / 2;

    //logger.info(`checkBet timer=${timer} bcOffset=${bcOffset.toFixed(2)} binance=${binanceTick.price} avgBinance=${binancePrice} chainlink=${chainlinkTick.price} chainlink time=${chainlinkTick.timestamp} timeOffset=${timeOffset} offset=${offset.toFixed(2)} beforePrevOffset=${beforePrevOffset.toFixed(2)} cVS=${cValueSensitivity.toFixed(2)} rH=${roundHeight.toFixed(2)} avgBH=${avgBarHeight.toFixed(2)} avgWH=${avgWaveHeight.toFixed(2)} waveC=${waveCount} bl45T=${beforeLast45sTrend.toFixed(2)} l45T=${last45sTrend.toFixed(2)} l10T=${last10sTrend.toFixed(2)} avgT=${avgTrend.toFixed(2)} bl45AvgBCO=${beforeLast45sAvgBCOffset.toFixed(2)} l45AvgBCO=${last45sAvgBCOffset.toFixed(2)} avgBCO=${avgBCOffset.toFixed(2)} maShortOffset=${maShortOffset.toFixed(2)} maLongOffset=${maLongOffset.toFixed(2)} maLong2Offset=${maLong2Offset.toFixed(2)} maLong3Offset=${maLong3Offset.toFixed(2)} minBPOffset=${minBPOffset.toFixed(2)} maxBPOffset=${maxBPOffset.toFixed(2)} poolSize=${poolSize.toFixed(2)}`);
    logger.info(`checkBet timer=${timer} bcOffset=${bcOffset.toFixed(2)} binance=${binanceTick.price} avgBinance=${binancePrice} chainlink=${chainlinkTick.price} chainlink time=${chainlinkTick.timestamp} timeOffset=${timeOffset} offset=${offset.toFixed(2)} beforePrevOffset=${beforePrevOffset.toFixed(2)} avgBH=${avgBarHeight.toFixed(2)} l10T=${last10sTrend.toFixed(2)} avgT=${avgTrend.toFixed(2)} maShortOffset=${maShortOffset.toFixed(2)} maLongOffset=${maLongOffset.toFixed(2)} maLong2Offset=${maLong2Offset.toFixed(2)}} poolSize=${poolSize.toFixed(2)}`);

    if (poolSize < parseFloat(_params.minPoolSize)) {
      const message = `pool size is less than minimum pool size. poolSize=${poolSize} min pool size=${_params.minPoolSize}`;
      logger.warn(message);
      return;
    }

    // check condition
    const conditions = _params.condition.split(";");
    for (var i = 0; i < conditions.length; i++) {
      if (!conditions[i] || conditions[i].trim() == "")
        continue;

      const condition = conditions[i]
        .replace(/bO/g, `(${offset})`)
        .replace(/bcO/g, `(${bcOffset})`)
        .replace(/bPrevO/g, `(${beforePrevOffset})`)
        .replace(/tO/g, `(${timeOffset})`)
        // .replace(/cVS/g, `(${cValueSensitivity})`)
        // .replace(/rH/g, `(${roundHeight})`)
        .replace(/avgBH/g, `(${avgBarHeight})`)
        // .replace(/avgWH/g, `(${avgWaveHeight})`)
        // .replace(/waveC/g, `(${waveCount})`)
        // .replace(/bl45T/g, `(${beforeLast45sTrend})`)
        // .replace(/l45T/g, `(${last45sTrend})`)
        .replace(/l10T/g, `(${last10sTrend})`)
        .replace(/avgT/g, `(${avgTrend})`)
        // .replace(/bl45AvgBCO/g, `(${beforeLast45sAvgBCOffset})`)
        // .replace(/l45AvgBCO/g, `(${last45sAvgBCOffset})`)
        // .replace(/avgBCO/g, `(${avgBCOffset})`)
        .replace(/maSO/g, `(${maShortOffset})`)
        .replace(/maLO/g, `(${maLongOffset})`)
        .replace(/maL2O/g, `(${maLong2Offset})`)
        // .replace(/minBPO/g, `(${minBPOffset})`)
        // .replace(/maxBPO/g, `(${maxBPOffset})`)

      const betType = eval(condition); // 0: none, 1: bull, 2: bear

      if (betType == 0)
        continue;

      if (conditions[i].includes('maL2O') && closes.length < maLong2Period ||
          conditions[i].includes('maLO') && closes.length < maLongPeriod ||
          conditions[i].includes('maSO') && closes.length < maShortPeriod) {
        logger.warn(`Close count is less than MA Period. closes count=${closes.length}`);
        sendEmail(ALERT_LEVEL.WARNING, "Warning", `Close count is less than MA Period. closes count=${closes.length} ${currentRound.id}`);
        return;
      }

      const isBull = betType == 1;

      _hasBet = true;

      const comment = `condition=${conditions[i]}\r\nreplaced condition=${condition}`;

      await bet(isBull, comment);

      return;
    }
  } catch (error) {
    logger.error(`checkBet error => ${error}`);

    _params.errors = parseInt(_params.errors) + 1;
    sendEmail(ALERT_LEVEL.ERROR, "CheckBet Error!", `error count=${_params.errors} ${error.toString()}`);
  }
}

const bet = async (isBull: boolean, comment: string) => {
  try {
    const privateKey = getPrivateKey();
    const betAmount = isBull ? parseFloat(_params.bullBetAmount) : parseFloat(_params.bearBetAmount);
    const nextRound = await getNextRound();
    const balance = (await getBalance_(privateKey)).balance;
    const betName = `${isBull ? 'up' : 'down'} bet`;

    logger.info(`${betName} chance found. roundId=${nextRound.id}`);

    if (balance <= betAmount + MIN_BALANCE) {
      logger.warn(`prediction error. balance is not enough. balance=${balance} amount=${betAmount}`);
      sendEmail(ALERT_LEVEL.WARNING, "Balance is not enough for prediction.", `balance=${balance} prediction amount=${betAmount}`);
      
      _params.running = 0;

      return;
    }

    await bet_(nextRound.id, privateKey, betAmount.toString(), isBull, _params.gasPrice);

    logger.info(`${betName} success. bet amount=${betAmount}`);
    
    const trade:Trade = {
      epoch: nextRound.id,
      isBull,
      amount: betAmount,
      comment: `${betName}\r\n${comment}`
    }
    
    _trades[nextRound.id] = trade;
  } catch (error) {
    logger.error(`bet error => ${error}`);

    _params.errors = parseInt(_params.errors) + 1;
    sendEmail(ALERT_LEVEL.ERROR, "Bet Error!", `error count=${_params.errors} ${error.toString()}`);
  }
}