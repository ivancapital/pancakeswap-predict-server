import * as mailer from 'nodemailer';

import { logger } from './logger';

export enum ALERT_LEVEL {
  DEBUG = "Debug",
  INFO = "Info",
  WARNING = "Warning",
  ERROR = "Error",
}

export const sendEmail = async (alertLevel: ALERT_LEVEL, title: string, content: string) => {
  const transporter = mailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.SENDER_EMAIL,
      pass: process.env.SENDER_EMAIL_APP_PASSWORD
    }
  });

  const mailOptions = {
    from: process.env.SENDER_EMAIL,
    to: process.env.ALERT_EMAIL,
    subject: `[Prediction Server][${alertLevel}] ${title}`,
    text: content
  };

  try {
    await transporter.sendMail(mailOptions);
  } catch (error) {
    logger.error(`sendEmail error! ${error}`);
  }
}