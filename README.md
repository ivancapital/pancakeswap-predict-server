# PancakeSwap Prediction Server

A Windows app for PancakeSwap Prediction, where each round asks whether the BNB price will go up or down. Watch rounds live, place bets, and test a strategy on past rounds before you use it.

The app brings live market signals, round status, wallet data, and betting controls together in one workspace. It shows BNB price updates and on-chain round activity as each five-minute round progresses, so you can monitor the bull and bear pools, position changes, deadlines, payouts, and results before and after a bet.

For strategy testing, the app uses historical round data and configurable rules to simulate entries and compare outcomes without submitting a blockchain transaction. The same settings can be used for automated or assisted trading, but live bets always carry market and smart-contract risk. Use the backtest and monitoring features first, keep any live position small, and verify wallet and network settings before enabling real transactions.

This project also provides a TypeScript and Express server for monitoring Binance Smart Chain, supplying market data, and interacting with the PancakeSwap Prediction contract (`PancakePredictionV2`) on BNB Chain.

The project provides:

- HTTP APIs for wallet balances, round data, BNB block data, and Chainlink quotes
- Binance BNB/USDT ticker and bar tracking
- Chainlink BNB/USD quote polling
- PancakeSwap Prediction round polling and contract event streaming
- Socket.IO data broadcasts
- Bull/bear betting, claiming, wallet transfers, and private-key derivation
- Automatic follow-wallet and odds-based betting
- Configurable trading strategies
- Rolling file logs and optional Gmail alerts

> **Warning:** This server can submit real blockchain transactions and handle private keys. Use testnet or small-value accounts first, keep private keys and environment variables secure, and never commit `.env` or production credentials.

## Technology

- Node.js
- TypeScript
- Express
- Socket.IO
- ethers v5 / Etherscan-compatible BNB Chain RPC
- Binance ticker WebSocket API
- Chainlink BNB/USD oracle
- PancakeSwap Prediction V2 ABI and generated TypeChain bindings
- Nodemailer
- simple-node-logger
- CryptoJS AES encryption

## Requirements

- Node.js 18 or newer
- npm
- Internet access to BNB Chain RPC and WebSocket endpoints
- A funded BNB Chain wallet for transactions
- Optional: Binance public market access and Gmail app password

The server includes a compatibility patch for the older `simple-node-logger` package under newer Node.js releases.

## Installation

```powershell
npm install
Copy-Item env.example .env
```

Edit `.env` and replace the example encryption values and optional email credentials.

## Configuration

| Variable | Description | Example |
| --- | --- | --- |
| `HTTP_PORT` | Express HTTP server port | `3010` |
| `SOCKET_PORT` | Socket.IO server port | `3011` |
| `SAVE_TICK` | Save Binance and Chainlink ticks to CSV files; `1` enables it | `0` |
| `AES_KEY` | 32-character AES key used for API payload encryption | Unique private value |
| `AES_IV` | 16-character AES initialization vector | Unique private value |
| `ALERT_EMAIL` | Recipient for monitoring emails | `alerts@example.com` |
| `SENDER_EMAIL` | Gmail account used to send alerts | `sender@gmail.com` |
| `SENDER_EMAIL_APP_PASSWORD` | Gmail app password | Gmail app password |

## Running

Development mode with automatic restarts:

```powershell
npm start
```

Production-style mode:

```powershell
npm run start:prod
```

The HTTP server starts at `http://localhost:<HTTP_PORT>` and the Socket.IO server at `http://localhost:<SOCKET_PORT>`.

A basic health check is available at:

```text
GET /
```

## Contract and Network Configuration

Network constants are configured in `utils/contractHelper.ts`:

- PancakeSwap Prediction: `0x18b2a687610328590bc8f2e5fedde3b582a49cda`
- Chainlink BNB/USD oracle: `0x0567f2323251f0aab15c8dfb1967e4e8a7d42aee`
- BSC RPC: `https://bsc-dataseed1.binance.org/`
- Binance market stream: `BNBUSDT`
- Prediction chain ID: `56`

Contract ABIs are stored in `config/abi/`. Generated ethers bindings are in `types/typechain/`.

## API Overview

Most mutating and private-key requests are protected by an encrypted `data` parameter. `data` must be base64 encoded after AES-CBC encryption using the `AES_KEY` and `AES_IV` environment values. The server decodes the payload and parses it as JSON.

Example payload shape:

```json
{
  "privateKey": "0x...",
  "betAmount": "0.01",
  "roundId": "123456",
  "gasPrice": "6"
}
```

Send it as:

```text
GET /api/predict/betUp?data=<encrypted-base64-payload>
```

### Market and Blockchain

| Method | Endpoint | Parameters |
| --- | --- | --- |
| GET | `/api/quote/chainlink/current` | None |
| GET | `/api/block/current` | None |
| GET | `/api/round?roundId=<id>` | `roundId` |
| GET | `/api/round/current` | None |
| GET | `/api/round/next` | None |

### Prediction

| Method | Endpoint | Required payload fields |
| --- | --- | --- |
| GET | `/api/predict/betUp` | `privateKey`, `betAmount`; optional `roundId`, `gasPrice` |
| GET | `/api/predict/betDown` | `privateKey`, `betAmount`; optional `roundId`, `gasPrice` |
| GET | `/api/predict/claimAll` | `privateKey` |
| GET | `/api/predict/clearAutoBets` | None |
| GET | `/api/predict/followBet` | `followBet` |
| GET | `/api/predict/oddsBet` | `oddsBet` |

Follow-bet payload fields:

```json
{
  "followBet": {
    "privateKey": "0x...",
    "followings": ["0xaddress"],
    "againstFollowings": ["0xaddress"],
    "betAmount": 0.01,
    "betPercentage": 100,
    "betTime": 20,
    "minFollowingBetAmount": 0.1,
    "minBetAmount": 0.01,
    "maxBetAmount": 1,
    "gasPrice": 6
  }
}
```

Odds-bet payload fields:

```json
{
  "oddsBet": {
    "privateKey": "0x...",
    "minOdds": 1.1,
    "maxOdds": 3,
    "minPoolSize": 10,
    "betAmount": 0.01,
    "betTime": 20,
    "gasPrice": 6
  }
}
```

### Account

| Method | Endpoint | Required payload fields |
| --- | --- | --- |
| GET | `/api/account/balance` | `privateKey` |
| GET | `/api/account/publicBalance` | `address` |
| GET | `/api/account/transfer` | `privateKey`, `destAddress`, `amount` |
| GET | `/api/account/privateKeys` | `seedPhrase`; optional `count` |

`/api/account/privateKeys` derives wallets using `m/44'/60'/0'/0/<index>` and returns private keys plus balances. This endpoint is highly sensitive and should not be exposed beyond a trusted local network.

### Strategies

| Method | Endpoint | Required input |
| --- | --- | --- |
| GET | `/api/strategy/run` | Encrypted `strategyId` and `privateKey` |
| GET | `/api/strategy/variables` | Encrypted `strategyId` |
| POST | `/api/strategy/variables` | JSON body containing encrypted `data` |

Built-in strategy IDs:

- `Monitor For Log` — monitoring-only strategy

## Socket.IO Events

The Socket.IO server broadcasts JSON-encoded event data.

| Event | Purpose |
| --- | --- |
| `ServerStatusEvent` | Prediction contract paused state |
| `ChainlinkQuoteFeed` | Latest Chainlink BNB/USD quote |
| `StartRound` | Prediction round started |
| `RoundStatusEvent` | Prediction round status updates |
| `ResetTimerEvent` | Round countdown reset |
| `BetEvent` | Bull or bear contract bet event |
| `BlockEvent` | Latest block and next-round data |

## Generated Data

The server creates local data directories at runtime:

- `log/` — rolling application logs
- `tick/` — optional Binance and Chainlink CSV files
- In-memory tick, bar, round, and close-price buffers

Set `SAVE_TICK=1` to enable CSV collection. The Binance market stream maintains 15-second bars and stores up to 200 bars or 5,000 ticks in memory.

## Project Structure

```text
config/abi/       Contract ABI JSON files
global/           Shared wallet, contract, round, tick, and bar state
log/              Generated log files
models/           TypeScript domain models
monitor/          Logger and email alerts
routes/           Express HTTP endpoints
services/         Binance, Chainlink, Prediction, Socket.IO, and auto-betting
strategies/       Monitoring and trading strategy implementations
tick/             Generated market and round CSV data
types/typechain/  Generated ethers contract bindings
utils/            Contract, encryption, and formatting helpers
```

## Security and Operational Notes

- Bind development servers only to trusted interfaces or put them behind an authenticated reverse proxy.
- The API does not implement authentication or authorization by itself.
- AES encryption protects payload transport only when the key and IV remain private; it is not account authentication.
- Private keys are cached in memory and passed directly to ethers wallets.
- Automated transactions can lose funds. Review strategy parameters and add gas, balance, and slippage controls where appropriate.
- External RPC, Binance, and Chainlink availability can affect polling and transaction behavior.
- The application is for the BNB Chain mainnet by default. Confirm contract addresses and network settings before deployment.

## Development

Compile and type-check:

```powershell
node ./node_modules/typescript/bin/tsc --noEmit
```

Run the application directly:

```powershell
node ./node_modules/ts-node/dist/bin.js ./index.ts
```

## License

ISC