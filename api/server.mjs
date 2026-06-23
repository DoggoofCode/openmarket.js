import express from 'express';
import cors from 'cors';
import YahooFinance from 'yahoo-finance2';

const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
const app = express();
app.use(cors());

app.get('/api/history/:symbol', async (req, res) => {
  const { symbol } = req.params;
  const { period1 } = req.query;
  try {
    const result = await yf.chart(symbol, {
      period1: period1 || '2020-01-01',
      period2: new Date().toISOString().slice(0, 10),
      interval: '1d',
    });
    const quotes = (result.quotes ?? []).map((q) => ({
      date: q.date instanceof Date ? q.date.toISOString().slice(0, 10) : String(q.date).slice(0, 10),
      close: q.close ?? null,
    })).filter((q) => q.close !== null);
    res.json({ symbol, quotes });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/quote/:symbol', async (req, res) => {
  const { symbol } = req.params;
  try {
    const result = await yf.quote(symbol);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = 3001;
app.listen(PORT, () => console.log(`API server → http://localhost:${PORT}`));
