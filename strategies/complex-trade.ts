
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
  betTime: 7,
  bullBetAmount: 0.1,
  bearBetAmount: 0.1,
  bcOffset: 0.3,
  chainLinkTimeOffset: 6,
  maxAvgHeight: 0.05,
  transferAmount: 5,
  transferBalance: 10,
  bullProfit: 0,
  bullWinCount: 0,
  bullLostCount: 0,
  bearProfit: 0,
  bearWinCount: 0,
  bearLostCount: 0,
  condition: "l10T <= -0.2 && bPrevO >= -4 && bPrevO <= 2 && avgBH >= 0.2 ? 3 : 0"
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

  const isBetTime = timer <= _params.betTime && timer >= _params.betTime - 2;

  await calcIndicators(isBetTime);

  if (isBetTime && !_hasBet) {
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

const calculateAverage = array => {
  return array.reduce((a: number, b: number) => a + b) / array.length;
}

const calcIndicators = async (isBetTime: boolean) => {
  if (isBetTime) {
    await fetchPrice();
  }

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

const checkBet = async (timer) => {
  try {
    const bars = getBars();
    
    if (_oracleChangedPrices.length <= 1 || bars.length == 0)
      return;

    // check bc offset bet
    const binanceTick = getCurrentBinanceTick();
    const chainlinkTick = getCurrentChainlinkTick();
    const bcOffset = binanceTick.price - chainlinkTick.price;
    const timeOffset = (Date.now() - chainlinkTick.timestamp * 1000) / 1000;

    const bcOffsetAverage = calculateAverage(_oracleChangedPrices.map(p => p.binancePrice - p.chainlinkPrice));
    const finalBCOffset = bcOffset - bcOffsetAverage;

    const timeOffsetAverage = calculateAverage(_oracleChangedPrices.slice(1).map((p, i) => 
      _oracleChangedPrices[i + 1].chainlinkTimestamp - _oracleChangedPrices[i].chainlinkTimestamp));
    const finalTimeOffset = timeOffsetAverage - timeOffset - timer;

    const avgBarHeight = calculateAverage(bars.map(b => Math.abs(b.high - b.low)));

    console.log(`bcOffset=${bcOffset.toFixed(1)} bcOffsetAverage=${bcOffsetAverage.toFixed(1)} finalBCOffset=${finalBCOffset.toFixed(1)} avgBarHeight=${avgBarHeight.toFixed(3)}`);
    console.log(`timeOffset=${timeOffset.toFixed(1)} timeOffsetAverage=${timeOffsetAverage.toFixed(1)} finalTimeOffset=${finalTimeOffset.toFixed(1)}`);
    
    if (Math.abs(finalBCOffset) >= _params.bcOffset && finalTimeOffset >= _params.chainLinkTimeOffset && avgBarHeight < _params.maxAvgHeight) {
      const comment = `bc offset bet: bcOffset=${bcOffset.toFixed(1)} bcOffsetAverage=${bcOffsetAverage.toFixed(1)} finalBCOffset=${finalBCOffset.toFixed(1)} avgBarHeight=${avgBarHeight.toFixed(3)} timeOffset=${timeOffset.toFixed(1)} timeOffsetAverage=${timeOffsetAverage.toFixed(1)} finalTimeOffset=${finalTimeOffset.toFixed(1)}`;
      logger.info(`bet chance found. `, comment);
      
      await bet(finalBCOffset > 0, comment);

      _hasBet = true;
      return;
    }

    // check condition bet
    const previousRound = await getPreviousRound();
    const beforePrevOffset = previousRound.closePrice - previousRound.lockPrice;

    var prices = _prices.filter((v, i) => i >= _prices.length - 10).map(v => v.binancePrice);
    const last10sTrend = prices.length == 0 ? 0 : prices[prices.length-1] - calculateAverage(prices);

    console.log(`beforePrevOffset=${beforePrevOffset.toFixed(1)} last10sTrend=${last10sTrend.toFixed(1)}`);

    const conditions = _params.condition.split(";");
    for (var i = 0; i < conditions.length; i++) {
      if (!conditions[i] || conditions[i].trim() == "")
        continue;

      const condition = conditions[i]
        .replace(/bcO/g, `(${bcOffset})`)
        .replace(/bPrevO/g, `(${beforePrevOffset})`)
        .replace(/avgBH/g, `(${avgBarHeight})`)
        .replace(/l10T/g, `(${last10sTrend})`)

      const betType = eval(condition); // 0: none, 1: bull, 2: bear

      if (betType == 0)
        continue;

      const isBull = betType == 1;
      const comment = `condition=${conditions[i]}\r\nreplaced condition=${condition}`;
      
      await bet(isBull, comment);

      _hasBet = true;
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