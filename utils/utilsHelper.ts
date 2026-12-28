
import * as CryptoJS from 'crypto-js';

export const epochToDate = epoch => {
  if (epoch < 10000000000) {  
    epoch *= 1000;
  }

  epoch = epoch + (new Date().getTimezoneOffset() * -1);
  
  return new Date(epoch);
}

export const convertDateToString = (dateTime: Date) => {
  const year = dateTime.getFullYear();
  const month = (dateTime.getMonth() + 1).toString().padStart(2, '0');
  const day = dateTime.getDate().toString().padStart(2, '0');
  const hours = dateTime.getHours().toString().padStart(2, '0');
  const minutes = dateTime.getMinutes().toString().padStart(2, '0');
  const seconds = dateTime.getSeconds().toString().padStart(2, '0');

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export const reverseString = (str: string) => {
  let charArray: string[] = str.split('');
  let reverseArray: string[] = charArray.reverse();
  let reversedStr: string = reverseArray.join('');
  
  return reversedStr;
}

export const encryptData = (value: string) => {
  const key = CryptoJS.enc.Utf8.parse(process.env.AES_KEY);
  const iv = CryptoJS.enc.Utf8.parse(process.env.AES_IV);

  const ciphertext = CryptoJS.AES.encrypt(value, key, { 
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();

  return ciphertext;
}

export const decryptData = (value: string) => {
  const key = CryptoJS.enc.Utf8.parse(process.env.AES_KEY);
  const iv = CryptoJS.enc.Utf8.parse(process.env.AES_IV);

  const decryptedData = CryptoJS.AES.decrypt(value, key, { 
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });

  return decryptedData.toString(CryptoJS.enc.Utf8);
}

export const delay = (ms: number) => {
  return new Promise( resolve => setTimeout(resolve, ms) );
}