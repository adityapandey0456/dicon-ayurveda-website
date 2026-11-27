
const $ = s => document.querySelector(s);

async function api(url, opts = {}) {
  const r = await fetch(url, {
    credentials: 'same-origin',
    ...opts,
    headers: {
      ...(opts.body instanceof FormData ? {} : {
        'Content-Type': 'application/json'
      }),
      ...(opts.headers || {})
    }
  });

  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}

let orders = [], products = [];

const ORDER_STATUSES = [
  'Enquiry received', 'Confirmed', 'Processing',
  'Picked up', 'Shipped', 'In transit',
  'Out for delivery', 'Delivery attempted',
  'Delivered', 'Cancelled', 'Returned'
];

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.currentTarget));

  try {
    await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(d)
    });
    await boot();
  } catch (err) {
    $('#loginMsg').textContent = err.message;
  }
};

async function boot() {
  const me = await api('/api/auth/me');

  if (!me.user || me.user.role !== 'admin') return;

  $('#loginPanel').hidden = true;
  $('#dashboard').hidden = false;

  await Promise.all([loadOrders(), loadProducts()]);
}

async function loadOrders() {
  orders = await api('/api/admin/orders');

  $('#totalOrders').textContent = orders.length;

  $('#pendingOrders').textContent = orders.filter(o =>
    ['Enquiry received', 'Confirmed', 'Processing'].includes(o.status)
  ).length;

  $('#ordersBody').innerHTML = orders.map(o => `
    <tr>
      <td>
        <b>${esc(o.tracking_code)}</b><br>
        <small>${new Date(o.created_at + 'Z').toLocaleDateString('en-IN')}</small>
      </td>
      <td>
        ${esc(o.customer_name)}<br>
        ${esc(o.phone)}<br>
        ${esc(o.email || '')}<br>
        <small>${esc(o.address)}</small>
      </td>
      <td>
        ${esc(o.product_name)}<br>
        Qty: ${esc(o.quantity)}<br>
        <small>${esc(o.notes || '')}</small>
      </td>
      <td>
        <select data-status="${o.id}">
          ${ORDER_STATUSES.map(s => `
            <option value="${s}" ${s === o.status ? 'selected' : ''}>${s}</option>
          `).join('')}
        </select>
      </td>
      <td>
        <input data-courier="${o.id}" placeholder="Courier partner" value="${esc(o.courier || '')}">
        <input data-track="${o.id}" placeholder="AWB / Tracking number" value="${esc(o.courier_tracking || '')}">
        <input data-track-url="${o.id}" placeholder="Courier tracking URL" value="${esc(o.tracking_url || '')}">
        <textarea data-track-note="${o.id}" rows="2" placeholder="Latest delivery update">${esc(o.tracking_note || '')}</textarea>
      </td>
      <td>
        <button class="btn btn-primary" data-save="${o.id}">Save Update</button>
      </td>
    </tr>
  `).join('') || '<tr><td colspan="6">No enquiries yet.</td></tr>';

  document.querySelectorAll('[data-save]').forEach(b => {
    b.onclick = async () => {
      const id = b.dataset.save;

      try {
        b.disabled = true;
        b.textContent = 'Saving...';

        await api(`/api/admin/orders/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: $(`[data-status="${id}"]`).value,
            courier: $(`[data-courier="${id}"]`).value.trim(),
            courierTracking: $(`[data-track="${id}"]`).value.trim(),
            trackingUrl: $(`[data-track-url="${id}"]`).value.trim(),
            trackingNote: $(`[data-track-note="${id}"]`).value.trim()
          })
        });

        await loadOrders();
      } catch (err) {
        alert(err.message);
        b.disabled = false;
        b.textContent = 'Save Update';
      }
    };
  });
}

// PRODUCT CARDS IN ADMIN

async function loadProducts() {
  products = await api('/api/products');

  $('#totalProducts').textContent = products.length;

  const list = $('#productsList');

  if (!products.length) {
    list.innerHTML = '<p>No active products. Add your first product.</p>';
    return;
  }

  list.innerHTML = `
    <div class="admin-products-grid">
      ${products.map(p => `
        <article class="admin-product-card">
          <img
            class="admin-product-image"
            src="${esc(p.image || '/uploads/diacare-front.jpeg')}"
            alt="${esc(p.name)}"
          >

          <div class="admin-product-copy">
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.description || '')}</p>

            <strong>
              ${p.price == null
                ? 'Price on enquiry'
                : '₹' + Number(p.price).toLocaleString('en-IN')}
            </strong>

            <div class="admin-product-actions">
              <button type="button" class="btn btn-outline" data-edit="${p.id}">
                Edit
              </button>

              <button type="button" class="btn btn-remove" data-remove="${p.id}">
                Remove
              </button>
            </div>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  list.querySelectorAll('[data-remove]').forEach(button => {
    button.onclick = async () => {
      if (!confirm('Remove this product from the website?')) return;

      try {
        button.disabled = true;

        await api(`/api/admin/products/${button.dataset.remove}`, {
          method: 'DELETE'
        });

        await loadProducts();
      } catch (err) {
        alert(err.message);
        button.disabled = false;
      }
    };
  });

  list.querySelectorAll('[data-edit]').forEach(button => {
    button.onclick = () => {
      const p = products.find(x => String(x.id) === button.dataset.edit);
      if (!p) return;

      const form = $('#productForm');

      form.elements.name.value = p.name || '';
      form.elements.description.value = p.description || '';
      form.elements.price.value = p.price ?? '';
      form.elements.comparePrice.value = p.compare_price ?? '';

      form.dataset.editId = p.id;

      const submit = form.querySelector('button[type="submit"], button:not([type])');
      submit.textContent = 'Save product changes';

      $('#productMsg').textContent = 'Editing: ' + p.name;

      form.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    };
  });
}

// ADD / EDIT PRODUCT

$('#productForm').onsubmit = async e => {
  e.preventDefault();

  const form = e.currentTarget;
  const f = new FormData(form);
  const editId = form.dataset.editId;

  const submit = form.querySelector('button[type="submit"], button:not([type])');

  try {
    submit.disabled = true;
    submit.textContent = editId ? 'Saving...' : 'Adding...';

    await api(
      editId
        ? `/api/admin/products/${editId}`
        : '/api/admin/products',
      {
        method: editId ? 'PUT' : 'POST',
        body: f
      }
    );

    $('#productMsg').textContent = editId
      ? 'Product updated successfully.'
      : 'Product added successfully.';

    form.reset();
    delete form.dataset.editId;

    submit.textContent = '+ Add product';

    await loadProducts();

  } catch (err) {
    $('#productMsg').textContent = err.message;
  } finally {
    submit.disabled = false;
  }
};

// TABS

document.querySelectorAll('[data-tab]').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(x => {
      x.classList.toggle('active', x === b);
    });

    $('#ordersTab').hidden = b.dataset.tab !== 'orders';
    $('#productsTab').hidden = b.dataset.tab !== 'products';
  };
});

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function safeUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(url.protocol)
      ? esc(url.href)
      : '#';
  } catch {
    return '#';
  }
}

boot().catch(err => {
  $('#loginMsg').textContent = err.message;
});

// LOGOUT

document.getElementById('adminLogoutBtn')?.addEventListener('click', async () => {
  const button = document.getElementById('adminLogoutBtn');

  button.disabled = true;
  button.textContent = 'Logging out...';

  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });

    if (!response.ok) throw new Error('Logout failed');

    window.location.href = '/login?role=admin';

  } catch (error) {
    button.disabled = false;
    button.textContent = 'Logout';
    alert(error.message);
  }
});
