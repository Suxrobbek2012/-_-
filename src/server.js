require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, 'public')));

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const MONGODB_URI = process.env.MONGODB_URI || '';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, minlength: 6 },
}, { timestamps: true });

userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function(candidate) {
  return bcrypt.compare(candidate, this.password);
};

const cartItemSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  productName: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true, min: 1, default: 1 },
  imageUrl: { type: String, default: '' },
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const CartItem = mongoose.model('CartItem', cartItemSchema);

const memoryUsers = [];
const memoryCartItems = [];

let useMongo = false;

async function connectToDatabase() {
  if (!MONGODB_URI) {
    console.warn('MONGODB_URI is not set. Using in-memory storage for this session.');
    return;
  }

  try {
    await mongoose.connect(MONGODB_URI);
    useMongo = true;
    console.log('MongoDB connected successfully.');
  } catch (error) {
    console.warn('MongoDB connection failed, falling back to in-memory storage:', error.message);
  }
}

function createToken(user) {
  return jwt.sign({ id: user._id || user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) return res.status(401).json({ message: 'Token required' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

async function findUserByEmail(email) {
  if (useMongo) return User.findOne({ email });
  return memoryUsers.find((item) => item.email === email) || null;
}

async function createUserRecord(data) {
  if (useMongo) return User.create(data);
  const hashedPassword = await bcrypt.hash(data.password, 10);
  const user = { id: String(memoryUsers.length + 1), ...data, password: hashedPassword, createdAt: new Date().toISOString() };
  memoryUsers.push(user);
  return user;
}

async function findUserById(id) {
  if (useMongo) return User.findById(id);
  return memoryUsers.find((item) => item.id === id) || null;
}

async function getCartItemsForUser(userId) {
  if (useMongo) return CartItem.find({ user: userId }).sort({ createdAt: -1 });
  return memoryCartItems.filter((item) => item.user === userId);
}

async function addCartItemForUser(userId, item) {
  if (useMongo) return CartItem.create({ user: userId, ...item });

  const newItem = {
    id: String(memoryCartItems.length + 1),
    user: userId,
    ...item,
    createdAt: new Date().toISOString(),
  };
  memoryCartItems.push(newItem);
  return newItem;
}

async function updateCartItemById(itemId, updates) {
  if (useMongo) return CartItem.findByIdAndUpdate(itemId, updates, { new: true });

  const item = memoryCartItems.find((entry) => entry.id === itemId);
  if (!item) return null;
  Object.assign(item, updates);
  return item;
}

async function deleteCartItemById(itemId) {
  if (useMongo) return CartItem.findByIdAndDelete(itemId);

  const index = memoryCartItems.findIndex((entry) => entry.id === itemId);
  if (index === -1) return null;
  const removed = memoryCartItems[index];
  memoryCartItems.splice(index, 1);
  return removed;
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Backend is running' });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }

    const existing = await findUserByEmail(email);
    if (existing) return res.status(409).json({ message: 'Email already registered' });

    const user = await createUserRecord({ name, email, password });
    const token = createToken(user);

    res.status(201).json({ token, user: { id: user._id || user.id, name: user.name, email: user.email } });
  } catch (error) {
    res.status(500).json({ message: 'Registration failed', error: error.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const user = await findUserByEmail(email);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const valid = useMongo ? await user.comparePassword(password) : await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ message: 'Invalid password' });

    const token = createToken(user);

    res.json({ token, user: { id: user._id || user.id, name: user.name, email: user.email } });
  } catch (error) {
    res.status(500).json({ message: 'Login failed', error: error.message });
  }
});

app.get('/api/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await findUserById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    res.json({ user: { id: user._id || user.id, name: user.name, email: user.email } });
  } catch (error) {
    res.status(500).json({ message: 'Could not fetch user profile', error: error.message });
  }
});

app.get('/api/cart', authMiddleware, async (req, res) => {
  try {
    const items = await getCartItemsForUser(req.user.id);
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: 'Could not fetch cart', error: error.message });
  }
});

app.post('/api/cart', authMiddleware, async (req, res) => {
  try {
    const { productName, price, quantity = 1, imageUrl = '' } = req.body;

    if (!productName || typeof price !== 'number') {
      return res.status(400).json({ message: 'productName and price are required' });
    }

    const item = await addCartItemForUser(req.user.id, { productName, price, quantity, imageUrl });
    res.status(201).json(item);
  } catch (error) {
    res.status(500).json({ message: 'Could not add cart item', error: error.message });
  }
});

app.put('/api/cart/:id', authMiddleware, async (req, res) => {
  try {
    const item = await updateCartItemById(req.params.id, { quantity: req.body.quantity });
    if (!item) return res.status(404).json({ message: 'Cart item not found' });
    res.json(item);
  } catch (error) {
    res.status(500).json({ message: 'Could not update cart item', error: error.message });
  }
});

app.delete('/api/cart/:id', authMiddleware, async (req, res) => {
  try {
    const item = await deleteCartItemById(req.params.id);
    if (!item) return res.status(404).json({ message: 'Cart item not found' });
    res.json({ message: 'Cart item removed', item });
  } catch (error) {
    res.status(500).json({ message: 'Could not delete cart item', error: error.message });
  }
});

connectToDatabase().catch(() => {});

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

module.exports = { app, connectToDatabase, User, CartItem };
