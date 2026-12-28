import Binance from 'node-binance-api';
import * as fs from 'fs';

import { Tick } from '../models/tick';
import { addTick, updateBar } from '../global/data';

const SUBSCRIBE_SYMBOL = "BNBUSDT";
const TICK_DIR_NAME = './tick';

fs.mkdir(TICK_DIR_NAME, { recursive: true }, error => {
  if (error) {
    console.log('tick mkdir error!', error);
  }
});

const _binance = new Binance();

var _binanceTick: Tick = { price: 0, timestamp: 0 };

export const getCurrentBinanceTick = () => { return _binanceTick; }

export const startBinanceService = async () => {
  _binance.websockets.bookTickers(SUBSCRIBE_SYMBOL, data => {
    const ask = parseFloat(data.bestAsk);
    const timestamp = Math.floor(new Date().getTime() / 1000);

    if (_binanceTick.price != ask || timestamp > _binanceTick.timestamp) {
      if (process.env.SAVE_TICK == "1") {
        savePrice(data);
      }

      _binanceTick.price = ask;
      _binanceTick.timestamp = timestamp;
  
      updateBar(ask, timestamp);
      addTick(ask, timestamp);
    }
  });
};

const savePrice = (tick) => {
  if (_binanceTick.price == tick.bestAsk) {
    return;
  }

  const date = new Date();
  const fileName = getFileName(date);
  const data = `${Math.floor(date.getTime() / 1000)},${Math.round(tick.bestAsk * 10) / 10}\r\n`

  fs.appendFile(fileName, data, error => {
    if (error) {
      console.log('binance tick save error!', error);
    }
  });
}

const getFileName = (date: Date) => {
  const year = date.getUTCFullYear();
  const month = (date.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = date.getUTCDate().toString().padStart(2, '0');
  const folderPath = `${TICK_DIR_NAME}/${year}-${month}`;

  try {
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath);
    }
  } catch (err) {
    console.error(err);
  }

  return `${folderPath}/binance-${year}-${month}-${day}.csv`;
}