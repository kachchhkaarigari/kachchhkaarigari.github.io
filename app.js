(function () {
  const CFG = window.KK_CONFIG || {};
  const CACHE_KEY = 'kk_catalog_cache_v1';
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

  let ALL_DESIGNS = [];
  let FILTERED_DESIGNS = [];
  let HAS_STOCK_DATA = false;
  let ACTIVE_CATEGORY = 'ALL';
  let SEARCH_QUERY = '';
  let HIDE_SOLD_OUT = false;
  let CURRENT_INDEX = -1;

  // DOM refs
  const splash = document.getElementById('splash');
  const splashStatus = document.getElementById('splashStatus');
  const statusBanner = document.getElementById('statusBanner');
  const categoryChips = document.getElementById('categoryChips');
  const catalogGrid = document.getElementById('catalogGrid');
  const emptyState = document.getElementById('emptyState');
  const searchInput = document.getElementById('searchInput');
  const hideSoldOutEl = document.getElementById('hideSoldOut');

  const detailModal = document.getElementById('detailModal');
  const detailCounter = document.getElementById('detailCounter');
  const detailImg = document.getElementById('detailImg');
  const detailDesignId = document.getElementById('detailDesignId');
  const detailFamilyName = document.getElementById('detailFamilyName');
  const detailSoldOutBadge = document.getElementById('detailSoldOutBadge');
  const detailSizesWrap = document.getElementById('detailSizesWrap');
  const detailSizes = document.getElementById('detailSizes');
  const whatsappBtn = document.getElementById('whatsappBtn');

  function init() {
    if (CFG.businessName) {
      document.getElementById('businessName').textContent = CFG.businessName;
      document.title = CFG.businessName + ' — Catalog';
    }
    if (CFG.tagline) {
      document.getElementById('taglineText').textContent = CFG.tagline;
    }

    registerServiceWorker();
    bindEvents();
    loadCatalog();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function bindEvents() {
    searchInput.addEventListener('input', function (e) {
      SEARCH_QUERY = e.target.value.trim().toUpperCase();
      renderGrid();
    });

    hideSoldOutEl.addEventListener('change', function (e) {
      HIDE_SOLD_OUT = e.target.checked;
      renderGrid();
    });

    document.getElementById('closeDetailBtn').addEventListener('click', closeDetail);
    document.getElementById('prevDesignBtn').addEventListener('click', function () {
      navigateDetail(-1);
    });
    document.getElementById('nextDesignBtn').addEventListener('click', function () {
      navigateDetail(1);
    });

    document.addEventListener('keydown', function (e) {
      if (detailModal.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeDetail();
      if (e.key === 'ArrowLeft') navigateDetail(-1);
      if (e.key === 'ArrowRight') navigateDetail(1);
    });

    // Touch swipe in detail view
    let touchStartX = 0;
    const stage = document.getElementById('detailStage');
    stage.addEventListener('touchstart', function (e) {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      const dx = e.changedTouches[0].screenX - touchStartX;
      if (Math.abs(dx) > 45) {
        navigateDetail(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  function loadCatalog() {
    let hasCache = false;
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.designs)) {
          applyCatalogData(parsed.designs);
          hasCache = true;
          hideSplash();
        }
      }
    } catch (e) {}

    if (!CFG.appsScriptUrl || CFG.appsScriptUrl.includes('YOUR_DEPLOYMENT_ID')) {
      showBanner('Set your Apps Script Web App URL in config.js to load live designs.');
      hideSplash();
      return;
    }

    const sep = CFG.appsScriptUrl.includes('?') ? '&' : '?';
    const url = CFG.appsScriptUrl + sep + 'action=catalog';

    const slowTimer = setTimeout(function () {
      if (!hasCache) {
        splashStatus.textContent = 'Still loading collection…';
      }
    }, 3500);

    fetch(url)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        clearTimeout(slowTimer);
        if (!data || !Array.isArray(data.designs)) {
          throw new Error('Invalid catalog format');
        }
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            savedAt: Date.now(),
            designs: data.designs
          }));
        } catch (e) {}
        hideBanner();
        applyCatalogData(data.designs);
        hideSplash();
      })
      .catch(function () {
        clearTimeout(slowTimer);
        if (hasCache) {
          showBanner('Showing saved catalog. Could not refresh right now.');
        } else {
          showBanner('Unable to load catalog right now. Please check your connection and try again.');
        }
        hideSplash();
      });
  }

  function hideSplash() {
    if (splash.classList.contains('fade-out')) return;
    splash.classList.add('fade-out');
    setTimeout(function () {
      splash.classList.add('hidden');
    }, 320);
  }

  function showBanner(msg) {
    statusBanner.textContent = msg;
    statusBanner.classList.remove('hidden');
  }

  function hideBanner() {
    statusBanner.classList.add('hidden');
  }

  function applyCatalogData(designs) {
    const activeOnly = designs.filter(function (d) {
      return d.active !== false;
    });

    HAS_STOCK_DATA = activeOnly.some(function (d) {
      return Array.isArray(d.stock) && d.stock.length > 0;
    });

    ALL_DESIGNS = activeOnly.map(function (d) {
      const stockList = Array.isArray(d.stock) ? d.stock : [];
      const totalQty = stockList.reduce(function (sum, b) {
        return sum + (Number(b.qty) || 0);
      }, 0);
      const inStock = HAS_STOCK_DATA ? totalQty > 0 : true;
      const createdMs = d.createdAt ? new Date(d.createdAt).getTime() : 0;
      const isNew = createdMs > 0 && (Date.now() - createdMs) <= THIRTY_DAYS_MS;

      return Object.assign({}, d, {
        _inStock: inStock,
        _isNew: isNew
      });
    });

    renderCategoryChips();
    renderGrid();
  }

  function renderCategoryChips() {
    const counts = {};
    let newCount = 0;
    ALL_DESIGNS.forEach(function (d) {
      if (d._isNew) newCount++;
      const g = (d.tallyGroup || '').trim();
      if (g) counts[g] = (counts[g] || 0) + 1;
    });

    const groups = Object.keys(counts).sort();
    const chips = [
      { id: 'ALL', label: 'All (' + ALL_DESIGNS.length + ')' }
    ];
    if (newCount > 0) {
      chips.push({ id: 'NEW', label: 'New arrivals (' + newCount + ')' });
    }
    groups.forEach(function (g) {
      chips.push({ id: g, label: g + ' (' + counts[g] + ')' });
    });

    categoryChips.innerHTML = '';
    chips.forEach(function (c) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip' + (ACTIVE_CATEGORY === c.id ? ' active' : '');
      btn.textContent = c.label;
      btn.onclick = function () {
        ACTIVE_CATEGORY = c.id;
        renderCategoryChips();
        renderGrid();
      };
      categoryChips.appendChild(btn);
    });
  }

  function renderGrid() {
    let list = ALL_DESIGNS.filter(function (d) {
      if (HIDE_SOLD_OUT && !d._inStock) return false;
      if (ACTIVE_CATEGORY === 'NEW' && !d._isNew) return false;
      if (ACTIVE_CATEGORY !== 'ALL' && ACTIVE_CATEGORY !== 'NEW') {
        if ((d.tallyGroup || '').trim() !== ACTIVE_CATEGORY) return false;
      }
      if (SEARCH_QUERY) {
        const hay = (
          (d.designId || '') + ' ' +
          (d.familyName || '') + ' ' +
          (d.tallyGroup || '')
        ).toUpperCase();
        if (!hay.includes(SEARCH_QUERY)) return false;
      }
      return true;
    });

    // Sort in-stock first, then sold-out
    list.sort(function (a, b) {
      if (a._inStock !== b._inStock) return a._inStock ? -1 : 1;
      return 0;
    });

    FILTERED_DESIGNS = list;
    catalogGrid.innerHTML = '';

    if (list.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    const frag = document.createDocumentFragment();
    list.forEach(function (d, idx) {
      const card = document.createElement('article');
      card.className = 'card' + (d._inStock ? '' : ' sold-out');
      card.onclick = function () {
        openDetail(idx);
      };

      const imgWrap = document.createElement('div');
      imgWrap.className = 'card-img-wrap';

      const img = document.createElement('img');
      img.className = 'card-img';
      img.loading = 'lazy';
      img.src = d.thumbUrl || d.photoUrl || '';
      img.alt = d.designId + ' ' + (d.familyName || '');
      imgWrap.appendChild(img);

      if (!d._inStock) {
        const tag = document.createElement('span');
        tag.className = 'sold-out-tag';
        tag.textContent = 'Sold out';
        imgWrap.appendChild(tag);
      }

      const body = document.createElement('div');
      body.className = 'card-body';

      const idEl = document.createElement('div');
      idEl.className = 'card-id';
      idEl.textContent = d.designId;

      const famEl = document.createElement('div');
      famEl.className = 'card-family';
      famEl.textContent = d.familyName || d.tallyGroup || '';

      body.appendChild(idEl);
      body.appendChild(famEl);
      card.appendChild(imgWrap);
      card.appendChild(body);
      frag.appendChild(card);
    });

    catalogGrid.appendChild(frag);
  }

  function getLargeImageUrl(d) {
    if (d.thumbUrl) {
      if (/sz=w\d+/i.test(d.thumbUrl)) {
        return d.thumbUrl.replace(/sz=w\d+/i, 'sz=w1000');
      }
      return d.thumbUrl + (d.thumbUrl.includes('?') ? '&' : '?') + 'sz=w1000';
    }
    return d.photoUrl || '';
  }

  function getAvailableSizes(d) {
    if (!Array.isArray(d.stock)) return [];
    const sizes = [];
    d.stock.forEach(function (b) {
      if ((Number(b.qty) || 0) <= 0) return;
      const batch = String(b.batch || '').trim();
      if (!batch) return;
      const dashIdx = batch.indexOf('-');
      const label = dashIdx !== -1 ? batch.slice(dashIdx + 1).trim() : 'One Size';
      if (label && !sizes.includes(label)) {
        sizes.push(label);
      }
    });
    return sizes;
  }

  function openDetail(index) {
    CURRENT_INDEX = index;
    const d = FILTERED_DESIGNS[index];
    if (!d) return;

    detailCounter.textContent = (index + 1) + ' / ' + FILTERED_DESIGNS.length;
    detailImg.src = getLargeImageUrl(d);
    detailImg.alt = d.designId + ' ' + (d.familyName || '');
    detailDesignId.textContent = d.designId;
    detailFamilyName.textContent = d.familyName || d.tallyGroup || '';

    if (d._inStock) {
      detailSoldOutBadge.classList.add('hidden');
    } else {
      detailSoldOutBadge.classList.remove('hidden');
    }

    const sizes = getAvailableSizes(d);
    if (sizes.length > 0) {
      detailSizes.innerHTML = '';
      sizes.forEach(function (s) {
        const pill = document.createElement('span');
        pill.className = 'size-pill';
        pill.textContent = s;
        detailSizes.appendChild(pill);
      });
      detailSizesWrap.classList.remove('hidden');
    } else {
      detailSizesWrap.classList.add('hidden');
    }

    const msg = "Hi, I'm interested in " + d.designId +
      (d.familyName ? ' (' + d.familyName + ')' : '') +
      '. Is it available?';
    const waNum = String(CFG.whatsappNumber || '').replace(/\D/g, '');
    whatsappBtn.href = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(msg);

    detailModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function navigateDetail(delta) {
    if (FILTERED_DESIGNS.length === 0) return;
    const next = (CURRENT_INDEX + delta + FILTERED_DESIGNS.length) % FILTERED_DESIGNS.length;
    openDetail(next);
  }

  function closeDetail() {
    detailModal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  init();
})();
