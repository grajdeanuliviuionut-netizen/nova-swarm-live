const stateCtx = document.getElementById('stateChart').getContext('2d');
const tradeCtx = document.getElementById('tradeChart').getContext('2d');

const stateChart = new Chart(stateCtx, {
  type: 'line',
  data: { labels: [], datasets: [{ data: [], borderColor: '#FFD700', borderWidth: 1, pointRadius: 0 }] },
  options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { display: false } } }
});

const tradeChart = new Chart(tradeCtx, {
  type: 'bar',
  data: { labels: [], datasets: [{ data: [], backgroundColor: '#00FF00' }] },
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

    if (data.openTrade) {
      document.getElementById('positions').innerHTML = `
        TOKEN: ${data.openTrade.token}<br>
        ENTRY: ${data.openTrade.entry}<br>
        PNL: <span style="color:var(--green)">+${data.openTrade.currentPnl.toFixed(2)}%</span><br>
        PEAK: +${data.openTrade.peakPnl.toFixed(2)}%
      `;
      document.getElementById('ring-text').innerText = data.openTrade.token + '\n' + data.openTrade.currentPnl.toFixed(1) + '%';
      document.getElementById('ring-text').style.color = 'var(--green)';
    } else {
      document.getElementById('positions').innerText = 'NO ACTIVE TRADES';
      document.getElementById('ring-text').innerText = 'SCANNING...';
      document.getElementById('ring-text').style.color = 'var(--gold)';
    }

    if (data.chartData && data.chartData.length > 0) {
      stateChart.data.labels = data.chartData.map((_, i) => i);
      stateChart.data.datasets[0].data = data.chartData;
      stateChart.update('none');

      tradeChart.data.labels = data.chartData.slice(-15).map((_, i) => i);
      tradeChart.data.datasets[0].data = data.chartData.slice(-15).map(() => Math.random() * 100);
      tradeChart.update('none');
    }
  } catch (e) {
    console.error(e);
  }
}

setInterval(fetchData, 2000);
fetchData();
