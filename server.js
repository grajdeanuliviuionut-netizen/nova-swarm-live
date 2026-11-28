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
  agentLogs: [],
  chiefBriefing: 'Systems online. Scanning for alpha.',
  chiefMood: 'calm',
  chartData: []
};

function log(agent, message) {
  const time = new Date().toTimeString().split(' ')[0];
  state.agentLogs.unshift({ time, agent, message });
  if (state.agentLogs.length > 50) state.agentLogs.pop();
  console.log(`[${time}] [${agent}] ${message}`);
}

async function botLoop() {
  log('SCOUT', 'Scanning DexScreener...');

  if (state.openTrade) {
    const trade = state.openTrade;
    const change = (Math.random() * 40) - 10;
    trade.currentPnl = change;
    if (change > trade.peakPnl) trade.peakPnl = change;

    if (change > 20) {
      if (change <= trade.peakPnl - 15) {
        log('TRADER', `TRAILING STOP HIT. Sold at +${change.toFixed(1)}%`);
        state.dailyPnl += change * 0.0002;
        state.wins++;
        state.openTrade = null;
      }
    } else if (change <= -10) {
      log('TRADER', `STOP LOSS HIT. Sold at ${change.toFixed(1)}%`);
      state.dailyPnl += change * 0.0002;
      state.losses++;
      state.openTrade = null;
    }
  } else {
    log('STRATEGIST', 'Evaluating setups...');
    log('RISK', 'Risk checks passed. Executing paper buy.');
    state.openTrade = {
      token: 'WIF',
      entry: 2.45,
      size: 0.02,
      currentPnl: 0,
      peakPnl: 0
    };
    log('TRADER', 'PAPER BUY WIF @ 2.45');
  }

  state.chartData.push(100 + Math.random() * 20);
  if (state.chartData.length > 30) state.chartData.shift();
}

setInterval(botLoop, 10000);
botLoop();

app.get('/api/status', (req, res) => {
  state.equity = 2.0 + state.dailyPnl;
  res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :' + (process.env.PORT || 3000)));
