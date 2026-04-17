const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// DB connection
const pool = new Pool({
  user: 'pos_user',
  host: 'localhost',
  database: 'pos_db',
  password: 'admin123',
  port: 5432,
});

// TEST ROUTE
app.get('/', (req, res) => {
  res.send('POS API Running ✅');
});


// GET PRODUCTS
app.get('/products', async (req, res) => {
  const result = await pool.query('SELECT * FROM products');

  const formatted = result.rows.map(p => ({
    ...p,
    price: Number(p.price),   // 🔥 FIX HERE
    stock: Number(p.stock)    // (optional but good)
  }));

  res.json(formatted);
});

app.get('/test-db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json(result.rows);
  } catch (err) {
    console.error("DB ERROR 👉", err.message); // 👈 ADD THIS
    res.status(500).send(err.message); // 👈 SHOW REAL ERROR
  }
});

// ADD PRODUCT
app.post('/products', async (req, res) => {
  const { name, price, stock } = req.body;
  const result = await pool.query(
    'INSERT INTO products(name, price, stock) VALUES($1,$2,$3) RETURNING *',
    [name, price, stock]
  );
  res.json(result.rows[0]);
});

// CREATE ORDER
app.post('/orders', async (req, res) => {
  const { items } = req.body;

  let total = 0;
  items.forEach(i => {
    total += Number(i.price) * Number(i.quantity);
  });

  const order = await pool.query(
    'INSERT INTO orders(total) VALUES($1) RETURNING *',
    [total]
  );

  const orderId = order.rows[0].id;

  for (let item of items) {
    await pool.query(
      'INSERT INTO order_items(order_id, product_id, quantity, price) VALUES($1,$2,$3,$4)',
      [orderId, item.product_id, item.quantity, item.price]
    );

    // reduce stock
    await pool.query(
      'UPDATE products SET stock = stock - $1 WHERE id = $2',
      [item.quantity, item.product_id]
    );
  }

  res.json({ message: 'Order created' });
});

// TOP 5 ORDERS
app.get('/top-orders', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, total, created_at
      FROM orders
      ORDER BY created_at DESC
      LIMIT 5
    `);

    res.json(result.rows.map(o => ({
      ...o,
      total: Number(o.total)
    })));

  } catch (err) {
    console.error(err);
    res.status(500).send("Error fetching top orders");
  }
});

// GET ALL ORDERS
app.get('/orders', async (req, res) => {
  const result = await pool.query('SELECT * FROM orders ORDER BY id DESC');
  res.json(result.rows);
});

// GET ORDER DETAILS
app.get('/orders/:id', async (req, res) => {
  const orderId = req.params.id;

  const items = await pool.query(`
    SELECT oi.*, p.name
    FROM order_items oi
    JOIN products p ON oi.product_id = p.id
    WHERE oi.order_id = $1
  `, [orderId]);

  res.json(items.rows);
});

app.listen(3000, () => {
  console.log('Server running on http://localhost:3000 🚀');
});

// DASHBOARD STATS
app.get('/dashboard/stats', async (req, res) => {
  try {
    const totalOrders = await pool.query('SELECT COUNT(*) FROM orders');
    const revenue = await pool.query('SELECT COALESCE(SUM(total),0) FROM orders');

    res.json({
      total_orders: Number(totalOrders.rows[0].count),
      revenue: Number(revenue.rows[0].coalesce)
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Dashboard error");
  }
});