const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const BASE = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'SOLANA']);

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
  edgeRanker: [],
  currentAgent: 'SCOUT'
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
  state.currentAgent = agent;
}

async function getTrendingTokens() {
  try {
    const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL', { timeout: 7000 });
    const pools = (res.data.pairs || []).filter(p => {
      if (p.chainId !== 'solana') return false;
      const sym = (p.baseToken.symbol || '').toUpperCase();
      return !BASE.has(sym);
    });
    state.edgeRanker = pools.slice(0, 3).map(p => {
      const change = parseFloat(p.priceChange?.h1 || 0);
      return {
        token: p.baseToken.symbol,
        dir: change >= 0 ? 'LONG' : 'SHORT',
        edge: (Math.abs(change) + (parseFloat(p.volume?.h24 || 0) / 100000)).toFixed(1) + '%'
      };
    });
    const symbols = [...new Set(pools.map(p => p.baseToken.symbol))];
    return symbols.slice(0, 10);
  } catch (error) {
    return ['WIF', 'BONK', 'POPCAT', 'MEW'];
  }
}

function simulateStep(trade) {
  const r = Math.random();
  let delta;
  if (r < 0.60) {
    delta = (Math.random() * 10) - 5;
  } else if (r < 0.80) {
    delta = -5 - Math.random() * 8;
  } else {
    delta = 20 + Math.random() * 30;
  }
  trade.currentPnl = trade.currentPnl + (delta / 4);
  if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;
}

async function botLoop() {
  if (state.openTrade) {
    const trade = state.openTrade;
    log('RISK', `Monitoring ${trade.token} @ ${trade.currentPnl.toFixed(1)}%`);
    simulateStep(trade);

    state.tradePriceHistory.push(trade.currentPnl);
    if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

    let closeReason = null;
    if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) closeReason = 'TRAILING STOP';
    else if (trade.currentPnl <= -10) closeReason = 'STOP LOSS';
    else if (trade.ticksOpen > 20) closeReason = 'TIME STOP';

    trade.ticksOpen++;

    if (closeReason) {
      log('TRADER', `CLOSED ${trade.token} @ ${trade.currentPnl.toFixed(1)}% [${closeReason}]`);
      const solChange = (trade.currentPnl / 100) * trade.size;
      state.dailyPnl += solChange;
      if (solChange > 0) state.wins++; else state.losses++;
      state.recentTrades.unshift({ token: trade.token, pnlPct: trade.currentPnl, sol: solChange, reason: closeReason });
      if (state.recentTrades.length > 10) state.recentTrades.pop();
      state.openTrade = null;
      state.equity = 2.0 + state.dailyPnl;
      state.currentAgent = 'SCOUT';
    }
  } else {
    log('SCOUT', 'Scanning DexScreener for setups...');
    if (Math.random() > 0.3) {
      const trendingTokens = await getTrendingTokens();
      const randomToken = trendingTokens[Math.floor(Math.random() * trendingTokens.length)];
      log('STRATEGIST', `Setup found for ${randomToken}.`);
      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: randomToken, entry: 1.00, size: 0.02, currentPnl: 0, peakPnl: 0, ticksOpen: 0
      };
      state.tradePriceHistory = [0];
      log('TRADER', `PAPER BUY ${randomToken}`);
    } else {
      log('SCOUT', 'No setups found. Waiting...');
    }
  }
}

setInterval(botLoop, 4000);
botLoop();

app.get('/api/status', (req, res) => {
  state.equity = 2.0 + state.dailyPnl;
  res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :' + (process.env.PORT || 3000)));
