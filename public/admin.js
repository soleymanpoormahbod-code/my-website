const admin$ = selector => document.querySelector(selector);

async function adminRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result.error || "خطایی رخ داد.");
  }

  return result;
}

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function toman(value) {
  return new Intl.NumberFormat("fa-IR").format(value) + " تومان";
}

function showDashboard() {
  admin$("#loginBox").hidden = true;
  admin$("#dashboard").hidden = false;
  loadDashboard();
}

admin$("#loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const form = new FormData(event.currentTarget);

  try {
    await adminRequest("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        username: form.get("username"),
        password: form.get("password")
      })
    });

    showDashboard();
  } catch (error) {
    admin$("#loginError").textContent = error.message;
  }
});

async function loadDashboard() {
  await Promise.all([
    loadOrders(),
    loadAdminProducts()
  ]);
}

async function loadOrders() {
  const container = admin$("#ordersList");
  container.textContent = "در حال دریافت سفارش‌ها...";

  try {
    const orders = await adminRequest("/api/admin/orders");

    admin$("#orderCount").textContent =
      new Intl.NumberFormat("fa-IR").format(orders.length);

    if (!orders.length) {
      container.textContent = "هنوز سفارشی ثبت نشده است.";
      return;
    }

    container.innerHTML = orders.map(order => {
      const date = new Date(order.created_at);
      const dateText = date.toLocaleDateString("fa-IR");
      const timeText = date.toLocaleTimeString("fa-IR", {
        hour: "2-digit",
        minute: "2-digit"
      });

      const items = order.items.map(item => `
        <li>
          ${safeText(item.product_name)}
          — تعداد: ${new Intl.NumberFormat("fa-IR").format(item.quantity)}
          — ${toman(item.price)}
        </li>
      `).join("");

      return `
        <article class="order-card">
          <div class="order-top">
            <strong>سفارش شماره ${order.id}</strong>
            <span>${safeText(dateText)} - ${safeText(timeText)}</span>
          </div>

          <p><b>مشتری:</b> ${safeText(order.customer)}</p>
          <p><b>تلفن:</b> ${safeText(order.phone)}</p>
          <p><b>آدرس:</b> ${safeText(order.address)}</p>
          <p><b>اقلام سفارش:</b></p>
          <ul>${items}</ul>
          <p><b>مبلغ کل:</b> ${toman(order.total)}</p>

          <label>وضعیت سفارش</label>
          <select data-status="${order.id}">
            ${["جدید", "در حال آماده‌سازی", "ارسال شد", "لغو شد"]
              .map(status => `
                <option value="${status}"
                  ${order.status === status ? "selected" : ""}>
                  ${status}
                </option>
              `).join("")}
          </select>
          <button class="save-status" data-save="${order.id}">
            ذخیره وضعیت
          </button>
        </article>
      `;
    }).join("");

  } catch (error) {
    container.textContent = error.message;
  }
}

admin$("#ordersList").addEventListener("click", async event => {
  const button = event.target.closest("[data-save]");
  if (!button) return;

  const id = button.dataset.save;
  const select = admin$(`[data-status="${id}"]`);

  try {
    await adminRequest(`/api/admin/orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: select.value })
    });

    alert("وضعیت سفارش ذخیره شد.");
  } catch (error) {
    alert(error.message);
  }
});

admin$("#productForm").addEventListener("submit", async event => {
  event.preventDefault();

  const form = new FormData(event.currentTarget);

  const product = {
    name: form.get("name"),
    category: form.get("category"),
    price: Number(form.get("price")),
    stock: Number(form.get("stock")),
    image: form.get("image"),
    description: form.get("description")
  };

  try {
    await adminRequest("/api/admin/products", {
      method: "POST",
      body: JSON.stringify(product)
    });

    admin$("#productMessage").textContent =
      "محصول با موفقیت ثبت شد.";

    event.currentTarget.reset();
    loadAdminProducts();
  } catch (error) {
    admin$("#productMessage").textContent = error.message;
  }
});

async function loadAdminProducts() {
  const container = admin$("#adminProducts");

  try {
    const products = await adminRequest("/api/products");

    admin$("#adminProductCount").textContent =
      new Intl.NumberFormat("fa-IR").format(products.length);

    container.innerHTML = products.map(product => `
      <div class="admin-product">
        <div>
          <strong>${safeText(product.name)}</strong>
          <div class="muted">
            ${toman(product.price)} | موجودی:
            ${new Intl.NumberFormat("fa-IR").format(product.stock)}
          </div>
        </div>
        <button class="delete-product" data-delete="${product.id}">
          غیرفعال‌کردن
        </button>
      </div>
    `).join("") || "محصولی وجود ندارد.";

  } catch (error) {
    container.textContent = error.message;
  }
}

admin$("#adminProducts").addEventListener("click", async event => {
  const button = event.target.closest("[data-delete]");
  if (!button) return;

  if (!confirm("این محصول از فروشگاه مخفی شود؟")) return;

  try {
    await adminRequest(`/api/admin/products/${button.dataset.delete}`, {
      method: "DELETE"
    });

    loadAdminProducts();
  } catch (error) {
    alert(error.message);
  }
});

admin$("#logoutButton").addEventListener("click", async () => {
  try {
    await adminRequest("/api/admin/logout", { method: "POST" });
  } finally {
    location.reload();
  }
});
