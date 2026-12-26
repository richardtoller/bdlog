# Bird Log 🐦

A phone app for logging UK bird species seen on a trip, then exporting the list to your blog.

It's an installable web app (PWA). It runs in your phone's browser, can be added to the home screen like a normal app and works offline in the field. It needs no account and no app store, and your data stays on your phone.

## Features

- **Trips**: create a trip with a name, location, dates and notes. Switch between trips at any time. The Trips tab also shows your all-time and this-year species totals.
- **Fast logging**: start typing and tap a result. Search matches:
  - parts of words: `bl ta go` finds Black-tailed Godwit
  - initials: `gsw` finds Great Spotted Woodpecker, `ltt` finds Long-tailed Tit
  - alternative names: `hedge sparrow` finds Dunnock, `bonxie` finds Great Skua
  - scientific names

  Press Enter to add the top result. Logging the same species again adds 1 to its count. Each add can be undone.
- **Journeys**: group trips into a journey, such as a week's holiday, with a name and start and end dates. A journey keeps a **grand list** of every species seen across its trips, with total counts and which trips each was seen on, and exports to your blog like a trip. Trips dated within a new journey are added automatically, and a new trip is added to the journey covering today. Journeys can be shared like trips: a shared journey, its trips and its grand list appear on every phone, and anyone can edit it. Sharing a journey shares its trips, and adding a private trip to a shared journey asks before sharing it. Deleting a journey never deletes its trips.
- **Per-sighting details**: count, *heard only*, ★ trip highlight, notes, time first logged and optional GPS position.
- **Custom species**: log anything not on the built-in list, such as a rarity or escape.
- **Species browser**: 277 UK species in field-guide (taxonomic) order. Filter by group and hide scarce species. Each species card has a short ID description, status (resident, summer visitor, etc.), alternative names and a Wikipedia link.
- **Bird pictures**: every species has a picture. 274 have a painting on their species card, in search results and lists, and beside each bird in the ID guides. They are public-domain paintings, mostly by Archibald Thorburn from *British Birds* (1915–18), with a few by J. G. Keulemans, M. A. Koekkoek and others, all from Wikimedia Commons. Pictures are saved for offline use as you view them, or all at once (about 7 MB) from **Trips → Download all pictures**. Commons has no painting of Yellow-legged Gull, Caspian Gull or Cory's Shearwater, so those three use Creative Commons photos, credited on their species cards.
- **ID guides**: a fieldcraft primer plus 20 side-by-side "tricky pairs" guides, such as Chiffchaff vs Willow Warbler, Marsh vs Willow Tit, Common vs Arctic Tern and the large gulls. Species cards link to the guides that cover them.
- **Blog export**:
  - formats: **HTML** (WordPress, Blogger, Squarespace, Wix), **Markdown** (Ghost, Jekyll, Hugo, Substack), plain text or **CSV**
  - order: taxonomic, order seen or A–Z
  - optional extras: group headings, scientific names, counts, notes, a highlights list, a trip header and Wikipedia links
  - output: copy to clipboard (HTML is copied as formatted text, so it pastes straight into a visual editor), share via your phone's share sheet, or download a file
- **Shared trips and journeys** (optional, needs a free Firebase project, see below): tap **🔗 Share** on a trip and everyone using the app can see and edit it. Birds, counts, notes and trip details sync between phones within seconds. Edits made without signal sync later. Two people logging the same bird at once both count. Set **Your name** to show who added each bird. **Copy** keeps a private copy of a shared trip.
- **Backup & restore**: back up everything to a JSON file, for safety or to move to a new phone.

## Getting it onto your phone

The app is static files, so any static web host will do. The easiest is **GitHub Pages**, set up by the workflow in `.github/workflows/pages.yml`:

1. Merge this branch into `main`.
2. In the repository on GitHub, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow deploys on every push to `main`, or you can run it by hand from the **Actions** tab. Your app will be at `https://<your-username>.github.io/bdlog/`.
4. Open that address on your phone:
   - **iPhone (Safari)**: tap Share, then **Add to Home Screen**.
   - **Android (Chrome)**: tap ⋮, then **Install app** (or **Add to Home screen**).

Open the app once while you have signal. After that it works offline.

> **Your data lives on the phone** (in the browser's local storage for the app). Use **Trips → Download backup** now and then. On iPhone, data for a home-screen app is kept separately from Safari, so add the app to the home screen before you start logging.

### Running locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | App shell |
| `styles.css` | Styles (light and dark mode) |
| `js/birds.js` | UK species list: name, scientific name, group, status, aliases and ID notes, one line per species |
| `js/images.js`, `img/birds/` | Bird pictures and their sources (generated, see below) |
| `js/guides.js` | Fieldcraft tips and the "tricky pairs" ID guides |
| `js/export.js` | Builds the HTML, Markdown, text and CSV exports |
| `js/app.js` | UI, search, storage, trips and sightings |
| `js/firebase-config.js` | Firebase settings for shared trips (`null` means sharing is off) |
| `js/sync.js` | Shared-trip sync, built from `tools/sync/sync-src.js` |
| `firestore.rules`, `firebase.json` | Firestore security rules |
| `sw.js` | Service worker for offline use |
| `manifest.webmanifest`, `icons/` | Installable-app metadata and icons |

To add or change a species, edit its line in `js/birds.js`. The format is documented at the top of the file. If you change any files, bump `CACHE` in `sw.js` so installed copies pick up the update.

### Bird pictures

`tools/build_images.py` builds `img/birds/*.webp` and `js/images.js` from `tools/bird-image-crops.json`. That file lists each species' source painting on Wikimedia Commons and a crop box in percent: `[left, top, right, bottom]`. To fix a crop or swap a painting, edit that file and run:

```sh
pip install pillow
python3 tools/build_images.py   # downloads the source paintings into tools/.cache on the first run
```

Then bump `CACHE` in `sw.js`. If you replace an existing picture, also bump `IMG_CACHE`.

## Shared trips (Firebase)

Sharing is off until `js/firebase-config.js` holds a Firebase config. To turn it on:

1. Go to <https://console.firebase.google.com>, click **Create a project**, name it (e.g. `bdlog`) and turn off Google Analytics.
2. In the project, open **Build → Firestore Database → Create database**. Choose a location such as `europe-west2 (London)` and **Start in production mode**.
3. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.
4. Open **Project settings** (the gear icon) → **General** → **Your apps**, click the **Web** (`</>`) icon, name the app `Bird Log` and register it. Hosting isn't needed.
5. Copy the `firebaseConfig = { ... }` object it shows into `js/firebase-config.js`, in place of `null`:

   ```js
   window.FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "..." };
   ```

   These values aren't secret. Access is controlled by the rules.
6. Bump `CACHE` in `sw.js` and push to `main`.

**Who can see shared trips:** anyone who has the app's address can see, edit and delete shared trips. There is no login. Private trips never leave the phone.

**Developing:** edit `tools/sync/sync-src.js`, then run `npm install && npm run build` in `tools/sync`. To test without a real project, run the Firestore emulator (`npx firebase-tools emulators:start --only firestore`) and open the app with `?emulator=127.0.0.1:8080`.
