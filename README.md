# Render + MongoDB + Backend

This project provides a ready-to-use backend with:
- JWT login and register
- authenticated cart add/update/delete
- MongoDB persistence on Render
- local in-memory fallback for quick testing

## Run locally

1. Copy .env.example to .env
2. Fill in your MongoDB URI and JWT secret
3. Install dependencies
   npm install
4. Start the server
   npm start

## API

- GET /api/health
- POST /api/auth/register
- POST /api/auth/login
- GET /api/auth/me
- GET /api/cart
- POST /api/cart
- PUT /api/cart/:id
- DELETE /api/cart/:id

## Render deploy

- Set environment variables in Render:
  - MONGODB_URI
  - JWT_SECRET
  - PORT=10000 (Render will provide its own)
- Start command: npm start
