const UNSPLASH_ACCESS_KEY  = 'oxqkqxzn4ZynuNEcq1g4J-ZGJAvcBkVwuER6wH4w4Pw';
const UNSPLASH_API_BASE    = 'https://api.unsplash.com';
const UTM                  = 'utm_source=luminary_gallery&utm_medium=referral';
const IMAGES_PER_CATEGORY  = 10;
const MAX_PAGES            = 5;

const CATEGORIES = ['All', 'Nature', 'Architecture', 'Tech'];

const CATEGORY_QUERIES = {
    Nature:       'nature landscape scenic',
    Architecture: 'architecture building cityscape',
    Tech:         'technology computer digital',
};

let IMAGES = [];

const state = {
    filteredImages:    [],
    currentCategory:   'All',
    searchQuery:       '',
    currentModalIndex: 0,
    favorites:         [],
    showFavoritesOnly: false,
    theme:             'light',
    currentPage:       1,
    isLoadingMore:     false,
};


function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

function capitalise(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function buildImageObject(photo, category, index) {
    const rawTitle   = photo.alt_description || photo.description || `${category} Photo`;
    const title      = capitalise(rawTitle.slice(0, 72));
    const description =
        photo.description ||
        photo.alt_description ||
        `A stunning ${category.toLowerCase()} photograph by ${photo.user.name}.`;

    return {
        id:                   index + 1,
        unsplashId:           photo.id,
        title,
        description,
        category,
        image:                photo.urls.regular,
        imageLarge:           photo.urls.full,
        color:                photo.color || '#888888',
        photographer:         photo.user.name,
        photographerUsername: photo.user.username,
        photographerUrl:      `https://unsplash.com/@${photo.user.username}?${UTM}`,
        unsplashUrl:          `${photo.links.html}?${UTM}`,
        downloadLocation:     photo.links.download_location,
        tall:                 photo.height > photo.width,
    };
}

async function fetchCategoryImages(category, page = 1) {
    const url = new URL(`${UNSPLASH_API_BASE}/search/photos`);
    url.searchParams.set('query',     CATEGORY_QUERIES[category] || category);
    url.searchParams.set('per_page',  String(IMAGES_PER_CATEGORY));
    url.searchParams.set('page',      String(page));
    url.searchParams.set('order_by',  'relevant');
    url.searchParams.set('client_id', UNSPLASH_ACCESS_KEY);

    const res = await fetch(url.toString());

    if (!res.ok) {
        throw new Error(`Unsplash API error ${res.status} for "${category}"`);
    }

    const data = await res.json();
    return data.results || [];
}

async function loadGalleryFromAPI() {
    const categoryNames = CATEGORIES.filter(c => c !== 'All');
    state.currentPage = 1;

    const results = await Promise.all(
        categoryNames.map(cat => fetchCategoryImages(cat, 1))
    );

    let globalIndex = 0;
    IMAGES = [];

    results.forEach((photos, catIdx) => {
        const category = categoryNames[catIdx];
        photos.forEach(photo => {
            IMAGES.push(buildImageObject(photo, category, globalIndex));
            globalIndex++;
        });
    });

    console.info(`✦ Luminary: ${IMAGES.length} images loaded (page 1).`);
    updateLoadMoreBtn();
}

async function loadMoreImages() {
    if (state.isLoadingMore || state.currentPage >= MAX_PAGES) return;

    state.isLoadingMore = true;
    const btn = document.getElementById('load-more-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }

    try {
        const nextPage      = state.currentPage + 1;
        const categoryNames = CATEGORIES.filter(c => c !== 'All');

        const results = await Promise.all(
            categoryNames.map(cat => fetchCategoryImages(cat, nextPage))
        );

        let globalIndex = IMAGES.length;
        let newCount    = 0;

        results.forEach((photos, catIdx) => {
            const category = categoryNames[catIdx];
            photos.forEach(photo => {
                const isDup = IMAGES.some(img => img.unsplashId === photo.id);
                if (!isDup) {
                    IMAGES.push(buildImageObject(photo, category, globalIndex));
                    globalIndex++;
                    newCount++;
                }
            });
        });

        state.currentPage = nextPage;
        console.info(`✦ Luminary: +${newCount} images loaded (page ${nextPage}).`);

        renderCategories();
        applyFilters();
        showToast(`${newCount} more images loaded!`, 'success');
    } catch (err) {
        console.error('Load more failed:', err);
        showToast('Failed to load more images', 'error');
    } finally {
        state.isLoadingMore = false;
        updateLoadMoreBtn();
    }
}

function updateLoadMoreBtn() {
    const btn = document.getElementById('load-more-btn');
    if (!btn) return;
    const hasMore = state.currentPage < MAX_PAGES;
    btn.hidden    = !hasMore;
    btn.disabled  = false;
    btn.textContent = hasMore ? `Load More Images` : '';
}

async function trackDownload(downloadLocation) {
    if (!downloadLocation) return;
    try {
        const url = new URL(downloadLocation);
        url.searchParams.set('client_id', UNSPLASH_ACCESS_KEY);
        await fetch(url.toString());
    } catch { /* best-effort */ }
}

function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('luminary_theme', theme);
    document.getElementById('theme-toggle').setAttribute(
        'aria-label',
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
    );
}

function toggleTheme() {
    applyTheme(state.theme === 'light' ? 'dark' : 'light');
}

function loadFavorites() {
    try {
        state.favorites = JSON.parse(localStorage.getItem('luminary_favorites') || '[]');
    } catch { state.favorites = []; }
}

function saveFavorites() {
    localStorage.setItem('luminary_favorites', JSON.stringify(state.favorites));
}

function isFavorite(id) { return state.favorites.includes(id); }

function toggleFavorite(id) {
    if (isFavorite(id)) {
        state.favorites = state.favorites.filter(f => f !== id);
        showToast('Removed from favorites', 'info');
    } else {
        state.favorites.push(id);
        showToast('Added to favorites ♥', 'success');
    }
    saveFavorites();
    updateFavCount();
    syncCardFavBtn(id);
    syncModalFavBtn();
    if (state.showFavoritesOnly) applyFilters();
}

function updateFavCount() {
    const badge = document.getElementById('fav-count');
    badge.textContent = state.favorites.length;
    badge.setAttribute('aria-label', `${state.favorites.length} favorites`);
}

function syncCardFavBtn(id) {
    const btn = document.querySelector(`.card-fav-btn[data-id="${id}"]`);
    if (!btn) return;
    const fav = isFavorite(id);
    btn.classList.toggle('is-fav', fav);
    btn.querySelector('svg').setAttribute('fill', fav ? 'currentColor' : 'none');
    btn.setAttribute('aria-label', fav ? 'Remove from favorites' : 'Add to favorites');
}

function syncModalFavBtn() {
    const overlay = document.getElementById('modal-overlay');
    if (overlay.hasAttribute('hidden')) return;
    const img = state.filteredImages[state.currentModalIndex];
    if (!img) return;
    const btn = document.getElementById('modal-fav-btn');
    const fav = isFavorite(img.id);
    btn.classList.toggle('is-fav', fav);
    btn.querySelector('svg').setAttribute('fill', fav ? 'currentColor' : 'none');
    btn.setAttribute('aria-label', fav ? 'Remove from favorites' : 'Add to favorites');
}

function toggleFavoritesView() {
    state.showFavoritesOnly = !state.showFavoritesOnly;
    const btn = document.getElementById('fav-toggle-btn');
    btn.classList.toggle('active', state.showFavoritesOnly);
    btn.setAttribute('aria-pressed', String(state.showFavoritesOnly));
    applyFilters();
}

function getFilteredImages() {
    let imgs = [...IMAGES];

    if (state.showFavoritesOnly) {
        imgs = imgs.filter(img => isFavorite(img.id));
    }

    if (state.currentCategory !== 'All') {
        imgs = imgs.filter(img => img.category === state.currentCategory);
    }

    const q = state.searchQuery.trim().toLowerCase();
    if (q) {
        imgs = imgs.filter(img =>
            img.title.toLowerCase().includes(q)         ||
            img.description.toLowerCase().includes(q)   ||
            img.category.toLowerCase().includes(q)      ||
            (img.photographer && img.photographer.toLowerCase().includes(q))
        );
    }

    return imgs;
}

function applyFilters() {
    state.filteredImages = getFilteredImages();
    renderGallery(state.filteredImages);
    updateStats();
}

function filterGallery(category) {
    state.currentCategory = category;
    document.querySelectorAll('.cat-tab').forEach(tab => {
        const active = tab.dataset.category === category;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    applyFilters();
}

function searchGallery(query) {
    state.searchQuery = query;
    document.getElementById('search-clear').hidden = !query;
    applyFilters();
}

/* ============================================================
   STATS BAR
   ============================================================ */
function updateStats() {
    const count = state.filteredImages.length;
    document.getElementById('stats-count').textContent =
        `${count} ${count === 1 ? 'image' : 'images'}`;

    let label = state.currentCategory === 'All' ? 'All Categories' : state.currentCategory;
    if (state.searchQuery.trim()) label += ` · "${state.searchQuery.trim()}"`;
    if (state.showFavoritesOnly)  label += ' · Favorites only';
    label += ' — Unsplash';

    document.getElementById('stats-filter').textContent = label;
}

function renderSkeletons(count = 8) {
    const grid     = document.getElementById('gallery-grid');
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'skeleton-card';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = `
            <div class="skeleton-image"></div>
            <div class="skeleton-body">
                <div class="skeleton-badge"></div>
                <div class="skeleton-title"></div>
                <div class="skeleton-credit"></div>
            </div>`;
        fragment.appendChild(el);
    }

    grid.innerHTML = '';
    grid.appendChild(fragment);
}

function createCard(image, index) {
    const fav     = isFavorite(image.id);
    const classes = ['gallery-card'];
    if (image.tall) classes.push('card-tall');

    const article = document.createElement('article');
    article.className = classes.join(' ');
    article.setAttribute('role', 'listitem');
    article.setAttribute('data-id', image.id);
    article.setAttribute('data-category', image.category);
    article.setAttribute('tabindex', '0');
    article.setAttribute('aria-label', `${image.title} — ${image.category}`);
    article.style.setProperty('--delay', `${Math.min(index * 55, 550)}ms`);

    article.innerHTML = `
        <div class="card-inner">
            <div class="card-image-wrapper">
                <img
                    class="card-image"
                    src="${image.image}"
                    alt="${image.title} — ${image.category} photography"
                    loading="lazy"
                    decoding="async"
                    width="800"
                    height="600"
                >
                <div class="card-overlay" aria-hidden="true">
                    <p class="card-overlay-desc">${image.description}</p>
                </div>
                <button
                    class="card-fav-btn${fav ? ' is-fav' : ''}"
                    data-id="${image.id}"
                    aria-label="${fav ? 'Remove from favorites' : 'Add to favorites'}"
                    title="${fav ? 'Remove from favorites' : 'Add to favorites'}"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24"
                         fill="${fav ? 'currentColor' : 'none'}"
                         stroke="currentColor" stroke-width="2"
                         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                    </svg>
                </button>
            </div>
            <div class="card-body">
                <span class="card-badge badge-${image.category.toLowerCase()}">${image.category}</span>
                <h3 class="card-title">${image.title}</h3>
                <a class="card-photographer"
                   href="${image.photographerUrl}"
                   target="_blank"
                   rel="noopener noreferrer"
                   aria-label="Photo by ${image.photographer} on Unsplash"
                   tabindex="-1"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24"
                         fill="none" stroke="currentColor" stroke-width="2"
                         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                        <circle cx="12" cy="13" r="4"/>
                    </svg>
                    ${image.photographer}
                </a>
            </div>
        </div>`;

    return article;
}

function renderGallery(images) {
    const grid = document.getElementById('gallery-grid');

    if (!images || images.length === 0) {
        grid.innerHTML = '';
        return;
    }

    const fragment = document.createDocumentFragment();
    images.forEach((image, index) => fragment.appendChild(createCard(image, index)));
    grid.innerHTML = '';
    grid.appendChild(fragment);
}

function renderCategories() {
    const container = document.getElementById('category-tabs');
    container.innerHTML = '';

    CATEGORIES.forEach(category => {
        const count = category === 'All'
            ? IMAGES.length
            : IMAGES.filter(img => img.category === category).length;

        const btn = document.createElement('button');
        btn.className = `cat-tab${category === state.currentCategory ? ' active' : ''}`;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', category === state.currentCategory ? 'true' : 'false');
        btn.setAttribute('data-category', category);
        btn.setAttribute('aria-label', `Filter by ${category} — ${count} images`);
        btn.innerHTML = `
            <span class="tab-label">${category}</span>
            <span class="tab-count" aria-hidden="true">${count}</span>`;
        btn.addEventListener('click', () => filterGallery(category));
        container.appendChild(btn);
    });
}

function updateCounter() {
    const total   = state.filteredImages.length;
    const current = state.currentModalIndex + 1;
    const el      = document.getElementById('modal-counter');
    el.textContent = `${current} / ${total}`;
    el.setAttribute('aria-label', `Image ${current} of ${total}`);
}

function updateModalContent(image) {
    const imgEl = document.getElementById('modal-img');
    const fav   = isFavorite(image.id);

    imgEl.classList.add('switching');
    setTimeout(() => {
        imgEl.src = image.imageLarge || image.image;
        imgEl.alt = `${image.title} — ${image.category} photography`;
        imgEl.classList.remove('switching');
    }, 240);

    document.getElementById('modal-title').textContent       = image.title;
    document.getElementById('modal-description').textContent = image.description;

    
    const badge   = document.getElementById('modal-badge');
    badge.textContent = image.category;
    badge.className   = `modal-badge badge-${image.category.toLowerCase()}`;

    const credit = document.getElementById('modal-photographer');
    if (credit) {
        credit.innerHTML = `Photo by
            <a class="photographer-link"
               href="${image.photographerUrl}"
               target="_blank" rel="noopener noreferrer">${image.photographer}</a>
            on
            <a class="unsplash-link"
               href="https://unsplash.com?${UTM}"
               target="_blank" rel="noopener noreferrer">Unsplash</a>`;
    }

    const favBtn = document.getElementById('modal-fav-btn');
    favBtn.classList.toggle('is-fav', fav);
    favBtn.querySelector('svg').setAttribute('fill', fav ? 'currentColor' : 'none');
    favBtn.setAttribute('aria-label', fav ? 'Remove from favorites' : 'Add to favorites');

    updateCounter();
}

function openModal(imageId) {
    const index = state.filteredImages.findIndex(img => img.id === imageId);
    if (index === -1) return;

    state.currentModalIndex = index;
    const overlay = document.getElementById('modal-overlay');
    overlay.removeAttribute('hidden');

    requestAnimationFrame(() => {
        requestAnimationFrame(() => overlay.classList.add('is-open'));
    });

    updateModalContent(state.filteredImages[index]);
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('modal-close').focus(), 60);
}

function closeModal() {
    const overlay = document.getElementById('modal-overlay');
    overlay.classList.remove('is-open');
    overlay.addEventListener('transitionend', function h(e) {
        if (e.propertyName !== 'opacity') return;
        overlay.setAttribute('hidden', '');
        overlay.removeEventListener('transitionend', h);
        document.body.style.overflow = '';
    });
}

function nextImage() {
    const total = state.filteredImages.length;
    state.currentModalIndex = (state.currentModalIndex + 1) % total;
    updateModalContent(state.filteredImages[state.currentModalIndex]);
}

function previousImage() {
    const total = state.filteredImages.length;
    state.currentModalIndex = (state.currentModalIndex - 1 + total) % total;
    updateModalContent(state.filteredImages[state.currentModalIndex]);
}

function downloadImage(url, title, downloadLocation) {
    trackDownload(downloadLocation); // Required by Unsplash API guidelines
    const filename = `${title.replace(/\s+/g, '-').toLowerCase()}.jpg`;
    const a        = document.createElement('a');
    a.href         = url;
    a.download     = filename;
    a.target       = '_blank';
    a.rel          = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('Download started!', 'success');
}

function shareImage(title, url) {
    if (navigator.share) {
        navigator.share({ title: `Luminary — ${title}`, text: title, url })
            .then(()  => showToast('Shared!', 'success'))
            .catch(() => {});
    } else {
        navigator.clipboard.writeText(url)
            .then(()  => showToast('Link copied!', 'success'))
            .catch(() => showToast('Unable to share', 'error'));
    }
}

function toggleFullscreen() {
    const box = document.getElementById('modal-box');
    if (!document.fullscreenElement) {
        box.requestFullscreen()
            .then(()  => showToast('Fullscreen on', 'info'))
            .catch(() => showToast('Fullscreen not supported', 'error'));
    } else {
        document.exitFullscreen()
            .then(() => showToast('Fullscreen off', 'info'))
            .catch(() => {});
    }
}

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast     = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'alert');

    const icons = { success: '✓', error: '✕', info: 'i', warning: '!' };
    toast.innerHTML = `
        <span class="toast-icon" aria-hidden="true">${icons[type] || 'i'}</span>
        <span class="toast-message">${message}</span>`;

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('toast-show'));
    setTimeout(() => {
        toast.classList.remove('toast-show');
        toast.addEventListener('transitionend', () => toast.remove(), { once: true });
    }, 3000);
}

function handleScroll() {
    document.getElementById('scroll-top-btn').hidden = window.scrollY < 400;
    document.getElementById('site-header').classList.toggle('scrolled', window.scrollY > 50);
}

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleKeyboard(e) {
    if (document.getElementById('modal-overlay').hasAttribute('hidden')) return;
    switch (e.key) {
        case 'Escape':     e.preventDefault(); closeModal();    break;
        case 'ArrowRight': e.preventDefault(); nextImage();     break;
        case 'ArrowLeft':  e.preventDefault(); previousImage(); break;
    }
}

function setupEventListeners() {
    const grid        = document.getElementById('gallery-grid');
    const searchInput = document.getElementById('search-input');

    grid.addEventListener('click', e => {
        if (e.target.closest('.card-photographer')) return; // let link navigate
        const favBtn = e.target.closest('.card-fav-btn');
        if (favBtn) { e.stopPropagation(); toggleFavorite(parseInt(favBtn.dataset.id, 10)); return; }
        const card = e.target.closest('.gallery-card');
        if (card) openModal(parseInt(card.dataset.id, 10));
    });

    grid.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
            const card = e.target.closest('.gallery-card');
            if (card && document.activeElement === card) {
                e.preventDefault();
                openModal(parseInt(card.dataset.id, 10));
            }
        }
    });

    searchInput.addEventListener('input', debounce(e => searchGallery(e.target.value), 300));
    document.getElementById('search-clear').addEventListener('click', () => {
        searchInput.value = '';
        searchGallery('');
        searchInput.focus();
    });

    document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('fav-toggle-btn').addEventListener('click', toggleFavoritesView);

    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-overlay').addEventListener('click', e => {
        if (e.target === document.getElementById('modal-overlay')) closeModal();
    });
    document.getElementById('modal-next').addEventListener('click', nextImage);
    document.getElementById('modal-prev').addEventListener('click', previousImage);

    document.getElementById('modal-download-btn').addEventListener('click', () => {
        const img = state.filteredImages[state.currentModalIndex];
        if (img) downloadImage(img.imageLarge || img.image, img.title, img.downloadLocation);
    });
    document.getElementById('modal-share-btn').addEventListener('click', () => {
        const img = state.filteredImages[state.currentModalIndex];
        if (img) shareImage(img.title, img.unsplashUrl || img.image);
    });
    document.getElementById('modal-fullscreen-btn').addEventListener('click', toggleFullscreen);
    document.getElementById('modal-fav-btn').addEventListener('click', () => {
        const img = state.filteredImages[state.currentModalIndex];
        if (img) toggleFavorite(img.id);
    });

    document.getElementById('scroll-top-btn').addEventListener('click', scrollToTop);
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('keydown', handleKeyboard);

    const loadMoreBtn = document.getElementById('load-more-btn');
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', loadMoreImages);
}

function hideLoader() {
    const loader = document.getElementById('page-loader');
    if (!loader) return;
    loader.classList.add('loader-exit');
    loader.addEventListener('transitionend', () => loader.remove(), { once: true });
}

function showApiError(message) {
    const grid = document.getElementById('gallery-grid');
    grid.innerHTML = `
        <div class="api-error-state" role="alert" aria-live="polite">
            <div class="api-error-icon" aria-hidden="true">
                <svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 24 24"
                     fill="none" stroke="currentColor" stroke-width="1.2"
                     stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
            </div>
            <h2 class="api-error-title">Could not load images</h2>
            <p class="api-error-msg">${message}</p>
            <button class="api-retry-btn" id="api-retry-btn">Try Again</button>
        </div>`;

    const retryBtn = document.getElementById('api-retry-btn');
    if (retryBtn) {
        retryBtn.addEventListener('click', () => {
            renderSkeletons(8);
            loadGalleryFromAPI()
                .then(() => { renderCategories(); applyFilters(); })
                .catch(err => showApiError(err.message || 'Unknown error'));
        });
    }
}

async function init() {
    applyTheme(localStorage.getItem('luminary_theme') || 'light');
    loadFavorites();
    updateFavCount();
    renderCategories();
    renderSkeletons(8);
    setupEventListeners();
    try {
        await loadGalleryFromAPI();
        renderCategories();
        hideLoader();
        applyFilters();
    } catch (err) {
        console.error('Unsplash API failed:', err);
        hideLoader();
        showApiError(
            err.message.includes('401')
                ? 'Invalid API key. Please check your Unsplash Access Key.'
                : err.message.includes('403')
                    ? 'API rate limit reached. Please try again later.'
                    : 'Could not connect to Unsplash. Check your internet connection.'
        );
    }
}

document.addEventListener('DOMContentLoaded', () => {
    init().catch(err => {
        console.error('Fatal init error:', err);
        hideLoader();
    });
});
