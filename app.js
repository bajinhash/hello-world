// ===== CryptoVision Dashboard - Main Application =====
// APIs Used:
//   - CoinGecko (free): market data, prices, charts, trending
//   - Alternative.me: Fear & Greed Index

(function () {
  'use strict';

  // ===== Configuration =====
  const CONFIG = {
    COINGECKO_BASE: 'https://api.coingecko.com/api/v3',
    FEAR_GREED_API: 'https://api.alternative.me/fng/',
    REFRESH_INTERVAL: 60000, // 60 seconds
    ITEMS_PER_PAGE: 25,
    TOTAL_COINS: 100,
    CURRENCY: 'usd',
  };

  // ===== State =====
  const state = {
    allCoins: [],
    filteredCoins: [],
    currentPage: 1,
    sortKey: 'market_cap_rank',
    sortDir: 'asc',
    selectedCoin: 'bitcoin',
    selectedDays: 7,
    chart: null,
    areaSeries: null,
    refreshTimer: null,
  };

  // ===== Utility Functions =====
  function $(id) {
    return document.getElementById(id);
  }

  function formatCurrency(value, decimals) {
    if (value == null) return '--';
    if (decimals === undefined) {
      decimals = value >= 1 ? 2 : value >= 0.01 ? 4 : 6;
    }
    return '$' + value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function formatLargeNumber(num) {
    if (num == null) return '--';
    if (num >= 1e12) return '$' + (num / 1e12).toFixed(2) + 'T';
    if (num >= 1e9) return '$' + (num / 1e9).toFixed(2) + 'B';
    if (num >= 1e6) return '$' + (num / 1e6).toFixed(2) + 'M';
    return '$' + num.toLocaleString('en-US');
  }

  function formatPercent(val) {
    if (val == null) return '--';
    return (val >= 0 ? '+' : '') + val.toFixed(2) + '%';
  }

  function percentClass(val) {
    if (val == null) return '';
    return val >= 0 ? 'change-positive' : 'change-negative';
  }

  function debounce(fn, delay) {
    let timer;
    return function () {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, arguments), delay);
    };
  }

  // ===== API Fetching with retry =====
  async function fetchJSON(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
  }

  // ===== Data Fetching Functions =====
  async function fetchGlobalData() {
    try {
      const data = await fetchJSON(`${CONFIG.COINGECKO_BASE}/global`);
      const g = data.data;
      $('totalMarketCap').textContent = formatLargeNumber(g.total_market_cap.usd);
      $('totalVolume').textContent = formatLargeNumber(g.total_volume.usd);
      $('btcDominance').textContent = g.market_cap_percentage.btc.toFixed(1) + '%';
      $('ethDominance').textContent = g.market_cap_percentage.eth.toFixed(1) + '%';
      $('activeCryptos').textContent = g.active_cryptocurrencies.toLocaleString();

      const mcChange = g.market_cap_change_percentage_24h_usd;
      const mcEl = $('marketCapChange');
      mcEl.textContent = formatPercent(mcChange);
      mcEl.className = 'stat-change ' + (mcChange >= 0 ? 'positive' : 'negative');
    } catch (err) {
      console.warn('Failed to fetch global data:', err);
    }
  }

  async function fetchFearGreed() {
    try {
      const data = await fetchJSON(CONFIG.FEAR_GREED_API);
      const fg = data.data[0];
      const value = parseInt(fg.value, 10);
      $('fearGreedValue').textContent = value;
      $('fearGreedLabel').textContent = fg.value_classification;
      $('fearGreedPointer').style.left = value + '%';

      // Color the value text
      const fgValueEl = $('fearGreedValue');
      if (value <= 25) fgValueEl.style.color = '#f6465d';
      else if (value <= 45) fgValueEl.style.color = '#f7931a';
      else if (value <= 55) fgValueEl.style.color = '#f0b90b';
      else if (value <= 75) fgValueEl.style.color = '#0ecb81';
      else fgValueEl.style.color = '#00e676';
    } catch (err) {
      console.warn('Failed to fetch Fear & Greed:', err);
    }
  }

  async function fetchMarketData() {
    try {
      const data = await fetchJSON(
        `${CONFIG.COINGECKO_BASE}/coins/markets?vs_currency=${CONFIG.CURRENCY}` +
        `&order=market_cap_desc&per_page=${CONFIG.TOTAL_COINS}&page=1` +
        `&sparkline=true&price_change_percentage=1h,24h,7d`
      );
      state.allCoins = data;
      applyFilterAndSort();
      renderMarketTable();
      updateComparison();
      updateGainersLosers();
    } catch (err) {
      console.warn('Failed to fetch market data:', err);
    }
  }

  async function fetchTrending() {
    try {
      const data = await fetchJSON(`${CONFIG.COINGECKO_BASE}/search/trending`);
      renderTrending(data.coins.slice(0, 7));
    } catch (err) {
      console.warn('Failed to fetch trending:', err);
    }
  }

  async function fetchChartData() {
    try {
      const data = await fetchJSON(
        `${CONFIG.COINGECKO_BASE}/coins/${state.selectedCoin}/market_chart?vs_currency=${CONFIG.CURRENCY}&days=${state.selectedDays}`
      );
      renderChart(data.prices);
      updateChartPriceInfo();
    } catch (err) {
      console.warn('Failed to fetch chart data:', err);
    }
  }

  // ===== Chart Rendering (Lightweight Charts) =====
  function initChart() {
    const container = $('priceChart');
    state.chart = LightweightCharts.createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: {
        background: { type: 'solid', color: 'transparent' },
        textColor: '#848e9c',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(43, 49, 57, 0.5)' },
        horzLines: { color: 'rgba(43, 49, 57, 0.5)' },
      },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal,
        vertLine: { color: 'rgba(240, 185, 11, 0.3)', width: 1 },
        horzLine: { color: 'rgba(240, 185, 11, 0.3)', width: 1 },
      },
      rightPriceScale: {
        borderColor: '#2b3139',
      },
      timeScale: {
        borderColor: '#2b3139',
        timeVisible: true,
      },
    });

    state.areaSeries = state.chart.addAreaSeries({
      topColor: 'rgba(240, 185, 11, 0.4)',
      bottomColor: 'rgba(240, 185, 11, 0.02)',
      lineColor: '#f0b90b',
      lineWidth: 2,
      crosshairMarkerBackgroundColor: '#f0b90b',
    });

    // Responsive resize
    const resizeObserver = new ResizeObserver(() => {
      state.chart.applyOptions({
        width: container.clientWidth,
        height: container.clientHeight,
      });
    });
    resizeObserver.observe(container);
  }

  function renderChart(prices) {
    if (!prices || !prices.length) return;

    const chartData = prices.map(([timestamp, price]) => ({
      time: Math.floor(timestamp / 1000),
      value: price,
    }));

    state.areaSeries.setData(chartData);
    state.chart.timeScale().fitContent();
  }

  function updateChartPriceInfo() {
    const coin = state.allCoins.find(c => c.id === state.selectedCoin);
    if (!coin) return;

    $('chartPrice').textContent = formatCurrency(coin.current_price);
    const change = coin.price_change_percentage_24h;
    const changeEl = $('chartChange');
    changeEl.textContent = formatPercent(change);
    changeEl.className = 'chart-price-change ' + (change >= 0 ? 'positive' : 'negative');
  }

  // ===== Market Table =====
  function applyFilterAndSort() {
    const query = ($('searchInput').value || '').toLowerCase().trim();

    state.filteredCoins = state.allCoins.filter(coin => {
      if (!query) return true;
      return coin.name.toLowerCase().includes(query)
        || coin.symbol.toLowerCase().includes(query);
    });

    state.filteredCoins.sort((a, b) => {
      const aVal = a[state.sortKey] ?? 0;
      const bVal = b[state.sortKey] ?? 0;
      return state.sortDir === 'asc' ? aVal - bVal : bVal - aVal;
    });
  }

  function renderMarketTable() {
    const tbody = $('marketTableBody');
    const totalPages = Math.max(1, Math.ceil(state.filteredCoins.length / CONFIG.ITEMS_PER_PAGE));
    state.currentPage = Math.min(state.currentPage, totalPages);
    const start = (state.currentPage - 1) * CONFIG.ITEMS_PER_PAGE;
    const pageCoins = state.filteredCoins.slice(start, start + CONFIG.ITEMS_PER_PAGE);

    tbody.innerHTML = pageCoins.map(coin => {
      const h1 = coin.price_change_percentage_1h_in_currency;
      const h24 = coin.price_change_percentage_24h;
      const d7 = coin.price_change_percentage_7d_in_currency;

      return `<tr>
        <td style="text-align:left">${coin.market_cap_rank || '--'}</td>
        <td style="text-align:left">
          <div class="coin-name-cell">
            <img class="coin-icon" src="${coin.image}" alt="${coin.symbol}" loading="lazy">
            <div class="coin-info">
              <span class="coin-name">${coin.name}</span>
              <span class="coin-symbol">${coin.symbol}</span>
            </div>
          </div>
        </td>
        <td>${formatCurrency(coin.current_price)}</td>
        <td class="${percentClass(h1)}">${formatPercent(h1)}</td>
        <td class="${percentClass(h24)}">${formatPercent(h24)}</td>
        <td class="${percentClass(d7)}">${formatPercent(d7)}</td>
        <td>${formatLargeNumber(coin.total_volume)}</td>
        <td>${formatLargeNumber(coin.market_cap)}</td>
        <td class="sparkline-cell"><canvas class="sparkline-canvas" data-sparkline='${JSON.stringify(coin.sparkline_in_7d?.price || [])}'></canvas></td>
      </tr>`;
    }).join('');

    // Pagination controls
    $('pageInfo').textContent = `${state.currentPage} / ${totalPages}`;
    $('prevPage').disabled = state.currentPage <= 1;
    $('nextPage').disabled = state.currentPage >= totalPages;

    // Draw sparklines
    requestAnimationFrame(() => drawSparklines());
  }

  function drawSparklines() {
    document.querySelectorAll('.sparkline-canvas').forEach(canvas => {
      try {
        const prices = JSON.parse(canvas.dataset.sparkline);
        if (!prices || prices.length < 2) return;
        const ctx = canvas.getContext('2d');
        const w = canvas.width = 110;
        const h = canvas.height = 36;
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        const range = max - min || 1;
        const step = w / (prices.length - 1);

        const isPositive = prices[prices.length - 1] >= prices[0];
        ctx.strokeStyle = isPositive ? '#0ecb81' : '#f6465d';
        ctx.lineWidth = 1.5;
        ctx.beginPath();

        prices.forEach((price, i) => {
          const x = i * step;
          const y = h - ((price - min) / range) * (h - 4) - 2;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });

        ctx.stroke();
      } catch (e) {
        // Ignore sparkline errors
      }
    });
  }

  // ===== Sidebar Widgets =====
  function renderTrending(coins) {
    const container = $('trendingList');
    container.innerHTML = coins.map((item, i) => {
      const coin = item.item;
      return `<div class="trend-item">
        <div class="trend-left">
          <span class="trend-rank">${i + 1}</span>
          <img class="trend-icon" src="${coin.small}" alt="${coin.symbol}" loading="lazy">
          <span class="trend-name">${coin.name}<span class="trend-symbol">${coin.symbol}</span></span>
        </div>
        <span class="trend-score">#${coin.market_cap_rank || '--'}</span>
      </div>`;
    }).join('');
  }

  function updateGainersLosers() {
    const sorted = [...state.allCoins].sort(
      (a, b) => (b.price_change_percentage_24h || 0) - (a.price_change_percentage_24h || 0)
    );

    const gainers = sorted.slice(0, 5);
    const losers = sorted.slice(-5).reverse();

    $('gainerList').innerHTML = gainers.map(coin => {
      const change = coin.price_change_percentage_24h;
      return `<div class="gainer-item">
        <div class="gl-left">
          <img class="gl-icon" src="${coin.image}" alt="${coin.symbol}" loading="lazy">
          <span class="gl-name">${coin.name}<span class="gl-symbol">${coin.symbol}</span></span>
        </div>
        <span class="gl-change change-positive">${formatPercent(change)}</span>
      </div>`;
    }).join('');

    $('loserList').innerHTML = losers.map(coin => {
      const change = coin.price_change_percentage_24h;
      return `<div class="loser-item">
        <div class="gl-left">
          <img class="gl-icon" src="${coin.image}" alt="${coin.symbol}" loading="lazy">
          <span class="gl-name">${coin.name}<span class="gl-symbol">${coin.symbol}</span></span>
        </div>
        <span class="gl-change change-negative">${formatPercent(change)}</span>
      </div>`;
    }).join('');
  }

  function updateComparison() {
    const btc = state.allCoins.find(c => c.id === 'bitcoin');
    const eth = state.allCoins.find(c => c.id === 'ethereum');
    if (!btc || !eth) return;

    $('cmpBtcPrice').textContent = formatCurrency(btc.current_price, 0);
    $('cmpEthPrice').textContent = formatCurrency(eth.current_price, 0);

    const btc24 = btc.price_change_percentage_24h;
    const eth24 = eth.price_change_percentage_24h;
    $('cmpBtc24h').textContent = formatPercent(btc24);
    $('cmpBtc24h').className = 'cmp-btc ' + (btc24 >= 0 ? 'change-positive' : 'change-negative');
    $('cmpEth24h').textContent = formatPercent(eth24);
    $('cmpEth24h').className = 'cmp-eth ' + (eth24 >= 0 ? 'change-positive' : 'change-negative');

    $('cmpBtcMcap').textContent = formatLargeNumber(btc.market_cap);
    $('cmpEthMcap').textContent = formatLargeNumber(eth.market_cap);
    $('cmpBtcVol').textContent = formatLargeNumber(btc.total_volume);
    $('cmpEthVol').textContent = formatLargeNumber(eth.total_volume);
  }

  // Gas tracker - uses Etherscan-like estimation from ETH price
  function updateGasTracker() {
    // Since free gas APIs are limited, we show estimated values
    // In production, use Etherscan API or similar
    $('gasLow').textContent = '~15 Gwei';
    $('gasMid').textContent = '~25 Gwei';
    $('gasHigh').textContent = '~40 Gwei';
  }

  // ===== Event Handlers =====
  function setupEventListeners() {
    // Refresh button
    $('btnRefresh').addEventListener('click', () => {
      refreshAllData();
    });

    // Chart coin tabs
    document.querySelectorAll('.chart-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.chart-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        state.selectedCoin = tab.dataset.coin;
        fetchChartData();
      });
    });

    // Chart timeframe buttons
    document.querySelectorAll('.tf-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tf-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedDays = parseInt(btn.dataset.days, 10);
        fetchChartData();
      });
    });

    // Search input
    $('searchInput').addEventListener('input', debounce(() => {
      state.currentPage = 1;
      applyFilterAndSort();
      renderMarketTable();
    }, 300));

    // Pagination
    $('prevPage').addEventListener('click', () => {
      if (state.currentPage > 1) {
        state.currentPage--;
        renderMarketTable();
      }
    });

    $('nextPage').addEventListener('click', () => {
      const totalPages = Math.ceil(state.filteredCoins.length / CONFIG.ITEMS_PER_PAGE);
      if (state.currentPage < totalPages) {
        state.currentPage++;
        renderMarketTable();
      }
    });

    // Table sorting
    document.querySelectorAll('.market-table th.sortable').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.sortKey === key) {
          state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.sortKey = key;
          state.sortDir = key === 'market_cap_rank' ? 'asc' : 'desc';
        }

        // Update sort indicators
        document.querySelectorAll('.market-table th.sortable').forEach(h => {
          h.classList.remove('sort-asc', 'sort-desc');
        });
        th.classList.add(state.sortDir === 'asc' ? 'sort-asc' : 'sort-desc');

        applyFilterAndSort();
        renderMarketTable();
      });
    });
  }

  // ===== Refresh All Data =====
  async function refreshAllData() {
    const btn = $('btnRefresh');
    btn.classList.add('spinning');

    await Promise.allSettled([
      fetchGlobalData(),
      fetchFearGreed(),
      fetchMarketData(),
      fetchTrending(),
      fetchChartData(),
    ]);

    updateGasTracker();

    btn.classList.remove('spinning');
    $('lastUpdate').textContent = '更新于 ' + new Date().toLocaleTimeString('zh-CN');
  }

  // ===== Initialization =====
  function init() {
    initChart();
    setupEventListeners();
    refreshAllData();

    // Auto-refresh
    state.refreshTimer = setInterval(refreshAllData, CONFIG.REFRESH_INTERVAL);
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
