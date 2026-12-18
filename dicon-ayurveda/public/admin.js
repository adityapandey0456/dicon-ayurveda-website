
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

  if (!r.ok) {
    throw new Error(d.error || 'Request failed');
  }

  return d;
}

let orders = [];
let products = [];
let previewUrl = null;
let savingProduct = false;

const ORDER_STATUSES = [
  'Enquiry received',
  'Confirmed',
  'Processing',
  'Picked up',
  'Shipped',
  'In transit',
  'Out for delivery',
  'Delivery attempted',
  'Delivered',
  'Cancelled',
  'Returned'
];

// LOGIN

$('#loginForm').onsubmit = async e => {
  e.preventDefault();

  const d = Object.fromEntries(
    new FormData(e.currentTarget)
  );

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

// INITIALIZE DASHBOARD

async function boot() {
  const me = await api('/api/auth/me');

  if (!me.user || me.user.role !== 'admin') return;

  $('#loginPanel').hidden = true;
  $('#dashboard').hidden = false;

  await Promise.all([
    loadOrders(),
    loadProducts()
  ]);
}

// ORDER MANAGEMENT

async function loadOrders() {
  orders = await api('/api/admin/orders');

  $('#totalOrders').textContent = orders.length;

  $('#pendingOrders').textContent = orders.filter(o =>
    ['Enquiry received', 'Confirmed', 'Processing']
      .includes(o.status)
  ).length;

  $('#ordersBody').innerHTML = orders.map(o => `
    <tr>
      <td>
        <b>${esc(o.tracking_code)}</b><br>
        <small>
          ${esc(new Date(o.created_at).toLocaleDateString('en-IN'))}
        </small>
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
        <select data-status="${esc(o.id)}">
          ${ORDER_STATUSES.map(s => `
            <option value="${esc(s)}"
              ${s === o.status ? 'selected' : ''}>
              ${esc(s)}
            </option>
          `).join('')}
        </select>
      </td>

      <td>
        <input
          data-courier="${esc(o.id)}"
          placeholder="Courier partner"
          value="${esc(o.courier || '')}"
        >

        <input
          data-track="${esc(o.id)}"
          placeholder="AWB / Tracking number"
          value="${esc(o.courier_tracking || '')}"
        >

        <input
          data-track-url="${esc(o.id)}"
          placeholder="Courier tracking URL"
          value="${esc(o.tracking_url || '')}"
        >

        <textarea
          data-track-note="${esc(o.id)}"
          rows="2"
          placeholder="Latest delivery update"
        >${esc(o.tracking_note || '')}</textarea>
      </td>

      <td>
        <button class="btn btn-primary"
          data-save="${esc(o.id)}">
          Save Update
        </button>
      </td>
    </tr>
  `).join('') ||
  '<tr><td colspan="6">No enquiries yet.</td></tr>';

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

// PRODUCT MANAGEMENT

async function loadProducts() {
  products = await api('/api/products');

  $('#totalProducts').textContent = products.length;

  const list = $('#productsList');

  if (!products.length) {
    list.innerHTML = `
      <div class="empty-state">
        No active products. Add your first product.
      </div>
    `;
    return;
  }

  list.innerHTML = `
    <div class="admin-products-grid">

      ${products.map(p => `
        <article class="admin-product-card">

          <div class="admin-product-image-wrap">
            <img
              class="admin-product-image"
              src="${esc(safeUrl(p.image))}"
              alt="${esc(p.name)}"
              loading="lazy"
            >
          </div>

          <div class="admin-product-copy">

            <span class="product-active-tag">
              Active product
            </span>

            <h3>${esc(p.name)}</h3>

            <p>${esc(p.description || '')}</p>

            <div class="product-price-row">

              <strong>
                ${p.price == null
                  ? 'Price on enquiry'
                  : '₹' + Number(p.price).toLocaleString('en-IN')}
              </strong>

              ${p.compare_price != null
                ? `<del>₹${Number(p.compare_price)
                    .toLocaleString('en-IN')}</del>`
                : ''}

            </div>

            <div class="admin-product-actions">

              <button
                type="button"
                class="btn btn-edit"
                data-edit="${esc(p.id)}"
              >
                ✎ Edit Product
              </button>

              <button
                type="button"
                class="btn btn-remove"
                data-remove="${esc(p.id)}"
              >
                Remove
              </button>

            </div>

          </div>

        </article>
      `).join('')}

    </div>
  `;

  // EDIT PRODUCT

  list.querySelectorAll('[data-edit]').forEach(button => {
    button.onclick = () => {
      if (savingProduct) return;

      const product = products.find(
        p => String(p.id) === button.dataset.edit
      );

      if (product) startEditing(product);
    };
  });

  // REMOVE PRODUCT

  list.querySelectorAll('[data-remove]').forEach(button => {
    button.onclick = async () => {
      if (savingProduct) return;

      if (!confirm('Remove this product from the website?')) {
        return;
      }

      try {
        button.disabled = true;

        await api(
          `/api/admin/products/${button.dataset.remove}`,
          { method: 'DELETE' }
        );

        if (
          $('#productForm').dataset.editId ===
          button.dataset.remove
        ) {
          resetProductForm();
        }

        showProductMessage(
          'Product removed successfully.',
          'success'
        );

        await loadProducts();

      } catch (err) {
        alert(err.message);
        button.disabled = false;
      }
    };
  });
}

// START EDITING

function startEditing(product) {
  if (savingProduct) return;

  const form = $('#productForm');

  clearImagePreview();
  form.reset();

  form.dataset.editId = String(product.id);

  form.elements.name.value = product.name || '';
  form.elements.description.value = product.description || '';
  form.elements.price.value = product.price ?? '';
  form.elements.comparePrice.value = product.compare_price ?? '';

  $('#productFormTitle').textContent = 'Edit product';

  $('#productFormDescription').textContent =
    'Update the selected product information below.';

  $('#productSubmitBtn').textContent = 'Save Changes';

  $('#cancelEditBtn').hidden = false;

  $('#currentImageBox').hidden = false;

  $('#currentProductImage').src = safeUrl(product.image);

  $('#imageHelp').textContent =
    'Leave empty to keep the existing product image.';

  $('#productEditor').classList.add('editing-mode');

  showProductMessage(
    'Editing: ' + product.name,
    'info'
  );

  $('#productEditor').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });

  form.elements.name.focus({
    preventScroll: true
  });
}

// RESET PRODUCT FORM

function resetProductForm() {
  const form = $('#productForm');

  form.reset();

  delete form.dataset.editId;

  clearImagePreview();

  $('#productFormTitle').textContent = 'Add a product';

  $('#productFormDescription').textContent =
    'Add a new product to your DICON AYURVEDA website.';

  $('#productSubmitBtn').textContent = '+ Add product';

  $('#cancelEditBtn').hidden = true;

  $('#currentImageBox').hidden = true;

  $('#currentProductImage').removeAttribute('src');

  $('#imageHelp').textContent =
    'JPG, PNG or WEBP. Maximum file size: 5 MB.';

  $('#productEditor').classList.remove('editing-mode');
}

// CANCEL EDITING

$('#cancelEditBtn').onclick = () => {
  if (savingProduct) return;

  resetProductForm();

  showProductMessage(
    'Editing cancelled.',
    'info'
  );
};

// IMAGE PREVIEW

function clearImagePreview() {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  $('#newImageBox').hidden = true;

  $('#newProductImage').removeAttribute('src');
}

$('#productImageInput').onchange = e => {
  clearImagePreview();

  const file = e.target.files[0];

  if (!file) return;

  const allowed = [
    'image/jpeg',
    'image/png',
    'image/webp'
  ];

  if (!allowed.includes(file.type)) {
    e.target.value = '';

    showProductMessage(
      'Only JPG, PNG and WEBP images are allowed.',
      'error'
    );

    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    e.target.value = '';

    showProductMessage(
      'Image size must be less than 5 MB.',
      'error'
    );

    return;
  }

  previewUrl = URL.createObjectURL(file);

  $('#newProductImage').src = previewUrl;

  $('#newImageBox').hidden = false;

  showProductMessage(
    'New image selected.',
    'info'
  );
};

// ADD / UPDATE PRODUCT

$('#productForm').onsubmit = async e => {
  e.preventDefault();

  if (savingProduct) return;

  const form = e.currentTarget;
  const editId = form.dataset.editId;
  const submit = $('#productSubmitBtn');

  const data = new FormData(form);

  const name = String(data.get('name') || '').trim();
  const description = String(data.get('description') || '').trim();

  if (!name || !description) {
    showProductMessage(
      'Please enter product name and description.',
      'error'
    );

    return;
  }

  const image = form.elements.image.files[0];

  if (!image) {
    data.delete('image');
  }

  data.set('name', name);
  data.set('description', description);

  try {
    savingProduct = true;

    submit.disabled = true;
    $('#cancelEditBtn').disabled = true;

    submit.textContent = editId
      ? 'Saving changes...'
      : 'Adding product...';

    Array.from(form.elements).forEach(el => {
      el.disabled = true;
    });

    await api(
      editId
        ? `/api/admin/products/${editId}`
        : '/api/admin/products',
      {
        method: editId ? 'PUT' : 'POST',
        body: data
      }
    );

    resetProductForm();

    showProductMessage(
      editId
        ? 'Product updated successfully.'
        : 'Product added successfully.',
      'success'
    );

    try {
      await loadProducts();
    } catch {
      showProductMessage(
        'Product saved. Refresh the page to update the catalogue.',
        'info'
      );
    }

  } catch (err) {
    showProductMessage(err.message, 'error');

  } finally {
    savingProduct = false;

    Array.from(form.elements).forEach(el => {
      el.disabled = false;
    });

    submit.textContent = form.dataset.editId
      ? 'Save Changes'
      : '+ Add product';
  }
};

// PRODUCT MESSAGES

function showProductMessage(message, type = 'info') {
  const box = $('#productMsg');

  box.textContent = message;
  box.className = `notice notice-${type}`;
}

// DASHBOARD TABS

document.querySelectorAll('[data-tab]').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(x => {
      x.classList.toggle('active', x === b);
    });

    $('#ordersTab').hidden =
      b.dataset.tab !== 'orders';

    $('#productsTab').hidden =
      b.dataset.tab !== 'products';
  };
});

// SECURITY HELPERS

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
  const fallback = '/uploads/diacare-front.jpeg';

  try {
    const url = new URL(
      value || fallback,
      window.location.origin
    );

    return ['http:', 'https:'].includes(url.protocol)
      ? url.href
      : fallback;

  } catch {
    return fallback;
  }
}

// LOGOUT

$('#adminLogoutBtn')?.addEventListener('click', async () => {
  const button = $('#adminLogoutBtn');

  button.disabled = true;
  button.textContent = 'Logging out...';

  try {
    await api('/api/auth/logout', {
      method: 'POST'
    });

    window.location.href = '/login?role=admin';

  } catch (error) {
    button.disabled = false;
    button.textContent = 'Logout';

    alert(error.message);
  }
});

// FOOTER YEAR

$('#adminYear').textContent = new Date().getFullYear();

// START DASHBOARD

boot().catch(err => {
  $('#loginMsg').textContent = err.message;
});
