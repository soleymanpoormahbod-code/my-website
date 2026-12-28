const $ = (selector) => document.querySelector(selector);

let products = [];
let cart = JSON.parse(localStorage.getItem("adamak-cart") || "[]");
let selectedCategory = "همه";

const money = (value) =>
  new Intl.NumberFormat("fa-IR").format(value) + " تومان";

function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.classList.add("show");
  setTimeout(() => box.classList.remove("show"), 2500);
}

function saveCart() {
  localStorage.setItem("adamak-cart", JSON.stringify(cart));
  renderCart();
}

async function loadProducts() {
  try {
    const response = await fetch("/api/products");
    if (!response.ok) throw new Error();
    products = await response.json();
    renderProducts();
  } catch {
    $("#productGrid").innerHTML =
      "<p>دریافت محصولات ناموفق بود. لطفاً دوباره تلاش کن.</p>";
  }
}

function renderProducts() {
  const search = $("#searchInput").value.trim().toLowerCase();

  const filtered = products.filter(product => {
    const matchesCategory =
      selectedCategory === "همه" ||
      product.category === selectedCategory;

    const matchesSearch =
      product.name.toLowerCase().includes(search) ||
      product.category.toLowerCase().includes(search);

    return matchesCategory && matchesSearch;
  });

  $("#productCount").textContent =
    new Intl.NumberFormat("fa-IR").format(filtered.length) + " محصول";

  if (!filtered.length) {
    $("#productGrid").innerHTML = "<p>محصولی پیدا نشد.</p>";
    return;
  }

  $("#productGrid").innerHTML = filtered.map(product => `
    <article class="product-card">
      <img src="${escapeHtml(product.image || "")}"
           alt="${escapeHtml(product.name)}"
           onerror="this.style.display='none'">
      <div class="product-category">${escapeHtml(product.category)}</div>
      <h3>${escapeHtml(product.name)}</h3>
      <div class="product-price">${money(product.price)}</div>
      <button class="add-button"
        data-add="${product.id}"
        ${product.stock < 1 ? "disabled" : ""}>
        ${product.stock < 1 ? "ناموجود" : "افزودن به سبد"}
      </button>
    </article>
  `).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function addToCart(id) {
  const product = products.find(p => p.id === id);
  if (!product || product.stock < 1) return;

  const item = cart.find(p => p.id === id);

  if (item) {
    if (item.quantity >= product.stock) {
      return toast("بیشتر از موجودی انبار نمی‌توانی انتخاب کنی.");
    }
    item.quantity++;
  } else {
    cart.push({ id, quantity: 1 });
  }

  saveCart();
  toast("به سبد خرید اضافه شد.");
}

function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  $("#cartCount").textContent = new Intl.NumberFormat("fa-IR").format(count);

  const items = cart.map(item => {
    const product = products.find(p => p.id === item.id);
    return product ? { ...product, quantity: item.quantity } : null;
  }).filter(Boolean);

  $("#cartItems").innerHTML = items.length
    ? items.map(item => `
      <div class="cart-item">
        <img src="${escapeHtml(item.image || "")}" alt="">
        <div class="cart-item-info">
          <strong>${escapeHtml(item.name)}</strong>
          <div>${money(item.price)}</div>
          <div class="quantity-controls">
            <button data-plus="${item.id}">+</button>
            <span>${new Intl.NumberFormat("fa-IR").format(item.quantity)}</span>
            <button data-minus="${item.id}">−</button>
          </div>
        </div>
      </div>
    `).join("")
    : "<p class='muted'>سبد خریدت خالی است.</p>";

  const total = items.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );

  $("#cartTotal").textContent = money(total);
  $("#checkoutButton").disabled = items.length === 0;
}

function changeQuantity(id, amount) {
  const item = cart.find(p => p.id === id);
  const product = products.find(p => p.id === id);
  if (!item || !product) return;

  item.quantity += amount;

  if (item.quantity <= 0) {
    cart = cart.filter(p => p.id !== id);
  } else if (item.quantity > product.stock) {
    item.quantity = product.stock;
    toast("موجودی کافی نیست.");
  }

  saveCart();
}

$("#productGrid").addEventListener("click", event => {
  const button = event.target.closest("[data-add]");
  if (button) addToCart(Number(button.dataset.add));
});

$("#cartItems").addEventListener("click", event => {
  const plus = event.target.closest("[data-plus]");
  const minus = event.target.closest("[data-minus]");

  if (plus) changeQuantity(Number(plus.dataset.plus), 1);
  if (minus) changeQuantity(Number(minus.dataset.minus), -1);
});

document.querySelectorAll(".filter").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach(b =>
      b.classList.remove("active")
    );
    button.classList.add("active");
    selectedCategory = button.dataset.category;
    renderProducts();
  });
});

document.querySelectorAll(".nav [data-category]").forEach(link => {
  link.addEventListener("click", () => {
    selectedCategory = link.dataset.category;
    document.querySelectorAll(".filter").forEach(b => {
      b.classList.toggle(
        "active",
        b.dataset.category === selectedCategory
      );
    });
    renderProducts();
  });
});

$("#searchInput").addEventListener("input", renderProducts);
$("#searchButton").addEventListener("click", renderProducts);

function openCart() {
  $("#cartPanel").classList.add("open");
  $("#cartOverlay").classList.add("show");
}

function closeCart() {
  $("#cartPanel").classList.remove("open");
  $("#cartOverlay").classList.remove("show");
}

$("#openCart").addEventListener("click", openCart);
$("#closeCart").addEventListener("click", closeCart);
$("#cartOverlay").addEventListener("click", closeCart);

$("#checkoutButton").addEventListener("click", () => {
  if (!cart.length) return;
  closeCart();
  $("#checkoutModal").classList.add("show");
});

$("#closeCheckout").addEventListener("click", () => {
  $("#checkoutModal").classList.remove("show");
});

$("#checkoutForm").addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const button = form.querySelector("button[type=submit]");
  const data = new FormData(form);

  const payload = {
    customer: data.get("customer"),
    phone: data.get("phone"),
    address: data.get("address"),
    items: cart.map(item => ({
      id: item.id,
      quantity: item.quantity
    }))
  };

  button.disabled = true;
  button.textContent = "در حال ثبت سفارش...";

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "ثبت سفارش ناموفق بود.");

    cart = [];
    saveCart();
    form.reset();
    $("#checkoutModal").classList.remove("show");
    toast("سفارش با شماره " + result.orderId + " ثبت شد.");
    await loadProducts();
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "تأیید و ثبت سفارش";
  }
});

loadProducts();
renderCart();
