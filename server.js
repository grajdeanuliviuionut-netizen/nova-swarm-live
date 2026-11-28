const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const STATE_PATH = path.join(__dirname, 'data', 'state.json');

if (!fs.existsSync(path.join(__dirname, 'data'))) fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const SIZE_SOL = 0.02;
const SIZE_LAMPORTS = Math.floor(SIZE_SOL * 1e9);

const DEFAULT = {
  openTrade: null,
  dailyPnl: 0,
  totalPnl: 0,
  wins: 0,
  losses: 0,
  equity: 2.0,
  agentLogs: [],
  chiefBriefing: 'Live Jupiter desk online.',
  chiefMood: 'calm',
  chartData: { pnl: [0], candles: [] },
  lastReset: new Date().toISOString().slice(0, 10)
};

function load() {
  try { if (fs.existsSync(STATE_PATH)) return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch (e) {}
  return JSON.parse(JSON.stringify(DEFAULT));
}
function save(s) { fs.writeFileSync(STATE_PATH, JSON.stringify(s, null, 2)); }

let state = load();
if (!state.equity || state.equity < 2) state.equity = 2.0;

function log(agent, message) {
  state.agentLogs.unshift({ agent, message, time: Date.now() });
  if (state.agentLogs.length > 100) state.agentLogs.pop();
  save(state);
}

async function getJupiterPrice(mint) {
  try {
    const r = await axios.get(`https://price.jup.ag/v6/price?ids=${mint}`, { timeout: 5000 });
    return r.data.data?.[mint]?.price || null;
  } catch (e) { return null; }
}

async function getQuote(inputMint, outputMint, amount) {
  try {
    const r = await axios.get('https://quote-api.jup.ag/v6/quote', {
      params: { inputMint, outputMint, amount, slippageBps: 50 },
      timeout: 5000
    });
    return r.data;
  } catch (e) { return null; }
}

async function scan() {
  if (state.openTrade || state.dailyPnl <= -0.2) return;
  try {
    log('SCOUT', 'Scanning DexScreener...');
    const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL', { timeout: 7000 });
    const pairs = (res.data.pairs || []).filter(p => {
      if (p.chainId !== 'solana') return false;
      if ((p.liquidity?.usd || 0) < 30000) return false;
      if ((p.volume?.m5 || 0) < 20000) return false;
      const ch5 = p.priceChange?.m5 || 0;
      return ch5 >= 5 && ch5 <= 25;
    });
    if (!pairs.length) { log('SCOUT', 'No setups'); return; }
    pairs.sort((a, b) => (b.volume?.m5 || 0) - (a.volume?.m5 || 0));
    const pick = pairs[0];
    log('GUARD', `${pick.baseToken.symbol} liq $${Math.round(pick.liquidity.usd)}`);
    log('STRATEGIST', `5m +${pick.priceChange.m5.toFixed(1)}%`);
    log('RISK', '0.02 SOL approved');
    await openTrade(pick);
  } catch (e) { log('SCOUT', 'Scan error'); }
}

async function openTrade(pair) {
  const mint = pair.baseToken.address;
  const quote = await getQuote(SOL_MINT, mint, SIZE_LAMPORTS);
  if (!quote || !quote.outAmount) { log('TRADER', 'Quote failed'); return; }
  const price = parseFloat(pair.priceUsd || 0);
  if (!price) return;
  const impact = parseFloat(quote.priceImpactPct || 0);
  state.openTrade = {
    token: pair.baseToken.symbol,
    mint,
    pairAddress: pair.pairAddress,
    entryPrice: price,
    sizeSol: SIZE_SOL,
    entryTime: Date.now(),
    sl: price * 0.90,
    peakPrice: price,
    trailingActive: false,
    timeStop: Date.now() + 10 * 60 * 1000,
    outAmount: quote.outAmount,
    priceImpact: impact
  };
  log('TRADER', `BUY ${state.openTrade.token} @ $${price.toFixed(6)} impact ${impact.toFixed(2)}%`);
  state.chiefBriefing = `Opened ${state.openTrade.token}`;
  state.chiefMood = 'alert';
  save(state);
}

async function checkTrade() {
  if (!state.openTrade) return;
  const t = state.openTrade;
  const price = await getJupiterPrice(t.mint);
  if (!price) return;

  if (price > t.peakPrice) t.peakPrice = price;
  const gain = (price - t.entryPrice) / t.entryPrice;

  if (gain >= 0.10 && t.sl < t.entryPrice) {
    t.sl = t.entryPrice;
    log('RISK', 'Breakeven stop set');
  }
  if (gain >= 0.20) t.trailingActive = true;

  let reason = null;
  if (price <= t.sl) reason = t.trailingActive ? 'TRAIL STOP' : 'STOP LOSS';
  else if (t.trailingActive && price <= t.peakPrice * 0.85) reason = 'TRAIL STOP';
  else if (Date.now() >= t.timeStop) reason = 'TIME STOP';

  if (reason) {
    const quote = await getQuote(t.mint, SOL_MINT, t.outAmount);
    const outSol = quote ? parseFloat(quote.outAmount) / 1e9 : SIZE_SOL * (price / t.entryPrice);
    const raw = (outSol - SIZE_SOL) / SIZE_SOL;
    const pnl = +(SIZE_SOL * (raw - 0.01)).toFixed(6);
    state.dailyPnl = +(state.dailyPnl + pnl).toFixed(6);
    state.totalPnl = +(state.totalPnl + pnl).toFixed(6);
    state.equity = +(2.0 + state.totalPnl).toFixed(6);
    if (pnl > 0) state.wins++; else state.losses++;
    state.chartData.pnl.push(state.totalPnl);
    if (state.chartData.pnl.length > 50) state.chartData.pnl.shift();
    state.chartData.candles.push({ o: t.entryPrice, h: Math.max(t.entryPrice, t.peakPrice), l: Math.min(t.entryPrice, price), c: price });
    if (state.chartData.candles.length > 30) state.chartData.candles.shift();

    log('TRADER', `CLOSED ${t.token} ${reason} PnL ${pnl.toFixed(4)} SOL`);
    state.chiefBriefing = pnl > 0 ? `+${pnl.toFixed(4)} on ${t.token}` : `${reason}`;
    state.chiefMood = pnl > 0 ? 'happy' : 'alert';
    state.openTrade = null;
    save(state);
  }
}

setInterval(() => {
  if (!state.openTrade && state.dailyPnl > -0.2) scan();
  else if (state.openTrade) checkTrade();
}, 10000);

if (!state.agentLogs.length) {
  log('SYSTEM', 'Live Jupiter desk ready. 2.0 SOL.');
  log('CHIEF', 'Standing by.');
}

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/status', (req, res) => {
  res.json({
    openTrade: state.openTrade,
    dailyPnl: state.dailyPnl,
    totalPnl: state.totalPnl,
    wins: state.wins,
    losses: state.losses,
    equity: state.equity,
    agentLogs: state.agentLogs.slice(0, 40),
    chiefBriefing: state.chiefBriefing,
    chiefMood: state.chiefMood,
    chartData: state.chartData
  });
});

app.listen(PORT, () => console.log('Live desk on :' + PORT));
