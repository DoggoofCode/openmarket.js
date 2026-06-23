export interface NewsItem {
  id: string;
  title: string;
  publisher: string;
  publishedAt: number; // unix ms
  link: string;
}

const h = (n: number) => Date.now() - n * 60 * 60 * 1000;
const d = (n: number) => Date.now() - n * 24 * 60 * 60 * 1000;

export const MOCK_NEWS: Record<string, NewsItem[]> = {
  AAPL: [
    { id: 'a1', title: 'Apple Intelligence gains traction in enterprise as IT departments begin large-scale rollouts', publisher: 'Bloomberg', publishedAt: h(1), link: '#' },
    { id: 'a2', title: 'iPhone 17 Pro supply chain checks point to record pre-orders ahead of September launch window', publisher: 'The Information', publishedAt: h(3), link: '#' },
    { id: 'a3', title: 'Apple quietly expands Vision Pro availability to six new markets, cuts entry price by $200', publisher: 'Reuters', publishedAt: h(7), link: '#' },
    { id: 'a4', title: 'Tim Cook eyes India manufacturing expansion as tariff pressure on China factories intensifies', publisher: 'Financial Times', publishedAt: d(1), link: '#' },
    { id: 'a5', title: 'Apple Services revenue hits all-time high, now accounts for 27% of total company gross profit', publisher: 'CNBC', publishedAt: d(2), link: '#' },
    { id: 'a6', title: 'Goldman Sachs raises AAPL price target to $240 citing underappreciated AI monetisation runway', publisher: 'Goldman Sachs Research', publishedAt: d(3), link: '#' },
  ],
  TSLA: [
    { id: 't1', title: 'Tesla Robotaxi launch in Austin draws hundreds of riders on opening day despite limited fleet size', publisher: 'Reuters', publishedAt: h(2), link: '#' },
    { id: 't2', title: 'Tesla Q2 deliveries beat estimates at 443k units; Model Y refresh cited as key demand driver', publisher: 'Bloomberg', publishedAt: h(5), link: '#' },
    { id: 't3', title: 'Elon Musk signals Full Self-Driving subscription price increase following next software update', publisher: 'Electrek', publishedAt: h(9), link: '#' },
    { id: 't4', title: 'Tesla energy storage deployments reach 9.4 GWh in Q2, up 132% year-on-year', publisher: 'CNBC', publishedAt: d(1), link: '#' },
    { id: 't5', title: 'Analysts split on Tesla valuation as traditional auto multiples clash with AI/robotics narrative', publisher: 'Financial Times', publishedAt: d(2), link: '#' },
    { id: 't6', title: 'Optimus robot trial on Tesla factory floor expanded to three additional production lines', publisher: 'The Verge', publishedAt: d(4), link: '#' },
  ],
  NVDA: [
    { id: 'n1', title: 'NVIDIA Blackwell Ultra demand outstrips supply through end of 2025, CEO Jensen Huang says', publisher: 'Bloomberg', publishedAt: h(1), link: '#' },
    { id: 'n2', title: 'Microsoft, Google commit to combined $60bn in NVIDIA GPU orders for next fiscal year', publisher: 'The Information', publishedAt: h(4), link: '#' },
    { id: 'n3', title: 'NVIDIA opens new AI research campus in Taipei to deepen ties with TSMC engineering teams', publisher: 'Reuters', publishedAt: h(8), link: '#' },
    { id: 'n4', title: 'US government lifts H100 export restrictions to additional allied nations after diplomatic push', publisher: 'Wall Street Journal', publishedAt: d(1), link: '#' },
    { id: 'n5', title: 'CUDA ecosystem moat widens as AMD ROCm adoption remains below 4% of AI workloads globally', publisher: 'SemiAnalysis', publishedAt: d(2), link: '#' },
    { id: 'n6', title: 'NVIDIA announces Project Digits desktop AI supercomputer shipping date and final pricing', publisher: 'CNBC', publishedAt: d(3), link: '#' },
  ],
  VOO: [
    { id: 'v1', title: 'S&P 500 closes at fresh all-time high as Fed minutes signal two rate cuts before year-end', publisher: 'Reuters', publishedAt: h(2), link: '#' },
    { id: 'v2', title: 'VOO sees $4.2bn in net inflows this week, outpacing SPY for fifth consecutive month', publisher: 'Bloomberg', publishedAt: h(6), link: '#' },
    { id: 'v3', title: 'S&P 500 earnings season off to strong start; 78% of reporters beat consensus EPS estimates', publisher: 'FactSet', publishedAt: d(1), link: '#' },
    { id: 'v4', title: 'Vanguard lowers VOO expense ratio to 0.02%, cementing position as cheapest broad-market ETF', publisher: 'Morningstar', publishedAt: d(2), link: '#' },
    { id: 'v5', title: 'Passive investing now accounts for 54% of all US equity fund assets, ICI data shows', publisher: 'Financial Times', publishedAt: d(3), link: '#' },
  ],
  URTH: [
    { id: 'u1', title: 'Global equities rally as ECB and Fed policy paths converge for first time since 2021', publisher: 'Bloomberg', publishedAt: h(3), link: '#' },
    { id: 'u2', title: 'MSCI World index extends gains on strong European PMI data and softer US dollar', publisher: 'Reuters', publishedAt: h(7), link: '#' },
    { id: 'u3', title: 'iShares URTH attracts $800m in new assets as investors rotate from single-country EM funds', publisher: 'Morningstar', publishedAt: d(1), link: '#' },
    { id: 'u4', title: 'Japan and Germany weighting in MSCI World rises to 12-year high after benchmark rebalance', publisher: 'Financial Times', publishedAt: d(2), link: '#' },
    { id: 'u5', title: 'Global dividend payouts hit record $1.66 trillion in H1 2025, URTH constituents drive 40%', publisher: 'Janus Henderson', publishedAt: d(4), link: '#' },
  ],
  UST425: [
    { id: 'us1', title: 'Treasury yields slip as softer CPI print reduces bets on Fed rate hold through Q3', publisher: 'Bloomberg', publishedAt: h(2), link: '#' },
    { id: 'us2', title: '10-year Treasury auction draws strongest bid-to-cover ratio since 2019 amid safe-haven demand', publisher: 'Reuters', publishedAt: h(5), link: '#' },
    { id: 'us3', title: 'Fed officials signal patience on cuts despite progress toward 2% inflation target', publisher: 'Wall Street Journal', publishedAt: d(1), link: '#' },
    { id: 'us4', title: 'US debt ceiling deal removes near-term Treasury supply overhang, analysts say', publisher: 'Financial Times', publishedAt: d(3), link: '#' },
  ],
  DEB25: [
    { id: 'd1', title: 'German Bund yields fall to two-month low as eurozone manufacturing contracts for 28th month', publisher: 'Reuters', publishedAt: h(3), link: '#' },
    { id: 'd2', title: 'ECB cuts deposit rate by 25bp, signals further easing if inflation remains below target', publisher: 'Bloomberg', publishedAt: h(6), link: '#' },
    { id: 'd3', title: 'German government trims 2025 growth forecast to 0.3% amid weak export demand from China', publisher: 'Financial Times', publishedAt: d(1), link: '#' },
    { id: 'd4', title: 'Bund-BTP spread narrows to post-2021 low as Italian fiscal consolidation earns ECB praise', publisher: 'Reuters', publishedAt: d(2), link: '#' },
  ],
};
