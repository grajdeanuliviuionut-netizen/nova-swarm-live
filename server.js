const express = require('express');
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
  chartData: [100, 102, 101, 105, 104, 108]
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
    const change = (Math.random() * 40) - 15;
    trade.currentPnl = change;
    if (change > trade.peakPnl) trade.peakPnl = change;

    let closeReason = null;
    if (change > 15 && change <= trade.peakPnl - 10) closeReason = 'TRAILING';
    else if (change <= -10) closeReason = 'STOP LOSS';
    else if (trade.ticksOpen > 10) closeReason = 'TIME STOP';

    trade.ticksOpen++;

    if (closeReason) {
      log('TRADER', `CLOSED ${trade.token} at ${change.toFixed(1)}% [${closeReason}]`);
      state.dailyPnl += change * 0.0002;
      if (change > 0) state.wins++; else state.losses++;
      state.recentTrades.unshift({ token: trade.token, pnl: change, reason: closeReason });
      if (state.recentTrades.length > 10) state.recentTrades.pop();
      state.openTrade = null;
    } else {
      log('RISK', `Monitoring ${trade.token} @ ${change.toFixed(1)}%`);
    }
  } else {
    log('STRATEGIST', 'Setup found. Passing to Risk.');
    log('RISK', 'Risk checks passed. 0.02 SOL approved.');
    state.openTrade = {
      token: 'WIF',
      entry: 2.45,
      size: 0.02,
      currentPnl: 0,
      peakPnl: 0,
      ticksOpen: 0
    };
    log('TRADER', 'PAPER BUY WIF @ 2.45');
  }

  state.chartData.push(state.chartData[state.chartData.length - 1] + (Math.random() * 10) - 5);
  if (state.chartData.length > 30) state.chartData.shift();
}

setInterval(botLoop, 8000);
botLoop();

app.get('/api/status', (req, res) => {
  state.equity = 2.0 + state.dailyPnl;
  res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :' + (process.env.PORT || 3000)));
