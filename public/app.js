const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => Number(n).toFixed(2) + ' MAD';
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

let cart = store('cart', {}), favs = store('favs', []), all = [], blogs = [], menuFilter = 'all';
const save = () => {
  localStorage.setItem('cart', JSON.stringify(cart));
  localStorage.setItem('favs', JSON.stringify(favs));
};

async function api(u, o) {
  const r = await fetch(u, o), d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Error');
  return d;
}

let toastTimer;
function showToast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

const unit = p => Number(p.sale_price ?? p.price);
const discountPct = p => p.sale_price && Number(p.price) > 0
  ? Math.round((1 - Number(p.sale_price) / Number(p.price)) * 100)
  : 0;

const renderMedia = (url, alt, extra = '') => `
  <div class="card-media">
    ${url ? `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy">` : '<div class="fallback-ico">☕</div>'}
    ${extra}
  </div>`;

const renderTags = str => {
  const list = String(str || '').split('·').map(x => x.trim()).filter(Boolean);
  return list.length ? `<div class="tags">${list.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : '';
};

const priceHtml = p => `<span class="price">${money(unit(p))}${p.sale_price ? `<s>${money(p.price)}</s>` : ''}</span>`;

function badgesHtml(p) {
  const out = [];
  if (p.featured) out.push('<span class="badge badge-feat">★ Destacado</span>');
  if (p.stock < 1) out.push('<span class="badge badge-out">Agotado</span>');
  else if (discountPct(p) > 0) out.push(`<span class="badge badge-sale">-${discountPct(p)}%</span>`);
  return out.join('');
}

function stockPill(p) {
  if (p.stock < 1) return '<span class="stock-pill out">Sin stock</span>';
  if (p.stock <= 5) return `<span class="stock-pill low">Últimas ${p.stock} uds.</span>`;
  return `<span class="stock-pill">${p.stock} disponibles</span>`;
}

const card = p => `
  <article class="card">
    ${renderMedia(p.image_url, p.name, badgesHtml(p))}
    <div class="card-body">
      <div class="meta-row">
        <span class="cat-pill">${p.category === 'menu' ? 'Barra' : 'Bolsa'}</span>
        ${stockPill(p)}
      </div>
      <div class="title-row">
        <h3>${esc(p.name)}</h3>
        <span class="stars" title="${p.rating}/5">${stars(p.rating)}</span>
      </div>
      <p class="card-desc">${esc(p.description)}</p>
      ${renderTags(p.components)}
      <div class="card-foot">
        ${priceHtml(p)}
        <div class="actions">
          <button class="add-btn" data-add="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Agotado' : '+ Añadir'}</button>
          <button data-fav="${p.id}" class="${favs.includes(p.id) ? 'on' : ''}" aria-label="Favorito" title="Favorito">♥</button>
          <button data-view="${p.id}" aria-label="Ver detalles" title="Ver detalles">👁</button>
        </div>
      </div>
    </div>
  </article>`;

function renderProducts() {
  const t = $('#searchInput').value.trim().toLowerCase();
  const filtered = all.filter(p =>
    p.name.toLowerCase().includes(t) ||
    (p.description || '').toLowerCase().includes(t) ||
    (p.components || '').toLowerCase().includes(t)
  );

  let menuList = filtered.filter(p => p.category === 'menu');
  if (menuFilter === 'featured') menuList = menuList.filter(p => p.featured);
  if (menuFilter === 'sale') menuList = menuList.filter(p => p.sale_price !== null);
  $('#menuGrid').innerHTML = menuList.map(card).join('') || '<p class="sec-sub">No hay cafés que coincidan con tu búsqueda.</p>';

  const prodList = filtered.filter(p => p.category === 'product');
  $('#productGrid').innerHTML = prodList.map(card).join('') || '<p class="sec-sub">No hay productos que coincidan con tu búsqueda.</p>';
}

function renderCart() {
  const ids = Object.keys(cart).filter(id => all.some(p => p.id == id));
  let total = 0, n = 0;
  $('#cartItems').innerHTML = ids.map(id => {
    const p = all.find(x => x.id == id), q = cart[id];
    total += unit(p) * q; n += q;
    return `
      <div class="ci">
        ${p.image_url ? `<img class="ci-thumb" src="${esc(p.image_url)}" alt="${esc(p.name)}">` : ''}
        <div class="ci-info">
          <strong>${esc(p.name)}</strong>
          <small>${money(unit(p))} × ${q}</small>
        </div>
        <button data-dec="${id}" aria-label="Restar">−</button>
        <span>${q}</span>
        <button data-inc="${id}" aria-label="Sumar">+</button>
        <button data-del="${id}" aria-label="Quitar">✕</button>
      </div>`;
  }).join('') || '<p class="sec-sub">Tu carrito está vacío. Añade un café para empezar.</p>';
  $('#cartTotal').textContent = money(total);
  $('#count').textContent = n;
  save();
}

const setQty = (id, d) => {
  const p = all.find(x => x.id == id);
  if (!p) return;
  const prev = cart[id] || 0;
  const q = Math.min(prev + d, p.stock);
  q > 0 ? cart[id] = q : delete cart[id];
  renderCart();
  if (d > 0 && q > prev) showToast(`${p.name} añadido al carrito`);
  else if (d > 0 && q === prev) showToast(`Máximo stock disponible (${p.stock})`);
};

function openProductModal(p) {
  const dlg = $('#quick');
  dlg.innerHTML = `
    <div class="dlg-media">
      ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}">` : '<div class="fallback-ico">☕</div>'}
      <button type="button" class="dlg-close" data-close aria-label="Cerrar">✕</button>
    </div>
    <div class="dlg-body">
      <div class="meta-row">
        <span class="cat-pill">${p.category === 'menu' ? 'Bebida de barra' : 'Café en grano / bolsa'}</span>
        ${stockPill(p)}
      </div>
      <div class="title-row">
        <h3>${esc(p.name)}</h3>
        <span class="stars">${stars(p.rating)}</span>
      </div>
      <p class="dlg-text">${esc(p.description)}</p>
      ${renderTags(p.components)}
      <div class="dlg-foot">
        ${priceHtml(p)}
        <button type="button" class="btn" data-add="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>
          ${p.stock < 1 ? 'Agotado' : '🛒 Añadir al carrito'}
        </button>
      </div>
    </div>`;
  dlg.showModal();
}

function openBlogModal(b) {
  const dlg = $('#quick');
  dlg.innerHTML = `
    <div class="dlg-media">
      ${b.image_url ? `<img src="${esc(b.image_url)}" alt="${esc(b.title)}">` : '<div class="fallback-ico">📰</div>'}
      <button type="button" class="dlg-close" data-close aria-label="Cerrar">✕</button>
    </div>
    <div class="dlg-body">
      <div class="blog-meta">
        <span>Por ${esc(b.author)}</span>
        <span>${esc(String(b.published_at).slice(0, 10))}</span>
      </div>
      <h3>${esc(b.title)}</h3>
      <p class="dlg-text">${esc(b.content || b.excerpt)}</p>
      <div class="dlg-foot">
        <span></span>
        <button type="button" class="btn" data-close>Cerrar artículo</button>
      </div>
    </div>`;
  dlg.showModal();
}

document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (d.close !== undefined) { $('#quick').close(); return; }
  if (d.filter) {
    menuFilter = d.filter;
    document.querySelectorAll('#menuFilters .chip').forEach(c => c.classList.toggle('on', c === t));
    renderProducts();
    return;
  }
  if (d.add) setQty(d.add, 1);
  if (d.inc) setQty(d.inc, 1);
  if (d.dec) setQty(d.dec, -1);
  if (d.del) { delete cart[d.del]; renderCart(); }
  if (d.fav) {
    const id = +d.fav;
    favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id];
    save();
    renderProducts();
    showToast(favs.includes(id) ? 'Guardado en favoritos' : 'Quitado de favoritos');
  }
  if (d.view) {
    const p = all.find(x => x.id == d.view);
    if (p) openProductModal(p);
  }
  if (d.blog) {
    const b = blogs.find(x => x.id == d.blog);
    if (b) openBlogModal(b);
  }
});

$('#quick').addEventListener('click', e => {
  if (e.target === $('#quick')) $('#quick').close();
});

const toggle = (btn, el) => $(btn).onclick = () => {
  const o = !$(el).classList.contains('open');
  document.querySelectorAll('.panel,nav').forEach(x => x.classList.remove('open'));
  if (o) $(el).classList.add('open');
  if (o && el === '#searchPanel') $('#searchInput').focus();
};
toggle('#searchBtn', '#searchPanel');
toggle('#cartBtn', '#cartPanel');
toggle('#menuBtn', '#nav');
$('#closeCart').onclick = () => $('#cartPanel').classList.remove('open');

$('#searchPanel').onsubmit = e => { e.preventDefault(); renderProducts(); };
$('#searchInput').oninput = renderProducts;
document.querySelectorAll('nav a').forEach(a => a.onclick = () => $('#nav').classList.remove('open'));
window.addEventListener('scroll', () => $('#topHeader').classList.toggle('scrolled', scrollY > 40), { passive: true });

$('#checkout').onsubmit = async e => {
  e.preventDefault();
  const m = $('#orderMsg'), items = Object.entries(cart).map(([id, qty]) => ({ id: +id, qty }));
  if (!items.length) { m.textContent = 'Añade productos primero.'; return; }
  try {
    const r = await api('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(e.target)), items })
    });
    cart = {};
    e.target.reset();
    m.textContent = `Pedido #${r.id} recibido. Total: ${money(r.total)}`;
    showToast(`Pedido #${r.id} confirmado`);
    await load();
  } catch (x) {
    m.textContent = x.message;
  }
};

$('#contactForm').onsubmit = async e => {
  e.preventDefault();
  const m = $('#contactMsg');
  try {
    await api('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    e.target.reset();
    m.textContent = 'Mensaje enviado. Te responderemos pronto.';
    showToast('Mensaje enviado');
  } catch (x) {
    m.textContent = x.message;
  }
};

async function load() {
  all = await api('/api/products');
  renderProducts();
  renderCart();

  const [r, b] = await Promise.all([api('/api/reviews'), api('/api/blogs')]);
  blogs = b;

  $('#reviewGrid').innerHTML = r.map(x => `
    <article class="card review-card">
      <div class="stars">${stars(x.rating)}</div>
      <blockquote>“${esc(x.quote)}”</blockquote>
      <div class="review-head">
        <div class="avatar">${esc((x.author || 'C')[0].toUpperCase())}</div>
        <div class="review-author">
          <h3>${esc(x.author)}</h3>
          <p>${esc(x.role)}</p>
        </div>
      </div>
    </article>`).join('');

  $('#blogGrid').innerHTML = blogs.map(x => `
    <article class="card blog-card">
      ${renderMedia(x.image_url, x.title)}
      <div class="card-body">
        <div class="blog-meta">
          <span>${esc(x.author)}</span>
          <span>${esc(String(x.published_at).slice(0, 10))}</span>
        </div>
        <h3>${esc(x.title)}</h3>
        <p class="card-desc">${esc(x.excerpt)}</p>
        <button type="button" class="btn" data-blog="${x.id}">Leer artículo →</button>
      </div>
    </article>`).join('');
}

load().catch(e => {
  document.body.insertAdjacentHTML('afterbegin', `<p style="padding:5rem 5% 0;color:#e88">No se pudo cargar el menú: ${esc(e.message)}</p>`);
});
