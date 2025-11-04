## Laptop Inward/Outward (Web-only, Google Drive/Sheets)

This is a single-page web app that stores all data in your Google Drive using Google Sheets.

- Creates folders automatically: `LaptopInwardOutward/Inward` and `LaptopInwardOutward/Outward`
- For each brand, creates a Google Sheet (like Excel) in the respective folder
- Outward brand list only shows brands that exist under Inward
- Validates that Outward qty cannot exceed Inward total for that brand
- Maintains a `Summary` Google Sheet inside `LaptopInwardOutward` with columns:
  - brand, configuration, indate, inqty, outdate, outqty, remaining
- Search filters for Inward and Outward lists

Note: This app uses Google Sheets (which is a spreadsheet in Drive) to store data — this is generally more reliable on the web than generating `.xlsx` files.

### 1) Google Cloud setup

1. Go to Google Cloud Console.
2. Create a new project (or use an existing one).
3. Enable APIs:
   - Google Drive API
   - Google Sheets API
4. Configure OAuth consent screen:
   - User type: External (or Internal in Workspace)
   - Add scopes:
     - `https://www.googleapis.com/auth/drive.file`
     - `https://www.googleapis.com/auth/spreadsheets`
   - Add your test user email(s) if app is in testing mode.
5. Create OAuth client ID:
   - Application type: Web application
   - Authorized JavaScript origins: add your origin (e.g. `http://localhost:5500` or your deployed URL)
   - No redirect URI is required for token client flow
   - Copy the Client ID.

### 2) Configure the app

Open `index.html` and replace the meta tag value with your Client ID:

```html
<meta name="google-signin-client_id" content="YOUR_CLIENT_ID.apps.googleusercontent.com" />
```

### 3) Run locally

Because this is a static site, you can use any static server. For example:

- VS Code Live Server
- Python: `python -m http.server 5500`
- Node: `npx serve -l 5500`

Then open `http://localhost:5500/` (match the port and origin you added in Google Cloud).

### 4) Usage flow

1. Click "Sign in with Google" and grant permissions.
2. Click "Ensure Folder & Sheets". This creates:
   - `LaptopInwardOutward` (root)
   - `Inward` and `Outward` subfolders
   - `Summary` Google Sheet inside root if missing
3. Inward tab:
   - Fill form and Add Inward. For each brand, a Google Sheet is created in `Inward` folder.
   - Use search input to filter the visible rows.
4. Outward tab:
   - Brand dropdown lists only brands that already exist in `Inward`.
   - Qty is validated so total Outward never exceeds total Inward for that brand.
   - Use search to filter rows.
5. Summary tab:
   - Shows a historical snapshot row appended each time Inward/Outward is added for a brand, including remaining quantity.

### 5) Data Model

- Inward sheets (one per brand): `brand, mtm, configuration, date, qty, bag, nlc`
- Outward sheets (one per brand): `brand, mtm, configuration, date, qty, bag, nlc`
- Summary sheet: `brand, configuration, indate, inqty, outdate, outqty, remaining`

### 6) Deploy

Host these three files on any static hosting (GitHub Pages, Netlify, Vercel, S3 static site, etc.). Ensure the hosted origin is added under Authorized JavaScript origins in your OAuth client.

#### Deploy on Vercel (recommended)

1. Push this folder to a Git repo (GitHub/GitLab/Bitbucket).
2. In Vercel, New Project → Import your repo.
3. Framework preset: Other. Build command: none. Output directory: `.` (project root).
4. Deploy. Your app will be available at `https://YOUR-PROJECT.vercel.app`.
5. In Google Cloud → Credentials → Your OAuth Web client → Authorized JavaScript origins, add:
   - Your production domain: `https://YOUR-PROJECT.vercel.app` (or your custom domain)
   - Optionally Vercel preview wildcard origins cannot be added; instead add preview URLs you actually use (or test on production and localhost).
   - Keep localhost origin for local dev (e.g., `http://localhost:5500`).
6. Save, wait 1–2 minutes, then reload your deployed app and sign in.

Notes:
- No environment variables or server functions are needed for this project.
- Do not add any OAuth client secret to Vercel; the browser flow does not use it.

### 7) Notes & Limits

- This app requires internet and a Google account with Drive/Sheets access.
- All files are created under your Google Drive root. You can move the `LaptopInwardOutward` folder elsewhere in Drive if needed; the app searches by name each time.
- If you want strict `.xlsx` files instead of Google Sheets, you could export to `.xlsx` using Drive exports — but you would lose convenient appends and filtering. Stick to Google Sheets for web-based data entry.


