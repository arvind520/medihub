# MediHelp

A PWA connecting patients in hospitals with paid helpers.

## Stack

- **Frontend:** React + Vite + Tailwind CSS
- **Backend:** Node.js + Express + MongoDB
- **Authentication:** MediHelp email/password accounts with JWT sessions
- **Realtime:** Socket.IO
- **Payments:** Razorpay

## Local setup

### Prerequisites

- Node.js 20+
- MongoDB (local or Atlas)

### Install dependencies

```powershell
npm --prefix client install
npm --prefix server install
```

### Configure the backend

Copy `server/.env.example` to `server/.env`, then set `MONGODB_URI` and a private
`JWT_SECRET` containing at least 32 characters. To generate a random secret in
PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keep `.env` files private and never commit real credentials. Razorpay settings
are only needed to exercise payment flows. `CLIENT_URL` defaults to
`http://localhost:5173`.

### Start the app

Run each command in its own terminal:

```powershell
npm --prefix server run dev
npm --prefix client run dev
```

- Frontend: http://localhost:5173
- Backend health: http://localhost:5000/api/health

No Clerk account or ngrok tunnel is required. Signup creates a MediHelp user
directly; login issues an application JWT. Razorpay checkout is verified by the
backend API, so the current payment flow does not require an inbound webhook.
Email verification and password reset are not configured in this local
email/password flow.

### Existing Clerk database

On startup, the server migrates legacy `clerkId` values to `accountId` while
preserving their string values so existing event and review references remain
valid. Active legacy events are also assigned a meeting code and timer fields.
Take a database backup before connecting this version to an existing database.
Legacy accounts do not have MediHelp password hashes and cannot sign in with
their old Clerk credentials; they need a separate verified password recovery
process before they can use email/password login.

Cancellation penalties are recorded in event details and helper penalty
balances; this does not automatically debit a helper's bank/UPI account. The
current payment setup also does not provide Razorpay Route payouts/escrow.

Patients can attach up to five supporting PDF, DOCX, or image files (8 MB
each) and record one voice message (up to two minutes / 6 MB) for a request.
Media is stored privately in MongoDB GridFS. Approved helpers can listen to
the voice message on open jobs; only the assigned helper can access supporting
documents after the patient start code is verified. Request media is deleted
from GridFS when the event is completed or cancelled.

## Tests

See [TEST_CASES.md](./TEST_CASES.md) for signup/login, role onboarding, KYC,
booking, payment, event media, helper lifecycle, reviews, realtime updates, and admin
acceptance scenarios.
