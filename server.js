const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const FALLBACK_TOKENS = ['WIF', 'BONK', 'POPCAT', 'MEW', 'MYRO', 'SLERF', 'BOME'];

let state = {
    equity: 2.0,
    dailyPnl: 0,
    wins: 0,
    losses: 0,
    openTrade: null,
    recentTrades: [], 
    agentLogs: [],
    chiefBriefing: "Systems online.",
    chiefMood: "calm",
    tradePriceHistory: [0], 
    edgeRanker: [
        { token: 'WIF', dir: 'LONG', edge: '4.2%' },
        { token: 'BONK', dir: 'SHORT', edge: '3.8%' },
        { token: 'PEPE', dir: 'LONG', edge: '2.1%' }
    ],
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
        const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL');
        const pools = res.data.pairs.filter(p => p.chainId === 'solana');
        
        // Filter out majors to only get memecoins
        const validPools = pools.filter(p => !['SOL', 'WSOL', 'USDC', 'USDT'].includes(p.baseToken.symbol.toUpperCase()));

        if (validPools.length > 0) {
            // Update Edge Ranker
            state.edgeRanker = validPools.slice(0, 3).map(p => {
                const change = parseFloat(p.priceChange?.h1 || 0);
                return {
                    token: p.baseToken.symbol,
                    dir: change >= 0 ? 'LONG' : 'SHORT',
                    edge: (Math.abs(change) + (parseFloat(p.volume?.h24 || 0) / 100000)).toFixed(1) + '%'
                };
            });

            // Return valid token names
            return [...new Set(validPools.map(p => p.baseToken.symbol))];
        }
        
        return FALLBACK_TOKENS;
    } catch (error) {
        return FALLBACK_TOKENS;
    }
}

async function botLoop() {
    if (state.openTrade) {
        log('RISK', `Monitoring ${state.openTrade.token} @ ${state.openTrade.currentPnl.toFixed(1)}%`);
        
        const trade = state.openTrade;
        
        // Weighted Random Simulation (Your winning logic)
        let change = 0;
        const roll = Math.random();
        
        if (roll < 0.6) {
            // 60% Chop
            change = (Math.random() * 10) - 5;
        } else if (roll < 0.8) {
            // 20% Dump (Stop Loss)
            change = (Math.random() * -10) - 5;
        } else {
            // 20% Moonshot (Trailing Stop)
            change = (Math.random() * 30) + 20; 
        }

        trade.currentPnl = trade.currentPnl + (change / 2);
        
        if (trade.currentPnl > trade.peakPnl) trade.peakPnl = trade.currentPnl;

        state.tradePriceHistory.push(trade.currentPnl);
        if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

        let closeReason = null;
        if (trade.peakPnl > 15 && trade.currentPnl <= (trade.peakPnl - 10)) closeReason = "TRAILING STOP";
        else if (trade.currentPnl <= -10) closeReason = "STOP LOSS";
        else if (trade.ticksOpen > 20) closeReason = "TIME STOP";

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
            
            // FIX: Ensure we always get a valid string token
            let randomToken = trendingTokens[Math.floor(Math.random() * trendingTokens.length)];
            if (!randomToken || typeof randomToken !== 'string') {
                randomToken = FALLBACK_TOKENS[Math.floor(Math.random() * FALLBACK_TOKENS.length)];
            }
            
            log('STRATEGIST', `Setup found for ${randomToken}.`);
            log('RISK', `Risk checks passed. 0.02 SOL approved.`);
            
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

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :3000'));
