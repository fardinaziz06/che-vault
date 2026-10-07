# pages/auth/

Controllers for the four Supabase Auth pages: **Sign In**, **Sign Up**, **Forgot Password**, and **Reset Password**. The database/profile side of the auth model is documented in `database/README.md`.

| Route | Controller | HTML shell | Purpose |
|---|---|---|---|
| `/login` | `LoginPage.js` | `/login/index.html` | Sign in and honor optional redirect/confirmation query parameters |
| `/signup` | `SignupPage.js` | `/signup/index.html` | Create an account and handle email-confirmation state |
| `/forgot-password` | `ForgotPasswordPage.js` | `/forgot-password/index.html` | Request a password-reset email without email enumeration |
| `/reset-password` | `ResetPasswordPage.js` | `/reset-password/index.html` | Complete the password reset after Supabase's recovery event |

## Structure

The four static shells live at the project root so a plain static server can resolve the public auth URLs without rewrite rules. Their controllers live together in `pages/auth/`. All four routes share `rootId: 'auth-app'` for client-side auth-page swaps.

## Shared UI

All four pages use `components/common/AuthForm.js` and `styles/pages/auth.css`.

## Where authentication is required

Public browsing remains intentional for the Homepage, Vault, Search, Students, Teachers, Alumni, and Gallery. Authentication is required for the user's Account page and for the protected Management Center. Academic-resource data itself is protected by Supabase RLS/Storage policies: anonymous and unclaimed users cannot read the academic resource set.

The protected model is:

```text
Anonymous / unclaimed account → no academic-resource access
Claimed student             → academic-resource read access
Admin / Super Admin         → academic-resource read + management
```

## Verification

The current source tree has syntax-checked auth controllers and the live Supabase configuration/schema is considered synchronized through the current migration set. A final browser pass should still exercise email confirmation and password recovery end-to-end before production deployment.
