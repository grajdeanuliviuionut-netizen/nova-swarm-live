const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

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
  stateEstimatorHistory: [100, 102, 101, 105, 104, 108]
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
}

async function getTrendingTokens() {
  try {
    const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL', { timeout: 7000 });
    const pools = (res.data.pairs || []).filter(p => p.chainId === 'solana');
    const symbols = [...new Set(pools.map(p => p.baseToken.symbol))];
    return symbols.slice(0, 10);
  } catch (error) {
    console.error('DexScreener API Error:', error.message);
    return ['WIF', 'BONK', 'POPCAT', 'MEW'];
  }
}

async function botLoop() {
  if (state.openTrade) {
    const trade = state.openTrade;
    let change = (Math.random() * 20) - 10;
    trade.currentPnl = trade.currentPnl + (change / 3);
    if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;

    state.tradePriceHistory.push(trade.currentPnl);
    if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

    let closeReason = null;
    if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) closeReason = 'TRAILING STOP';
    else if (trade.currentPnl <= -10) closeReason = 'STOP LOSS';
    else if (trade.ticksOpen > 20) closeReason = 'TIME STOP';

    trade.ticksOpen++;

    if (closeReason) {
      const solChange = (trade.currentPnl / 100) * trade.size;
      state.dailyPnl += solChange;
      if (solChange > 0) state.wins++; else state.losses++;

      state.recentTrades.unshift({
        token: trade.token,
        pnlPct: trade.currentPnl,
        sol: solChange,
        reason: closeReason
      });
      if (state.recentTrades.length > 10) state.recentTrades.pop();

      log('TRADER', `CLOSED ${trade.token} @ ${trade.currentPnl.toFixed(1)}% [${closeReason}]`);
      state.openTrade = null;
      state.equity = 2.0 + state.dailyPnl;
    } else {
      log('RISK', `Monitoring ${trade.token} @ ${trade.currentPnl.toFixed(1)}% (Peak: ${trade.peakPnl.toFixed(1)}%)`);
    }
  } else {
    log('SCOUT', 'Scanning DexScreener for Solana pools...');
    if (Math.random() > 0.4) {
      const trendingTokens = await getTrendingTokens();
      const randomToken = trendingTokens[Math.floor(Math.random() * trendingTokens.length)];
      log('STRATEGIST', `Setup found for ${randomToken}.`);
      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: randomToken,
        entry: 1.00,
        size: 0.02,
        currentPnl: 0,
        peakPnl: 0,
        ticksOpen: 0
      };
      state.tradePriceHistory = [0];
      log('TRADER', `PAPER BUY ${randomToken}`);
    } else {
      log('SCOUT', 'No setups found. Waiting...');
    }
  }

  const lastState = state.stateEstimatorHistory[state.stateEstimatorHistory.length - 1];
  state.stateEstimatorHistory.push(lastState + (Math.random() * 10 - 4));
  if (state.stateEstimatorHistory.length > 30) state.stateEstimatorHistory.shift();
}

setInterval(botLoop, 4000);
botLoop();

app.get('/api/status', (req, res) => {
  state.equity = 2.0 + state.dailyPnl;
  res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :' + (process.env.PORT || 3000)));
