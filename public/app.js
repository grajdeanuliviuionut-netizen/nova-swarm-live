const tradeCtx = document.getElementById('tradeChart').getContext('2d');

const tradeChart = new Chart(tradeCtx, {
  type: 'line',
  data: {
    labels: [],
    datasets: [
      { data: [], borderColor: '#00FF00', borderWidth: 2, pointRadius: 0, fill: true, backgroundColor: 'rgba(0,255,0,0.08)', tension: 0.3 },
      { data: [], borderColor: '#fff', borderWidth: 1, pointRadius: 0, fill: false },
      { data: [], borderColor: '#FF0000', borderWidth: 1, pointRadius: 0, borderDash: [4, 4], fill: false },
      { data: [], borderColor: '#00FF00', borderWidth: 1, pointRadius: 0, borderDash: [4, 4], fill: false }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { display: false },
      y: { ticks: { color: '#555', font: { size: 8 } }, grid: { color: '#151515' } }
    }
  }
});

function setHud(trade) {
  const tokenEl = document.getElementById('hud-token');
  const pnlEl = document.getElementById('hud-pnl');
  if (!trade) {
    tokenEl.textContent = 'NO TRADE';
    pnlEl.textContent = '--';
    pnlEl.style.color = '#666';
    document.getElementById('hud-entry').textContent = '--';
    document.getElementById('hud-peak').textContent = '--';
    document.getElementById('hud-size').textContent = '--';
    document.getElementById('hud-risk').textContent = '--';
    document.getElementById('hud-target').textContent = '--';
    document.getElementById('ring-text').textContent = 'SCANNING';
    return;
  }
  tokenEl.textContent = trade.token;
  const pnl = trade.currentPnl || 0;
  pnlEl.textContent = (pnl >= 0 ? '+' : '') + pnl.toFixed(1) + '%';
  pnlEl.style.color = pnl >= 0 ? '#00FF00' : '#FF0000';
  document.getElementById('hud-entry').textContent = (trade.entry || 0).toFixed(2);
  document.getElementById('hud-peak').textContent = '+' + (trade.peakPnl || 0).toFixed(1) + '%';
  document.getElementById('hud-size').textContent = trade.size + ' SOL';
  const risk = -(trade.size * 0.10);
  const target = trade.size * 0.20;
  document.getElementById('hud-risk').textContent = risk.toFixed(4) + ' SOL';
  document.getElementById('hud-target').textContent = '+' + target.toFixed(4) + ' SOL';
  document.getElementById('ring-text').textContent = trade.token;
}

function setRanker(ranker) {
  if (!ranker || !ranker.length) return;
  const rows = ranker.map(r => `<tr><td>${r.token}</td><td class="${r.dir==='LONG'?'green':'red'}">${r.dir}</td><td>${r.edge}</td></tr>`).join('');
  const table = document.querySelector('table');
  table.innerHTML = '<tr><th>TOKEN</th><th>DIR</th><th>EDGE</th></tr>' + rows;
}

function setAgents(current) {
  document.querySelectorAll('.agent').forEach(el => {
    el.classList.toggle('active', el.textContent === current);
  });
}

function setPortfolio(data) {
  const eq = data.equity || 2;
  const pnl = data.dailyPnl || 0;
  const total = (data.wins || 0) + (data.losses || 0);
  const wr = total ? Math.round((data.wins / total) * 100) : 0;
  document.getElementById('portfolio').innerHTML = `
    <div class="row"><span class="label">EQUITY</span><span class="val">${eq.toFixed(4)} SOL</span></div>
    <div class="row"><span class="label">DAILY PNL</span><span class="${pnl>=0?'pos':'neg'}">${pnl>=0?'+':''}${pnl.toFixed(4)}</span></div>
    <div class="row"><span class="label">WINS</span><span class="pos">${data.wins||0}</span></div>
    <div class="row"><span class="label">LOSSES</span><span class="neg">${data.losses||0}</span></div>
    <div class="row"><span class="label">WIN RATE</span><span class="val">${wr}%</span></div>
    <div class="row"><span class="label">OPEN</span><span class="val">${data.openTrade ? 1 : 0}</span></div>
  `;
}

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
        <div style="display:flex;justify-content:space-between;border-bottom:1px solid #222;padding:2px 0;">
          <span>${t.token}</span>
          <span style="color:${t.pnlPct >= 0 ? 'var(--green)' : 'var(--red)'}">${t.pnlPct > 0 ? '+' : ''}${t.pnlPct.toFixed(1)}%</span>
          <span style="color:#555;">${t.reason}</span>
        </div>
      `).join('');
    } else {
      document.getElementById('recent-trades').innerText = 'No closed trades.';
    }

    setHud(data.openTrade);
    setPortfolio(data);
    setRanker(data.edgeRanker);
    setAgents(data.currentAgent);

    if (data.openTrade) {
      document.getElementById('positions').innerHTML = `
        <div style="color:var(--gold);font-weight:bold;">${data.openTrade.token}</div>
        SIZE ${data.openTrade.size} SOL<br>
        PNL ${data.openTrade.currentPnl.toFixed(1)}%<br>
        PEAK +${data.openTrade.peakPnl.toFixed(1)}%
      `;
    } else {
      document.getElementById('positions').innerText = 'NO ACTIVE TRADES';
    }

    if (data.tradePriceHistory && data.tradePriceHistory.length > 0) {
      const len = data.tradePriceHistory.length;
      tradeChart.data.labels = Array.from({length: len}, (_, i) => i);
      tradeChart.data.datasets[0].data = data.tradePriceHistory;
      tradeChart.data.datasets[1].data = Array(len).fill(0);
      tradeChart.data.datasets[2].data = Array(len).fill(-10);
      tradeChart.data.datasets[3].data = Array(len).fill(20);
      tradeChart.update('none');
    }
  } catch (e) {
    console.error(e);
  }
}

setInterval(fetchData, 2000);
fetchData();
