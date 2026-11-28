const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const BASE_SYMBOLS = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'SOLANA']);
const FALLBACK = [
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
    const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL', { timeout: 8000 });
    const pools = (res.data.pairs || []).filter(p => {
      if (p.chainId !== 'solana') return false;
      const sym = (p.baseToken?.symbol || '').toUpperCase();
      return !BASE_SYMBOLS.has(sym);
    });

    if (pools.length === 0) return FALLBACK;

    state.edgeRanker = pools.slice(0, 3).map(p => {
      const change = parseFloat(p.priceChange?.h1 || 0);
      return {
        token: p.baseToken.symbol,
        dir: change >= 0 ? 'LONG' : 'SHORT',
        edge: (Math.abs(change) + (parseFloat(p.volume?.h24 || 0) / 100000)).toFixed(1) + '%'
      };
    });

    return pools.slice(0, 15).map(p => ({
      symbol: p.baseToken.symbol,
      mint: p.baseToken.address
    }));
  } catch (e) {
    return FALLBACK;
  }
}

async function getLivePrice(mint) {
  try {
    const res = await axios.get(`https://lite-api.jup.ag/price/v3?ids=${mint}`, { timeout: 6000 });
    const data = res.data[mint];
    return data ? data.usdPrice : null;
  } catch (e) {
    return null;
  }
}

async function getQuote(mint) {
  try {
    const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${SOL_MINT}&outputMint=${mint}&amount=20000000&slippageBps=100`;
    const res = await axios.get(url, { timeout: 8000 });
    return res.data;
  } catch (e) {
    return null;
  }
}

async function botLoop() {
  if (state.openTrade) {
    const trade = state.openTrade;
    const livePrice = await getLivePrice(trade.mint);

    if (livePrice && trade.entryPrice) {
      trade.currentPnl = ((livePrice / trade.entryPrice) - 1) * 100;
      if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;
    }

    state.tradePriceHistory.push(trade.currentPnl);
    if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

    log('RISK', `Monitoring ${trade.token} @ ${trade.currentPnl.toFixed(1)}%`);

    let closeReason = null;
    if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) closeReason = 'TRAILING STOP';
    else if (trade.currentPnl <= -10) closeReason = 'STOP LOSS';
    else if (trade.ticksOpen > 60) closeReason = 'TIME STOP';

    trade.ticksOpen++;

    if (closeReason) {
      const solChange = (trade.currentPnl / 100) * trade.size * 0.99;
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
      state.currentAgent = 'SCOUT';
    }
  } else {
    log('SCOUT', 'Scanning DexScreener for memecoins...');

    if (Math.random() > 0.4) {
      const tokens = await getTrendingTokens();
      const pick = tokens[Math.floor(Math.random() * tokens.length)];

      if (!pick || !pick.mint) {
        log('SCOUT', 'No valid memecoin found.');
        return;
      }

      log('STRATEGIST', `Setup found for ${pick.symbol}. Fetching Jupiter quote...`);
      const quote = await getQuote(pick.mint);
      const entryPrice = await getLivePrice(pick.mint);

      if (!quote || !entryPrice) {
        log('RISK', `Quote failed for ${pick.symbol}. Skipping.`);
        return;
      }

      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: pick.symbol,
        mint: pick.mint,
        entry: entryPrice,
        entryPrice: entryPrice,
        size: 0.02,
        currentPnl: 0,
        peakPnl: 0,
        ticksOpen: 0,
        outAmount: quote.outAmount
      };
      state.tradePriceHistory = [0];
      log('TRADER', `PAPER BUY ${pick.symbol} @ $${entryPrice.toFixed(6)}`);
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
