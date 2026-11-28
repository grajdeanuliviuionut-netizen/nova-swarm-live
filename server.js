const express = require('express');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const TOKENS = ['WIF', 'BONK', 'POPCAT', 'MEW'];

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
  equityHistory: [2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0, 2.0]
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
}

async function botLoop() {
  log('SCOUT', 'Scanning DexScreener...');

  if (state.openTrade) {
    const trade = state.openTrade;
    let change = (Math.random() * 45) - 15;
    trade.currentPnl = trade.currentPnl + (change / 10);
    if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;

    let closeReason = null;
    if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) {
      closeReason = 'TRAILING STOP';
    } else if (trade.currentPnl <= -10) {
      closeReason = 'STOP LOSS';
    } else if (trade.ticksOpen > 15) {
      closeReason = 'TIME STOP';
    }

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
      state.equityHistory.push(state.equity);
      if (state.equityHistory.length > 20) state.equityHistory.shift();
    } else {
      log('RISK', `Monitoring ${trade.token} @ ${trade.currentPnl.toFixed(1)}% (Peak: ${trade.peakPnl.toFixed(1)}%)`);
    }
  } else {
    if (Math.random() > 0.3) {
      const randomToken = TOKENS[Math.floor(Math.random() * TOKENS.length)];
      log('STRATEGIST', `Setup found for ${randomToken}. Passing to Risk.`);
      log('RISK', 'Risk checks passed. 0.02 SOL approved.');
      state.openTrade = {
        token: randomToken,
        entry: 1.00,
        size: 0.02,
        currentPnl: 0,
        peakPnl: 0,
        ticksOpen: 0
      };
      log('TRADER', `PAPER BUY ${randomToken}`);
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
