
export type Tick = {
  price: number,
  timestamp: number,
}

export type PriceData = {
  binanceTimestamp: number,
  binancePrice: number,
  chainlinkTimestamp: number,
  chainlinkPrice: number,
}