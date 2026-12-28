import { ethers, Contract, CallOverrides } from 'ethers';
import { get } from 'lodash';
import { JsonRpcProvider } from "@ethersproject/providers";
import { Wallet } from "@ethersproject/wallet";
import { parseUnits } from 'ethers/lib/utils'

import chainlinkOracleAbi from '../config/abi/chainlinkOracle.json';
import pancakePredictionAbi from '../config/abi/pancakePrediction.json';
import { PancakePredictionV2, PancakePredictionV2__factory } from "../types/typechain";

export interface ChainLinkOracleContract extends Contract {
  latestAnswer,
  latestRound,
  latestTimestamp
}

export enum GAS_PRICE {
  default = '5',
  fast = '6',
  instant = '7',
  super = '10',
  testnet = '10',
}

export const GAS_PRICE_GWEI = {
  default: parseUnits(GAS_PRICE.default, 'gwei').toString(),
  fast: parseUnits(GAS_PRICE.fast, 'gwei').toString(),
  instant: parseUnits(GAS_PRICE.instant, 'gwei').toString(),
  super: parseUnits(GAS_PRICE.super, 'gwei').toString(),
  testnet: parseUnits(GAS_PRICE.testnet, 'gwei').toString(),
} 

export const BSC_RPC = "https://bsc-dataseed1.binance.org/";
export const BSC_RPC2 = "https://bnb-mainnet.g.alchemy.com/v2/jCDgutpBEwWtg1IJSEuKuzF6IcPV_2zY"; // "https://bsc.rpc.blxrbdn.com";

export const QUICK_NODE_BSC_RPC = "wss://patient-dimensional-emerald.bsc.quiknode.pro/4aab3bace6b32ad13d80fabf05f01525d404ec2a/";

//const CHAINLINK_ORACLE_BNBUSD = "0xD276fCF34D54A926773c399eBAa772C12ec394aC";
const CHAINLINK_ORACLE_BNBUSD = "0x0567f2323251f0aab15c8dfb1967e4e8a7d42aee";
export const PANCAKE_PREDICTION = "0x18b2a687610328590bc8f2e5fedde3b582a49cda";
export const PREDICTION_OPERATOR_ADDRESS = "0xf5b4c4e9e8fb4b0cc961197b6c512c66dcf55e01";

const simpleRpcProvider = new ethers.providers.JsonRpcProvider(BSC_RPC);

export const getRpcProvider = () => simpleRpcProvider;

export const getQuickNodeWebSocketProvider = () => {
  return new ethers.providers.WebSocketProvider(QUICK_NODE_BSC_RPC);
}

const getContract = (abi: any, address: string, signer?: ethers.Signer | ethers.providers.Provider) => {
  const signerOrProvider = signer ?? simpleRpcProvider
  return new ethers.Contract(address, abi, signerOrProvider)
}

const getChainlinkOracleAddress = () => {
  return CHAINLINK_ORACLE_BNBUSD
}

const getPancakePredictionAddress = () => {
  return PANCAKE_PREDICTION
}

export const getWalletBalance = async address => {
  const balanceWei = await simpleRpcProvider.getBalance(address);
  const balanceBnb = ethers.utils.formatEther(balanceWei);
  
  return balanceBnb;
}

export const getCurrentBlockData = async () => {
  const currentBlock = await simpleRpcProvider.getBlockNumber();
  const blockTimestamp = (await simpleRpcProvider.getBlock(currentBlock)).timestamp;

  return [currentBlock, blockTimestamp];
}

export const getChainlinkOracleContract = (signer?: ethers.Signer | ethers.providers.Provider) => {
  return getContract(chainlinkOracleAbi, getChainlinkOracleAddress(), signer) as ChainLinkOracleContract
}

export const getPredictionContractWithRPC = (privateKey: string, rpc: string) => {
  const provider = new JsonRpcProvider(rpc, { name: 'binance', chainId: 56 });
  const signer = new Wallet(privateKey, provider);

  const predictionContract = (
    PancakePredictionV2__factory.connect(PANCAKE_PREDICTION, signer)
  ) as PancakePredictionV2;

  return predictionContract;
}

export const getPredictionContractWithoutSigner = () => {
  return new ethers.Contract(getPancakePredictionAddress(), pancakePredictionAbi, simpleRpcProvider)
}

export const getPredictionContractWithoutSignerWithRPC = (rpc: string) => {
  const provider = new ethers.providers.JsonRpcProvider(rpc);

  return new ethers.Contract(getPancakePredictionAddress(), pancakePredictionAbi, provider);
}

export const getPredictionContractWithWebSocketProvider = () => {
  const provider = getQuickNodeWebSocketProvider();

  return new ethers.Contract(getPancakePredictionAddress(), pancakePredictionAbi, provider);
}

export const getSigner = (privateKey: string) => {
  const provider = new JsonRpcProvider(BSC_RPC, { name: 'binance', chainId: 56 });
  const signer = new Wallet(privateKey, provider);

  return signer;
}

export const callWithGasPrice = async (
  contract: Contract,
  methodName: string,
  methodArgs: any[] = [],
  overrides: CallOverrides = null,
  gasPrice 
): Promise<ethers.providers.TransactionResponse> => {
  const contractMethod = get(contract, methodName);

  const tx = await contractMethod(
    ...methodArgs,
    { ...overrides, gasPrice },
  );

  return tx;
}