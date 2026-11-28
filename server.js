const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const SOL_MINT = 'So11111111111111111111111111111111111111112';

const VERIFIED_TOKENS = [
  { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'POPCAT', mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr' }
];

let state = {
  equity: 2.0,
  dailyPnl: 0,
  wins: 0,
  losses: 0,
  openTrade: null,
  recentTrades: [],
  agentLogs: [],
  chiefBriefing: 'Systems online.',
  chiefMood: 'calm',
  tradePriceHistory: [0],
  edgeRanker: VERIFIED_TOKENS.map(t => ({ token: t.symbol, dir: 'LONG', edge: '0.0%' })),
  currentAgent: 'SCOUT'
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
  state.currentAgent = agent;
}

async function getJupQuote(inputMint, outputMint, amount) {
  try {
    const url = `https://api.jup.ag/swap/v2/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}`;
    const res = await axios.get(url, { timeout: 8000 });
    return res.data;
  } catch (error) {
    log('RISK', `Jupiter Error: ${error.message}`);
    return null;
  }
}

async function botLoop() {
  if (state.openTrade) {
    const trade = state.openTrade;

    const quote = await getJupQuote(trade.mint, SOL_MINT, trade.tokenAmount);

    if (quote && quote.outAmount) {
      const currentSolValue = parseInt(quote.outAmount) / 1e9;
      const pnlPct = ((currentSolValue - trade.size) / trade.size) * 100;

      trade.currentPnl = pnlPct;
      if (pnlPct > trade.peakPnl) trade.peakPnl = pnlPct;

      state.tradePriceHistory.push(pnlPct);
      if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

      log('RISK', `Monitoring ${trade.token} @ ${pnlPct.toFixed(2)}% (Value: ${currentSolValue.toFixed(5)} SOL)`);

      let closeReason = null;
      if (trade.peakPnl > 15 && pnlPct <= (trade.peakPnl - 10)) closeReason = 'TRAILING STOP';
      else if (pnlPct <= -10) closeReason = 'STOP LOSS';
      else if (trade.ticksOpen > 20) closeReason = 'TIME STOP';

      trade.ticksOpen++;

      if (closeReason) {
        const solChange = currentSolValue - trade.size;
        state.dailyPnl += solChange;
        if (solChange > 0) state.wins++; else state.losses++;

        state.recentTrades.unshift({
          token: trade.token,
          pnlPct: pnlPct,
          sol: solChange,
          reason: closeReason
        });
        if (state.recentTrades.length > 10) state.recentTrades.pop();

        log('TRADER', `CLOSED ${trade.token} @ ${pnlPct.toFixed(2)}% [${closeReason}]`);
        state.openTrade = null;
        state.equity = 2.0 + state.dailyPnl;
        state.currentAgent = 'SCOUT';
      }
    } else {
      log('RISK', `Could not get sell quote for ${trade.token}. Holding.`);
    }
  } else {
    log('SCOUT', 'Selecting from verified tokens...');

    if (Math.random() > 0.25) {
      const pick = VERIFIED_TOKENS[Math.floor(Math.random() * VERIFIED_TOKENS.length)];
      log('STRATEGIST', `Setup found for ${pick.symbol}. Fetching Jupiter quote...`);

      const amountLamports = 0.02 * 1e9;
      const quote = await getJupQuote(SOL_MINT, pick.mint, amountLamports);

      if (!quote || !quote.outAmount) {
        log('RISK', `Buy quote failed for ${pick.symbol}. Skipping.`);
        return;
      }

      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: pick.symbol,
        mint: pick.mint,
        entry: 1.00,
        size: 0.02,
        tokenAmount: quote.outAmount,
        currentPnl: 0,
        peakPnl: 0,
        ticksOpen: 0
      };
      state.tradePriceHistory = [0];
      log('TRADER', `PAPER BUY ${pick.symbol} | ${quote.outAmount} tokens`);
    } else {
      log('SCOUT', 'No setups found. Waiting...');
    }
  }
}

setInterval(botLoop, 5000);
botLoop();

app.get('/api/status', (req, res) => {
  state.equity = 2.0 + state.dailyPnl;
  res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :' + (process.env.PORT || 3000)));
