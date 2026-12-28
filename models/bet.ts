
export type BetStatus = {
  address: string,
  position: number,
  amount: number
}

export type FollowBet = {
  privateKey: string,
  followings: string[],
  againstFollowings: string[],
  betAmount: number,
  betPercentage: number,
  betTime: number,
  minFollowingBetAmount: number,
  minBetAmount: number,
  maxBetAmount: number,
  gasPrice: number
}

export type OddsBet = {
  privateKey: string,
  minOdds: number,
  maxOdds: number,
  minPoolSize: number,
  betAmount: number,
  betTime: number,
  gasPrice: number
}

export type Trade = {
  epoch: string,
  isBull: boolean,
  amount: number,
  comment: string,
}