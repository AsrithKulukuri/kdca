# KDCA Platform (Khammam District Cricket Association)

Next.js application for Khammam District Cricket Association supporting player membership registrations, summer elite training camps, ground slot bookings, payments, and the administrative portal.

---

## Architecture
- **Framework**: Next.js 16 (App Router)
- **Database**: Supabase PostgreSQL (see `schema.sql`)
- **Storage**: Supabase Storage (`player-docs`, `camp-docs`, `qr-codes`)
- **Security**: AES-256-CBC server-side Aadhaar encryption and signed HTTP-only tokens
- **Integrations**: Razorpay Payments & Webhooks, Nodemailer SMTP Mailer, QR Check-In

---

## Local Development

```bash
# Install dependencies
npm install

# Configure environment variables (copy .env.example to .env.local and fill values)
npm run dev
```

For production builds:

```bash
npm run build
npm run start
```

Deploy via Vercel or your preferred Node.js hosting provider with environment variables configured in the hosting dashboard (never commit secrets, server IPs, or SSH credentials).

---

## Setup Checklist
- Apply database tables and policies from `schema.sql` in Supabase.
- Configure private Supabase Storage buckets (`player-docs`, `camp-docs`, `qr-codes`).
- Set `ENCRYPTION_KEY` (64-character hex string) and Razorpay/SMTP/Supabase environment variables in `.env.local` or your deployment provider.
- Verify Razorpay webhook endpoint (`/api/payment/webhook`) and SMTP delivery credentials.
