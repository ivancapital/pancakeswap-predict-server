import { Request, Response } from "express";
import { parseEther } from "@ethersproject/units";
import { utils } from "ethers";
import { formatBigNumberToFixed } from '../utils/formatHelper';
import { logger } from '../monitor/logger';
import { checkPayload, decryptPayload } from ".";
import { WalletInfo } from "../models/walletInfo";
import { getWallet } from "../global/data";
import { getSigner, getWalletBalance } from "../utils/contractHelper";

const DEFAULT_WALLET_COUNT = 30;

export const getBalance = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }

    const balance = await getBalance_(data.privateKey);

    return res.status(200).send(balance);
  } catch (error) {
    logger.error(`getBalance error => ${error}`);
    return res.status(500).json({ error });
  }
}

export const getBalance_ = async privateKey => {
  const signer = getWallet(privateKey);
  const balanceResponse = await signer.getBalance();
  const balance = parseFloat(formatBigNumberToFixed(balanceResponse.toJSON(), 6, 18));
  
  return {
    address: signer.address,
    balance
  };
}

export const getPublicBalance = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.address) {
      return res.status(500).json({ error: "address parameter is required." });
    }

    const balance = await getWalletBalance(data.address);

    return res.status(200).send(balance);
  } catch (error) {
    logger.error(`getPublicBalance error => ${error}`);
    return res.status(500).json({ error });
  }
}

export const transfer = async (req: Request, res: Response): Promise<Response> => {
  try {
    const [result, data] = checkPayload(req);
    if (!result) {
      return res.status(500).json(data);
    }

    if (!data.privateKey) {
      return res.status(500).json({ error: "privateKey parameter is required." });
    }

    if (!data.destAddress) {
      return res.status(500).json({ error: "destAddress parameter is required." });
    }

    if (!data.amount) {
      return res.status(500).json({ error: "amount parameter is required." });
    }    

    const response = transfer_(data.privateKey, data.destAddress, data.amount.toString());
    
    return res.status(200).send(response);
  } catch (error) {
    logger.error(`[transfer] error => ${error}`);
    return res.status(500).json({ error });
  }  
}

export const transfer_ = async (privateKey: string, destAddress: string, amount: string) => {
  const signer = getWallet(privateKey);
    
  logger.info(`transfer request submitted. ${amount} to ${destAddress}`);

  const tx = await signer.sendTransaction({
    to: destAddress,
    value: parseEther(amount)
  });

  await tx.wait();

  logger.info(`transfer ${amount} to ${destAddress} success!`);

  return {
    address: destAddress,
    amount: amount,
    message: "transfer success."
  };
}

export const getPrivateKeys = async (req: Request, res: Response): Promise<Response> => {
  try {
    if (!req.query.data) {
      return res.status(500).json({ error: "data parameter is required." });
    }

    const data = decryptPayload(req.query.data.toString());

    if (!data) {
      return res.status(500).json({ error: "invalid data parameter" });
    }

    if (!data.seedPhrase) {
      return res.status(500).json({ error: "seedPhrase parameter is required." });
    }

    const wallets: WalletInfo[] = [];
    const count = data.count ? parseInt(data.count) : DEFAULT_WALLET_COUNT;
    const hdNode = utils.HDNode.fromMnemonic(data.seedPhrase);
    
    for (var i = 0; i < count; i++) {
      const wallet = hdNode.derivePath(`m/44'/60'/0'/0/${i}`);
      const balanceResponse = await getSigner(wallet.privateKey).getBalance();
      const balance = parseFloat(formatBigNumberToFixed(balanceResponse, 6, 18));

      const walletInfo: WalletInfo = {
        address: wallet.address,
        privateKey: wallet.privateKey,
        balance: balance
      };

      wallets.push(walletInfo);
    }

    return res.status(200).send(wallets);
  } catch (error) {
    logger.error(`[getPrivateKeys] error => ${error}`);
    return res.status(500).json({ error });
  }  
}