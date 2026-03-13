// Binance Data Dashboard

const BINANCE_API = 'https://api.binance.com';
const BINANCE_FAPI = 'https://fapi.binance.com';
const REFRESH_INTERVAL = 30000;

// State
let spotData = [];
let futuresData = [];
let currentTab = 'spot';
let searchTerm = '';

// --- Utility Functions ---

function formatNumber(num, decimals = 2) {
  if (num === null || num === undefined || isNaN(num)) return '-';
  const n = parseFloat(num);
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(2) + 'K';
  return n.toFixed(decimals);
}

function formatPrice(price) {
  const p = parseFloat(price);
  if (isNaN(p)) return '-';
  if (p >= 1000) return p.toFixed(2);
  if (p >= 1) return p.toFixed(4);
  if (p >= 0.001) return p.toFixed(6);
  return p.toFixed(8);
}

function formatPercent(val) {
  const v = parseFloat(val);
  if (isNaN(v)) return '-';
  const sign = v >= 0 ? '+' : '';
  return sign + v.toFixed(2) + '%';
}

function changeClass(val) {
  const v = parseFloat(val);
  if (isNaN(v)) return '';
  return v >= 0 ? 'price-up' : 'price-down';
}

function updateTime() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('zh-CN', { hour12: false });
  document.getElementById('last-update').textContent = '更新: ' + timeStr;
}

// --- API Calls ---

async function fetchSpotTickers() {
  try {
    const res = await fetch(BINANCE_API + '/api/v3/ticker/24hr');
    if (!res.ok) throw new Error('Spot API error');
    const data = await res.json();
    // Filter USDT pairs only
    spotData = data
      .filter(t => t.symbol.endsWith('USDT') && !t.symbol.includes('UPUSDT') && !t.symbol.includes('DOWNUSDT'))
      .map(t => ({
        symbol: t.symbol.replace('USDT', ''),
        pair: t.symbol,
        price: parseFloat(t.lastPrice),
        change: parseFloat(t.priceChangePercent),
        high: parseFloat(t.highPrice),
        low: parseFloat(t.lowPrice),
        volume: parseFloat(t.volume),
        quoteVolume: parseFloat(t.quoteVolume),
      }));
    renderSpot();
  } catch (e) {
    console.error('Failed to fetch spot data:', e);
    showError('spot-table');
  }
}

async function fetchFuturesTickers() {
  try {
    const [tickerRes, fundingRes] = await Promise.all([
      fetch(BINANCE_FAPI + '/fapi/v1/ticker/24hr'),
      fetch(BINANCE_FAPI + '/fapi/v1/premiumIndex'),
    ]);
    if (!tickerRes.ok || !fundingRes.ok) throw new Error('Futures API error');

    const tickers = await tickerRes.json();
    const funding = await fundingRes.json();

    const fundingMap = {};
    funding.forEach(f => {
      fundingMap[f.symbol] = parseFloat(f.lastFundingRate);
    });

    futuresData = tickers
      .filter(t => t.symbol.endsWith('USDT'))
      .map(t => ({
        symbol: t.symbol.replace('USDT', ''),
        pair: t.symbol,
        price: parseFloat(t.lastPrice),
        change: parseFloat(t.priceChangePercent),
        high: parseFloat(t.highPrice),
        low: parseFloat(t.lowPrice),
        volume: parseFloat(t.volume),
        quoteVolume: parseFloat(t.quoteVolume),
        fundingRate: fundingMap[t.symbol] || 0,
      }));
    renderFutures();
  } catch (e) {
    console.error('Failed to fetch futures data:', e);
    showError('futures-table');
  }
}

// --- Sorting ---

function sortData(data, sortKey) {
  const sorted = [...data];
  switch (sortKey) {
    case 'volume':
      sorted.sort((a, b) => b.quoteVolume - a.quoteVolume);
      break;
    case 'change':
      sorted.sort((a, b) => b.change - a.change);
      break;
    case 'price':
      sorted.sort((a, b) => b.price - a.price);
      break;
    case 'funding':
      sorted.sort((a, b) => Math.abs(b.fundingRate) - Math.abs(a.fundingRate));
      break;
    default:
      sorted.sort((a, b) => b.quoteVolume - a.quoteVolume);
  }
  return sorted;
}

function filterData(data) {
  if (!searchTerm) return data;
  const term = searchTerm.toUpperCase();
  return data.filter(d => d.symbol.includes(term) || d.pair.includes(term));
}

// --- Render Functions ---

function showError(tableId) {
  const tbody = document.querySelector('#' + tableId + ' tbody');
  tbody.innerHTML = '<tr class="loading-row"><td colspan="9">数据加载失败，请稍后重试</td></tr>';
}

function showLoading(tableId, cols) {
  const tbody = document.querySelector('#' + tableId + ' tbody');
  tbody.innerHTML = '<tr class="loading-row"><td colspan="' + cols + '">加载中...</td></tr>';
}

function renderSpot() {
  const sortKey = document.getElementById('spot-sort').value;
  const filtered = filterData(sortData(spotData, sortKey));
  const tbody = document.querySelector('#spot-table tbody');

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr class="loading-row"><td colspan="8">暂无数据</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.slice(0, 200).map((t, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><span class="symbol-name">${t.symbol}</span><span class="symbol-pair">/USDT</span></td>
      <td>${formatPrice(t.price)}</td>
      <td class="${changeClass(t.change)}">${formatPercent(t.change)}</td>
      <td>${formatPrice(t.high)}</td>
      <td>${formatPrice(t.low)}</td>
      <td>${formatNumber(t.volume, 0)}</td>
      <td>${formatNumber(t.quoteVolume, 0)}</td>
    </tr>
  `).join('');
}

function renderFutures() {
  const sortKey = document.getElementById('futures-sort').value;
  const filtered = filterData(sortData(futuresData, sortKey));
  const tbody = document.querySelector('#futures-table tbody');

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr class="loading-row"><td colspan="9">暂无数据</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.slice(0, 200).map((t, i) => {
    const fundingPercent = (t.fundingRate * 100).toFixed(4) + '%';
    const fundingClass = t.fundingRate >= 0 ? 'price-up' : 'price-down';
    return `
      <tr>
        <td>${i + 1}</td>
        <td><span class="symbol-name">${t.symbol}</span><span class="symbol-pair">/USDT</span></td>
        <td>${formatPrice(t.price)}</td>
        <td class="${changeClass(t.change)}">${formatPercent(t.change)}</td>
        <td>${formatPrice(t.high)}</td>
        <td>${formatPrice(t.low)}</td>
        <td>${formatNumber(t.volume, 0)}</td>
        <td>${formatNumber(t.quoteVolume, 0)}</td>
        <td class="${fundingClass}">${fundingPercent}</td>
      </tr>
    `;
  }).join('');
}

function renderAlpha() {
  // Binance Alpha tokens - known projects list
  // Alpha API is not publicly available, so we show a curated list
  const alphaTokens = [
    { name: 'PROMPT', token: 'PROMPT', chain: 'BNB Chain', status: 'Active', desc: 'Wayfinder - AI Agent 导航协议' },
    { name: 'BANK', token: 'BANK', chain: 'Ethereum', status: 'Active', desc: 'Lorenzo Protocol - BTC 流动性金融层' },
    { name: 'ZUIT', token: 'ZUIT', chain: 'BNB Chain', status: 'Active', desc: 'ZuitSwap - BNB Chain DEX' },
    { name: 'AMP', token: 'AMP', chain: 'Ethereum', status: 'Active', desc: 'Amp - 去中心化抵押协议' },
    { name: 'DEEP', token: 'DEEP', chain: 'Sui', status: 'Active', desc: 'DeepBook - Sui 原生流动性层' },
    { name: 'SKY', token: 'SKY', chain: 'Ethereum', status: 'Active', desc: 'Sky (原 MakerDAO) - 去中心化稳定币协议' },
    { name: 'MUBARAK', token: 'MUBARAK', chain: 'BNB Chain', status: 'Active', desc: 'Mubarak - BNB Chain Meme 币' },
    { name: 'BROCCOLI', token: 'BROCCOLI', chain: 'BNB Chain', status: 'Active', desc: 'Broccoli - CZ 相关 Meme 币' },
    { name: 'TUT', token: 'TUT', chain: 'BNB Chain', status: 'Active', desc: 'Tutorial - BNB Chain Meme 币' },
    { name: 'PARTI', token: 'PARTI', chain: 'BNB Chain', status: 'Active', desc: 'Particle Network - 链抽象协议' },
    { name: 'BMT', token: 'BMT', chain: 'BNB Chain', status: 'Active', desc: 'Bubblemaps - 链上数据可视化' },
    { name: 'RDAC', token: 'RDAC', chain: 'Solana', status: 'Active', desc: 'Redacted - AI Agent 平台' },
    { name: 'DOOD', token: 'DOOD', chain: 'Solana', status: 'Active', desc: 'Doodles - NFT 品牌文化项目' },
    { name: 'SIGN', token: 'SIGN', chain: 'Ethereum', status: 'Active', desc: 'Sign Protocol - 全链证明协议' },
    { name: 'HAEDAL', token: 'HAEDAL', chain: 'Sui', status: 'Active', desc: 'Haedal - Sui 流动性质押协议' },
    { name: 'B2', token: 'B2', chain: 'Ethereum', status: 'Active', desc: 'B² Network - BTC L2 网络' },
    { name: 'VINE', token: 'VINE', chain: 'Solana', status: 'Active', desc: 'Vine - 社交短视频协议' },
    { name: 'JELLYJELLY', token: 'JELLYJELLY', chain: 'Solana', status: 'Active', desc: 'Jelly Jelly - 社交预测市场' },
    { name: 'NIL', token: 'NIL', chain: 'Ethereum', status: 'Active', desc: 'Nillion - 去中心化隐私计算网络' },
    { name: 'OBOL', token: 'OBOL', chain: 'Ethereum', status: 'Active', desc: 'Obol - 分布式验证技术 (DVT)' },
  ];

  const tbody = document.querySelector('#alpha-table tbody');
  const term = searchTerm.toUpperCase();
  const filtered = term
    ? alphaTokens.filter(t => t.name.includes(term) || t.token.includes(term) || t.desc.toUpperCase().includes(term))
    : alphaTokens;

  tbody.innerHTML = filtered.map((t, i) => `
    <tr>
      <td>${i + 1}</td>
      <td class="symbol-name">${t.name}</td>
      <td>${t.token}</td>
      <td><span class="tag tag-chain">${t.chain}</span></td>
      <td><span class="tag tag-active">${t.status}</span></td>
      <td>${t.desc}</td>
    </tr>
  `).join('');
}

// --- Event Handlers ---

function initTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      document.getElementById(currentTab).classList.add('active');
    });
  });
}

function initSearch() {
  const input = document.getElementById('search-input');
  let debounce;
  input.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      searchTerm = input.value.trim();
      renderSpot();
      renderFutures();
      renderAlpha();
    }, 300);
  });
}

function initSortControls() {
  document.getElementById('spot-sort').addEventListener('change', renderSpot);
  document.getElementById('futures-sort').addEventListener('change', renderFutures);
}

// --- Init ---

async function init() {
  initTabs();
  initSearch();
  initSortControls();

  // Show loading states
  showLoading('spot-table', 8);
  showLoading('futures-table', 9);

  // Fetch all data in parallel
  await Promise.all([
    fetchSpotTickers(),
    fetchFuturesTickers(),
  ]);

  renderAlpha();
  updateTime();

  // Auto refresh
  setInterval(async () => {
    await Promise.all([
      fetchSpotTickers(),
      fetchFuturesTickers(),
    ]);
    updateTime();
  }, REFRESH_INTERVAL);
}

document.addEventListener('DOMContentLoaded', init);
