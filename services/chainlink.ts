import * as fs from 'fs';

import { broadcastDataToSocketClients } from '../services/socket-api';
import { getChainlinkOracleContract } from '../utils/contractHelper';
import { formatBigNumberToFixed } from '../utils/formatHelper';
import { Tick } from '../models/tick';

const PRICE_INTERVAL_MILISECONDS = 2 * 1000; // 10 seconds
const CHAINLINK_QUOTE_FEED_EVENT = "ChainlinkQuoteFeed";
const TICK_DIR_NAME = './tick';

var _chainLinkTick: Tick = { price: 0, timestamp: 0 };
var _contract = getChainlinkOracleContract();

export const getCurrentChainlinkTick = () => { return _chainLinkTick; }

export const startChainlinkService = async () => {
  setInterval(async () => {
    await fetchPrice();
  }, PRICE_INTERVAL_MILISECONDS);
}

export const fetchPrice = async () => {
  const latestRoundData = await _contract.latestRoundData();
  const roundId = parseFloat(formatBigNumberToFixed(latestRoundData[1].toJSON(), 0, 0));
  const price = parseFloat(formatBigNumberToFixed(latestRoundData[1].toJSON(), 3, 8));
  const timestamp = parseInt(formatBigNumberToFixed(latestRoundData[3].toJSON(), 0, 0));

  if (timestamp <= _chainLinkTick.timestamp) {
    return;
  }

  _chainLinkTick.price = price;
  _chainLinkTick.timestamp = timestamp;

  if (process.env.SAVE_TICK == "1") {
    savePrice(price, timestamp, roundId);
  }

  broadcastDataToSocketClients(CHAINLINK_QUOTE_FEED_EVENT, _chainLinkTick);
};

const savePrice = (price: number, timestamp: number, roundId: number) => {
  const date = new Date();
  const fileName = getFileName(date);
  const data = `${timestamp},${price},${roundId},${Math.floor(date.getTime() / 1000)}\r\n`

  fs.appendFile(fileName, data, error => {
    if (error) {
      console.log('chainlink tick save error!', error);
    }
  });
}

const getFileName = (date: Date) => {
  const year = date.getUTCFullYear();
  const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = date.getUTCDate().toString().padStart(2, '0');
  const folderPath = `${TICK_DIR_NAME}/${year}-${month}`;

  return `${folderPath}/chainlink-${date.getUTCFullYear()}-${month}-${day}.csv`;
}