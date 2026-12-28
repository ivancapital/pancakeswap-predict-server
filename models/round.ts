
export type Round = {
  id: string,
  startAt: string,
  lockAt: string,
  closeAt: string,
  lockPrice: number,
  closePrice: number,
  lockRoundId: string,
  closeRoundId: string,
  totalAmount: number,
  bullAmount: number,
  bearAmount: number
}