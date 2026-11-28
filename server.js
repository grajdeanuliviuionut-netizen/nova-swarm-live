const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const SOL_MINT = 'So11111111111111111111111111111111111111112';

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
        const res = await axios.get('https://api.dexscreener.com/latest/dex/search?q=SOL');
        const pools = res.data.pairs.filter(p => p.chainId === 'solana');
        
        const validPools = pools.filter(p => !['SOL', 'WSOL', 'USDC', 'USDT'].includes(p.baseToken.symbol.toUpperCase()));

        if (validPools.length === 0) {
            log('SCOUT', 'DexScreener returned 0 valid memecoins.');
            return [];
        }

        const tokens = validPools.slice(0, 5).map(p => ({
            symbol: p.baseToken.symbol,
            mint: p.baseToken.address,
            edge: (parseFloat(p.priceChange?.h1 || 0)).toFixed(1) + '%'
        }));

        state.edgeRanker = tokens.slice(0, 3).map(t => ({
            token: t.symbol, dir: 'LONG', edge: t.edge
        }));

        return tokens;
    } catch (error) {
        log('SCOUT', `DexScreener Error: ${error.message}`);
        return [];
    }
}

async function getJupQuote(inputMint, outputMint, amount) {
    try {
        const url = `https://api.jup.ag/swap/v2/order?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}`;
        const res = await axios.get(url, { timeout: 8000 });
        return res.data;
    } catch (error) {
        log('RISK', `Jupiter Error: ${error.message}`);
        return null;
    }
}

async function botLoop() {
    if (state.openTrade) {
        const trade = state.openTrade;
        
        const quote = await getJupQuote(trade.mint, SOL_MINT, trade.tokenAmount);
        
        if (quote && quote.outAmount) {
            const currentSolValue = parseInt(quote.outAmount) / 1000000000;
            const pnlPct = ((currentSolValue - trade.size) / trade.size) * 100;
            
            trade.currentPnl = pnlPct;
            if (pnlPct > trade.peakPnl) trade.peakPnl = pnlPct;

            state.tradePriceHistory.push(pnlPct);
            if (state.tradePriceHistory.length > 40) state.tradePriceHistory.shift();

            log('RISK', `Monitoring ${trade.token} @ ${pnlPct.toFixed(2)}% (Value: ${currentSolValue.toFixed(5)} SOL)`);

            let closeReason = null;
            if (trade.peakPnl > 15 && pnlPct <= (trade.peakPnl - 10)) closeReason = "TRAILING STOP";
            else if (pnlPct <= -10) closeReason = "STOP LOSS";
            else if (trade.ticksOpen > 20) closeReason = "TIME STOP";

            trade.ticksOpen++;

            if (closeReason) {
                log('TRADER', `CLOSED ${trade.token} @ ${pnlPct.toFixed(2)}% [${closeReason}]`);
                const solChange = currentSolValue - trade.size;
                state.dailyPnl += solChange;
                if (solChange > 0) state.wins++; else state.losses++;
                
                state.recentTrades.unshift({ token: trade.token, pnlPct: pnlPct, sol: solChange, reason: closeReason });
                if (state.recentTrades.length > 10) state.recentTrades.pop();
                
                state.openTrade = null;
                state.equity = 2.0 + state.dailyPnl;
            }
        }
    } else {
        log('SCOUT', 'Scanning DexScreener...');
        const tokens = await getTrendingTokens();
        
        if (tokens.length > 0) {
            const randomToken = tokens[Math.floor(Math.random() * tokens.length)];
            log('STRATEGIST', `Setup found for ${randomToken.symbol} (${randomToken.mint.slice(0,6)}...)`);
            
            const amountLamports = 0.02 * 1000000000;
            const quote = await getJupQuote(SOL_MINT, randomToken.mint, amountLamports);
            
            if (quote && quote.outAmount) {
                log('RISK', `Quote received. Approved 0.02 SOL.`);
                state.openTrade = {
                    token: randomToken.symbol,
                    mint: randomToken.mint,
                    entry: 1.00,
                    size: 0.02,
                    tokenAmount: quote.outAmount,
                    currentPnl: 0,
                    peakPnl: 0,
                    ticksOpen: 0
                };
                state.tradePriceHistory = [0];
                log('TRADER', `PAPER BUY ${randomToken.symbol}`);
            } else {
                log('RISK', `Jupiter failed to quote ${randomToken.symbol}. Aborting.`);
            }
        } else {
            log('SCOUT', 'No setups found. Waiting...');
        }
    }
}

setInterval(botLoop, 5000); 
botLoop(); 

app.get('/api/status', (req, res) => {
    res.json(state);
});

app.listen(process.env.PORT || 3000, () => console.log('Live desk on :3000'));
