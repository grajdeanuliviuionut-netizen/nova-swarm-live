const stateCtx = document.getElementById('stateChart').getContext('2d');
const tradeCtx = document.getElementById('tradeChart').getContext('2d');

const stateChart = new Chart(stateCtx, {
  type: 'line',
  data: { labels: [], datasets: [{ data: [], borderColor: '#FFD700', borderWidth: 1, pointRadius: 0, tension: 0.4 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { display: false } } }
});

const tradeChart = new Chart(tradeCtx, {
  type: 'line',
  data: { labels: [], datasets: [{ data: [], borderColor: '#00FF00', borderWidth: 2, pointRadius: 0, fill: true, backgroundColor: 'rgba(0,255,0,0.1)', tension: 0.3 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { display: false } } }
});

async function fetchData() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();

    document.getElementById('equity').innerText = data.equity.toFixed(4);
    document.getElementById('pnl').innerText = (data.dailyPnl >= 0 ? '+' : '') + data.dailyPnl.toFixed(4);
    document.getElementById('pnl').style.color = data.dailyPnl >= 0 ? 'var(--green)' : 'var(--red)';
    const total = data.wins + data.losses;
    document.getElementById('winrate').innerText = total > 0 ? Math.round((data.wins / total) * 100) + '%' : '0%';
    document.getElementById('trades').innerText = total;

    document.getElementById('logs').innerHTML = data.agentLogs.map(l =>
      `<div class="log-entry"><span>[${l.agent}]</span> ${l.message}</div>`
    ).join('');

    if (data.recentTrades && data.recentTrades.length > 0) {
      document.getElementById('recent-trades').innerHTML = data.recentTrades.map(t => `
        <div style="display:flex;justify-content:space-between;border-bottom:1px solid #222;padding:3px 0;">
          <span>${t.token}</span>
          <span style="color:${t.pnlPct >= 0 ? 'var(--green)' : 'var(--red)'}">${t.pnlPct > 0 ? '+' : ''}${t.pnlPct.toFixed(1)}%</span>
          <span style="color:#555;">${t.reason}</span>
        </div>
      `).join('');
    } else {
      document.getElementById('recent-trades').innerText = 'No trades closed yet.';
    }

    if (data.openTrade) {
      document.getElementById('positions').innerHTML = `
        <div style="color:var(--gold);font-weight:bold;margin-bottom:5px;">TOKEN: ${data.openTrade.token}</div>
        ENTRY: ${data.openTrade.entry}<br>
        PNL: <span style="color:${data.openTrade.currentPnl >= 0 ? 'var(--green)' : 'var(--red)'}">${data.openTrade.currentPnl.toFixed(2)}%</span><br>
        PEAK: +${data.openTrade.peakPnl.toFixed(2)}%
      `;
      document.getElementById('ring-text').innerText = data.openTrade.token + '\n' + data.openTrade.currentPnl.toFixed(1) + '%';
      document.getElementById('ring-text').style.color = data.openTrade.currentPnl >= 0 ? 'var(--green)' : 'var(--red)';
    } else {
      document.getElementById('positions').innerText = 'NO ACTIVE TRADES';
      document.getElementById('ring-text').innerText = 'SCANNING...';
      document.getElementById('ring-text').style.color = 'var(--gold)';
    }

    if (data.stateEstimatorHistory && data.stateEstimatorHistory.length > 0) {
      stateChart.data.labels = data.stateEstimatorHistory.map((_, i) => i);
      stateChart.data.datasets[0].data = data.stateEstimatorHistory;
      stateChart.update('none');
    }
    if (data.tradePriceHistory && data.tradePriceHistory.length > 0) {
      tradeChart.data.labels = data.tradePriceHistory.map((_, i) => i);
      tradeChart.data.datasets[0].data = data.tradePriceHistory;
      tradeChart.update('none');
    }
  } catch (e) {
    console.error(e);
  }
}

setInterval(fetchData, 2000);
fetchData();
