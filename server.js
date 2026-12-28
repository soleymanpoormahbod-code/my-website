require("dotenv").config();

const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");

const app = express();

const PORT = process.env.PORT || 3000;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "12345";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

if (!ADMIN_PASSWORD || !process.env.SESSION_SECRET) {
  throw new Error("ADMIN_PASSWORD و SESSION_SECRET باید تنظیم شوند.");
}

const dataDir = path.resolve("./data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(
  process.env.DATABASE_FILE || "./data/adamak.sqlite"
);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'جدید',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  price INTEGER NOT NULL,
  FOREIGN KEY(order_id) REFERENCES orders(id)
);
`);

const count = db.prepare(
  "SELECT COUNT(*) AS count FROM products"
).get().count;

if (count === 0) {
  const insert = db.prepare(`
    INSERT INTO products
    (name, category, price, stock, image, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insert.run(
    "هودی آدمک مشکی",
    "هودی",
    850000,
    20,
    "/images/hoodie-black.svg",
    "هودی مشکی با طراحی اختصاصی آدمک"
  );

  insert.run(
    "هودی آدمک کرم",
    "هودی",
    890000,
    15,
    "/images/hoodie-cream.svg",
    "هودی کرم آدمک استور"
  );

  insert.run(
    "تیشرت آدمک",
    "تیشرت",
    390000,
    30,
    "/images/tshirt.svg",
    "تیشرت اختصاصی آدمک"
  );

  insert.run(
    "دورس آدمک",
    "دورس",
    690000,
    12,
    "/images/sweatshirt.svg",
    "دورس راحت و اسپرت آدمک"
  );
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));

app.use(session({
  store: new SQLiteStore({
    db: "sessions.sqlite",
    dir: dataDir
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10
});

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  res.status(401).json({ error: "دسترسی غیرمجاز" });
}

function clean(value, max = 300) {
  return String(value || "").trim().slice(0, max);
}

app.get("/api/products", (req, res) => {
  const products = db.prepare(`
    SELECT * FROM products
    WHERE active = 1
    ORDER BY id DESC
  `).all();

  res.json(products);
});

app.post("/api/orders", (req, res) => {
  const customer = clean(req.body.customer, 100);
  const phone = clean(req.body.phone, 20);
  const address = clean(req.body.address, 1000);
  const items = req.body.items;

  if (!customer || !phone || !address ||
      !Array.isArray(items) || items.length === 0 ||
      items.length > 30) {
    return res.status(400).json({
      error: "اطلاعات سفارش کامل نیست."
    });
  }

  const createOrder = db.transaction(() => {
    let total = 0;
    const validItems = [];

    for (const item of items) {
      const id = Number(item.id);
      const quantity = Number(item.quantity);

      if (!Number.isInteger(id) ||
          !Number.isInteger(quantity) ||
          quantity < 1 || quantity > 20) {
        throw new Error("اطلاعات محصول نامعتبر است.");
      }

      const product = db.prepare(`
        SELECT * FROM products
        WHERE id = ? AND active = 1
      `).get(id);

      if (!product || product.stock < quantity) {
        throw new Error("موجودی محصول کافی نیست.");
      }

      total += product.price * quantity;
      validItems.push({ product, quantity });
    }

    const order = db.prepare(`
      INSERT INTO orders
      (customer, phone, address, total, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      customer,
      phone,
      address,
      total,
      "جدید",
      new Date().toISOString()
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items
      (order_id, product_id, product_name, quantity, price)
      VALUES (?, ?, ?, ?, ?)
    `);

    const updateStock = db.prepare(`
      UPDATE products SET stock = stock - ?
      WHERE id = ?
    `);

    for (const item of validItems) {
      insertItem.run(
        order.lastInsertRowid,
        item.product.id,
        item.product.name,
        item.quantity,
        item.product.price
      );

      updateStock.run(item.quantity, item.product.id);
    }

    return order.lastInsertRowid;
  });

  try {
    const orderId = createOrder();
    res.json({
      success: true,
      orderId,
      message: "سفارش شما ثبت شد."
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const username = clean(req.body.username, 100);
  const password = String(req.body.password || "");

  if (username !== ADMIN_USERNAME ||
      !(await bcrypt.compare(
        password,
        bcrypt.hashSync(ADMIN_PASSWORD, 12)
      ))) {
    return res.status(401).json({
      error: "نام کاربری یا رمز اشتباه است."
    });
  }

  req.session.admin = true;

  res.json({ success: true });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

app.get("/api/admin/orders", requireAdmin, (req, res) => {
  const orders = db.prepare(`
    SELECT * FROM orders
    ORDER BY id DESC
  `).all();

  const getItems = db.prepare(`
    SELECT * FROM order_items WHERE order_id = ?
  `);

  res.json(orders.map(order => ({
    ...order,
    items: getItems.all(order.id)
  })));
});

app.patch("/api/admin/orders/:id", requireAdmin, (req, res) => {
  const allowed = ["جدید", "در حال آماده‌سازی", "ارسال شد", "لغو شد"];
  const status = clean(req.body.status, 50);

  if (!allowed.includes(status)) {
    return res.status(400).json({ error: "وضعیت نامعتبر است." });
  }

  const result = db.prepare(`
    UPDATE orders SET status = ? WHERE id = ?
  `).run(status, Number(req.params.id));

  res.json({ success: result.changes > 0 });
});

app.post("/api/admin/products", requireAdmin, (req, res) => {
  const name = clean(req.body.name, 150);
  const category = clean(req.body.category, 80);
  const price = Number(req.body.price);
  const stock = Number(req.body.stock);
  const image = clean(req.body.image, 300);
  const description = clean(req.body.description, 1000);

  if (!name || !category ||
      !Number.isSafeInteger(price) || price < 0 ||
      !Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({
      error: "اطلاعات محصول نامعتبر است."
    });
  }

  const result = db.prepare(`
    INSERT INTO products
    (name, category, price, stock, image, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name, category, price, stock, image, description);

  res.json({ success: true, id: result.lastInsertRowid });
});

app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
  db.prepare(`
    UPDATE products SET active = 0 WHERE id = ?
  `).run(Number(req.params.id));

  res.json({ success: true });
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`ADAMAK STORE running on port ${PORT}`);
});
