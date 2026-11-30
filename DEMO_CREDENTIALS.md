# RUPANTARA – Hackathon Demonstration Credentials

> **Note:** Keep this document separate from the public user interface. All user sign-ins use the single unified `/login` page. Roles are verified strictly on the server and automatically route to the matching dashboard.

## Unified Login Page (`/login`)

| Role | Email / Username | Password | Redirect Target |
| :--- | :--- | :--- | :--- |
| **Customer (Buyer)** | `buyer@rupantara.in` | `RupantaraBuyer#2026` | `/dashboard/buyer` |
| **Artisan (Saura Master Studio)** | `artisan@rupantara.in` | `RupantaraArtisan#2026` | `/dashboard/artisan` |
| **Administrator** | `admin@rupantara.in` | `RupantaraAdmin#2026` | `/dashboard/admin` |

## Additional Pre-Provisioned Demo Artisan Accounts

| Artisan Name | Craft | Email | Password |
| :--- | :--- | :--- | :--- |
| Kalinga Clay Collective (Demo) | Terracotta Craft | `terracotta@rupantara.in` | `RupantaraArtisan#2026` |
| Raghurajpur Chitrakar Studio (Demo) | Pattachitra | `pattachitra@rupantara.in` | `RupantaraArtisan#2026` |

## Firebase Google Sign-In
- Users may also click **Continue with Google** on `/login` to authenticate via Firebase Authentication (`signInWithPopup`).
- The workspace owner account (`tamannakalia745@gmail.com`) is automatically recognized as an `ADMIN` in Firestore rules when signed in with verified Google credentials.

## Overriding Demo Passwords in Deployment
Set `RUPANTARA_ADMIN_PASS`, `RUPANTARA_ARTISAN_PASS`, and `RUPANTARA_BUYER_PASS` in **Settings > Secrets** before sharing the application publicly.
