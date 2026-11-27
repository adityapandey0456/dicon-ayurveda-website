
const API = "";
const $ = (selector) => document.querySelector(selector);

let products = [];
let selectedProduct = null;
let orderQuantity = 1;

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const escapeHTML = (value = "") =>
  String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

async function api(url, options = {}) {
  const response = await fetch(API + url, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Request failed");
  }

  return data;
}

function productImage(product) {
  return product.image || product.image_url || product.imageUrl || "";
}

function renderProducts() {
  const grid = $("#storeProductGrid");
  if (!grid) return;

  if (!products.length) {
    grid.innerHTML = `
      <div class="empty-products">
        <p>अभी कोई product उपलब्ध नहीं है।</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = products.map((product) => {
    const image = productImage(product);
    const price = Number(product.price || 0);
    const comparePrice = Number(product.compare_price || product.comparePrice || 0);

    return `
      <article class="store-product-card">
        <div class="store-product-image">
          ${
            image
              ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(product.name)}" loading="lazy">`
              : `<div class="product-no-image">DICON AYURVEDA</div>`
          }
        </div>

        <div class="store-product-copy">
          <h3>${escapeHTML(product.name || "Ayurvedic Product")}</h3>
          <p>${escapeHTML(product.description || "")}</p>

          <div class="store-product-price">
            <strong>${product.price == null ? "Price on enquiry" : money(price)}</strong>
            ${
              product.price != null && comparePrice > price
                ? `<del>${money(comparePrice)}</del>`
                : ""
            }
          </div>

          <button
            class="product-order-btn"
            type="button"
            data-order-product="${escapeHTML(product.id)}">
            Enquire / Order
          </button>
        </div>
      </article>
    `;
  }).join("");
}

async function loadProducts() {
  const grid = $("#storeProductGrid");

  if (grid) {
    grid.innerHTML = "<p>Products load हो रहे हैं...</p>";
  }

  try {
    const result = await api("/api/products");
    products = Array.isArray(result)
      ? result
      : result.products || [];

    renderProducts();
  } catch (error) {
    console.error("Products loading error:", error);

    if (grid) {
      grid.innerHTML = `
        <p>Products load नहीं हो पाए। कृपया page refresh करें।</p>
      `;
    }
  }
}

function openOrderModal(product) {
  if (!product) return;

  selectedProduct = product;
  orderQuantity = 1;

  const modal = $("#orderModal");
  const productId = $("#orderProductId");
  const quantity = $("#orderQuantity");
  const productName = $("#orderProductName");

  if (productId) productId.value = product.id;
  if (quantity) quantity.value = "1";
  if (productName) productName.textContent = product.name;

  if (modal) {
    modal.classList.add("active");
    modal.style.display = "flex";
  }
}

function closeModal(modal) {
  if (!modal) return;
  modal.classList.remove("active");
  modal.style.display = "";
}

function setupProductOrders() {
  const grid = $("#storeProductGrid");
  if (!grid) return;

  grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-order-product]");
    if (!button) return;

    const product = products.find(
      (item) => String(item.id) === String(button.dataset.orderProduct)
    );

    if (product) openOrderModal(product);
  });
}

function setupModal() {
  document.querySelectorAll("[data-close]").forEach((button) => {
    button.addEventListener("click", () => {
      closeModal(button.closest(".modal"));
      closeModal($("#orderModal"));
    });
  });

  document.querySelectorAll(".modal").forEach((modal) => {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal(modal);
    });
  });

  const minus = $("#qtyMinus");
  const plus = $("#qtyPlus");
  const quantity = $("#orderQuantity");

  if (minus && quantity) {
    minus.addEventListener("click", () => {
      orderQuantity = Math.max(1, orderQuantity - 1);
      quantity.value = String(orderQuantity);
    });
  }

  if (plus && quantity) {
    plus.addEventListener("click", () => {
      orderQuantity += 1;
      quantity.value = String(orderQuantity);
    });
  }

  if (quantity) {
    quantity.addEventListener("change", () => {
      orderQuantity = Math.max(1, Number(quantity.value) || 1);
      quantity.value = String(orderQuantity);
    });
  }
}

function setupOrderForm() {
  const form = $("#orderForm");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitButton = form.querySelector('[type="submit"]');
    const originalText = submitButton?.textContent;

    try {
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());

      payload.productId =
        payload.productId || selectedProduct?.id;

      payload.quantity = Math.max(
        1,
        Number(payload.quantity || orderQuantity || 1)
      );

      if (!payload.productId) {
        throw new Error("कृपया पहले product select करें।");
      }

      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Submitting...";
      }

      await api("/api/orders", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      alert("आपका order request सफलतापूर्वक भेज दिया गया है।");
      form.reset();
      closeModal($("#orderModal"));
    } catch (error) {
      alert(error.message || "Order submit नहीं हो पाया।");
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = originalText || "Submit Order";
      }
    }
  });
}

function setupMobileMenu() {
  const menuButton = $("#menuBtn");
  const nav = $("#navLinks");

  if (menuButton && nav) {
    menuButton.addEventListener("click", () => {
      nav.classList.toggle("active");
    });
  }
}

function setupFooterYear() {
  const year = $("#currentYear");
  if (year) year.textContent = new Date().getFullYear();
}

document.addEventListener("DOMContentLoaded", () => {
  setupProductOrders();
  setupModal();
  setupOrderForm();
  setupMobileMenu();
  setupFooterYear();
  loadProducts();
});
