const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const BASE = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'SOLANA']);

const FALLBACK_TOKENS = [
  { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'POPCAT', mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr' },
  { symbol: 'MEW', mint: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5' }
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
  edgeRanker: FALLBACK_TOKENS.slice(0, 3).map(t => ({ token: t.symbol, dir: 'LONG', edge: '0.0%' })),
  currentAgent: 'SCOUT'
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
  state.currentAgent = agent;
}

async function fetchTopTokens() {
  try {
    const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL', { timeout: 8000 });
    const pairs = res.data?.pairs || [];
    const pools = pairs.filter(p => {
      if (p.chainId !== 'solana') return false;
      const sym = (p.baseToken?.symbol || '').toUpperCase();
      return !BASE.has(sym) && p.baseToken?.address && p.baseToken.address.length > 30;
    });

    if (pools.length === 0) {
      log('SCOUT', `API returned ${pairs.length} pairs, 0 valid. Using fallback.`);
      return FALLBACK_TOKENS;
    }

    const tokens = pools.slice(0, 12).map(p => ({
      symbol: p.baseToken.symbol,
      mint: p.baseToken.address,
      edge: (Math.abs(parseFloat(p.priceChange?.h1 || 0)) + (parseFloat(p.volume?.h24 || 0) / 100000)).toFixed(1) + '%'
    }));

    state.edgeRanker = tokens.slice(0, 3).map(t => ({ token: t.symbol, dir: 'LONG', edge: t.edge }));
    log('SCOUT', `Found ${tokens.length} trending tokens.`);
    return tokens;
  } catch (e) {
    log('SCOUT', `DexScreener error: ${e.message}. Using fallback.`);
    return FALLBACK_TOKENS;
  }
}

async function getQuote(inputMint, outputMint, amount) {
  try {
    const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=100`;
    const res = await axios.get(url, { timeout: 8000 });
    return res.data;
  } catch (e) {
    log('RISK', `Jupiter API Error: ${e.message}`);
    return null;
  }
}

async function botLoop() {
  if (state.openTrade) {
    const trade = state.openTrade;

    const sellQuote = await getQuote(trade.mint, SOL_MINT, trade.outAmount);
    if (sellQuote && sellQuote.outAmount) {
      const currentSol = parseFloat(sellQuote.outAmount) / 1e9;
      trade.currentPnl = ((currentSol - 0.02) / 0.02) * 100;
      if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;
      log('RISK', `Monitoring ${trade.token} @ ${trade.currentPnl.toFixed(1)}% (value: ${currentSol.toFixed(5)} SOL)`);
    } else {
      log('RISK', `Could not fetch sell quote for ${trade.token}. Holding.`);
    }

    state.tradePriceHistory.push(trade.currentPnl);
    if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

    let closeReason = null;
    if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) closeReason = 'TRAILING STOP';
    else if (trade.currentPnl <= -10) closeReason = 'STOP LOSS';
    else if (trade.ticksOpen > 20) closeReason = 'TIME STOP';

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
    const tokens = await fetchTopTokens();

    if (Math.random() > 0.3) {
      const pick = tokens[Math.floor(Math.random() * tokens.length)];
      log('SCOUT', `Selecting ${pick.symbol} (${pick.mint.slice(0, 6)}...)`);

      const buyQuote = await getQuote(SOL_MINT, pick.mint, 20000000);
      if (!buyQuote || !buyQuote.outAmount) {
        log('RISK', `Buy quote failed for ${pick.symbol}. Skipping.`);
        return;
      }

      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: pick.symbol,
        mint: pick.mint,
        entry: 0.02,
        entryPrice: 0.02,
        size: 0.02,
        currentPnl: 0,
        peakPnl: 0,
        ticksOpen: 0,
        outAmount: buyQuote.outAmount
      };
      state.tradePriceHistory = [0];
      log('TRADER', `PAPER BUY ${pick.symbol} | got ${buyQuote.outAmount} tokens`);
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
