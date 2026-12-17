# PixelMart – Digital Product Marketplace

A full-stack digital product marketplace REST API built with **Node.js, Express.js, MongoDB, Better Auth, and SSLCommerz**.

PixelMart allows users to explore and purchase digital products, sellers to manage their products and earnings, and administrators to moderate the marketplace.

## 🔗 Project Links

- **Server Repository:** https://github.com/TunazzinaEmma2002/pixelmart-server
- **Client Repository:** https://github.com/TunazzinaEmma2002/pixelmart-client
- **Live Server:** Add your deployed server URL
- **Live Client:** Add your deployed frontend URL

## 🚀 Features

### 👤 Authentication & Authorization
- Better Auth integration with JWT authentication
- Email/password and Google authentication support
- Role-based access control
- Three user roles: Buyer, Seller, and Admin
- Protected API routes
- Database-based user role verification
- Blocked account protection

### 🛍️ Public Marketplace
- Browse approved digital products
- Search products by keyword
- Filter by category, price, rating, and file type
- Sort by price, popularity, and newest products
- Server-side pagination
- Featured, trending, and recently added products
- Product details and related products
- Product comparison
- Public seller information
- Product reviews and rating distribution

### 🧑‍💻 Seller Dashboard
- Seller product management
- Create, update, and delete products
- Manage product approval status
- Upload digital product files
- View product sales and earnings
- Seller overview and analytics
- Monthly sales statistics
- View customer reviews
- Product ownership verification

### 🛒 Buyer Features
- Digital product checkout
- SSLCommerz payment integration
- Purchase history
- Secure digital product downloads
- Product reviews and ratings
- Wishlist management

### 🛡️ Admin Dashboard
- User management
- Seller application management
- Product moderation
- Product approval and rejection
- Category management
- Order and payment monitoring
- Review moderation
- Marketplace statistics and analytics

### 🤖 AI Recommendations
- Gemini AI integration
- Personalized digital product recommendations
- Backend-powered AI recommendation API

### 🔒 Security
- JWT signature verification using Better Auth JWKS
- Role-based authorization middleware
- Seller product ownership validation
- Zod request validation
- Secure private file storage using MongoDB GridFS
- Protected product download access
- Server-side payment verification
- Duplicate payment completion protection
- Helmet security headers
- Configurable CORS
- Centralized error handling
- MongoDB indexes for improved performance

## 🧰 Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | REST API framework |
| MongoDB | Database |
| MongoDB GridFS | Digital file storage |
| Better Auth | Authentication |
| JOSE | JWT verification |
| Zod | Request validation |
| SSLCommerz | Payment gateway |
| Google Gemini AI | AI recommendations |
| Helmet | Security headers |

## 📁 Project Structure

```text
pixelmart-server/
├── src/
│   ├── config/
│   │   ├── db.js
│   │   ├── env.js
│   │   └── indexes.js
│   ├── middleware/
│   │   └── auth.js
│   ├── modules/
│   │   ├── admin/
│   │   ├── ai/
│   │   ├── categories/
│   │   ├── dashboard/
│   │   ├── files/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── products/
│   │   ├── reviews/
│   │   ├── seller/
│   │   ├── sellers/
│   │   ├── users/
│   │   └── wishlist/
│   ├── services/
│   ├── utils/
│   ├── app.js
│   ├── routes.js
│   └── server.js
├── scripts/
├── api/
├── tests/
├── .env.example
├── package.json
├── vercel.json
└── README.md
```

## ⚙️ Installation

### 1. Clone the repository

```bash
git clone https://github.com/TunazzinaEmma2002/pixelmart-server.git
```

### 2. Navigate to the project

```bash
cd pixelmart-server
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the root directory.

```env
PORT=5000

MONGODB_URI=your_mongodb_connection_string
MONGODB_DB=pixelmart

CLIENT_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
SERVER_URL=http://localhost:5000

JWT_SECRET=your_secure_jwt_secret

SSLCOMMERZ_STORE_ID=your_store_id
SSLCOMMERZ_STORE_PASSWORD=your_store_password
SSLCOMMERZ_IS_LIVE=false

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_configured_gemini_model

COMMISSION_RATE=10
```

**Important:** Never commit your `.env` file or expose secret keys in public repositories.

### 5. Start the development server

```bash
npm run dev
```

### 6. Run the production server

```bash
npm start
```

## 🧪 Testing

Run the available automated tests:

```bash
npm test
```

## 🌐 API Overview

| Endpoint | Description |
|---|---|
| `/categories` | Public category listing |
| `/products` | Product exploration, search, and filtering |
| `/products/featured` | Featured products |
| `/products/trending` | Trending products |
| `/products/recent` | Recently added products |
| `/products/compare` | Product comparison