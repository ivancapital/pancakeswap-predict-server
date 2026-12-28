import * as fs from 'fs';
const util = require('util') as typeof import('util') & {
  isArray?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
};
import * as SimpleNodeLogger from 'simple-node-logger';

// simple-node-logger 21.x uses legacy Node.js util helpers removed or deprecated in newer Node releases.

util.isArray = Array.isArray;

if (typeof util.isDate !== 'function') {
  util.isDate = (value: unknown): value is Date =>
    Object.prototype.toString.call(value) === '[object Date]';
}

const LOG_DIRECTORY = './log';

fs.mkdir(LOG_DIRECTORY, { recursive: true }, error => {
  if (error) {
    console.log('log mkdir error!', error);
  }
});

const manager = SimpleNodeLogger.createLogManager();
const options = {
  errorEventName:'error',
  logDirectory: LOG_DIRECTORY, 
  fileNamePattern:'mps-<DATE>.log',
  dateFormat:'YYYY.MM.DD',
  timestampFormat: 'YYYY-MM-DD HH:mm:ss',
};

manager.createRollingFileAppender(options);

export const logger = manager.createLogger();