# Admin imagery — credits & provenance

The admin area shows two photos, both from the studio's Portfolio set
(defined in [../../data/adminImagery.js](../../data/adminImagery.js) and
served from Unsplash's CDN as cropped WebP):

| Where | Portfolio photo | Photographer | Credit |
| --- | --- | --- | --- |
| Beside the login form | seed_22 "Graduates in kente stoles" | Raymond Owusu-Afriyie | listed in [../home/CREDITS.md](../home/CREDITS.md) |
| Dashboard welcome banner | seed_6 "Beach silhouette at sunset" | David Emrich | listed in [../home/CREDITS.md](../home/CREDITS.md) |

Both are under the [Unsplash License](https://unsplash.com/license)
(free to use; attribution appreciated, not required).

## Replacing them with the studio's own photos

1. Export the login photo at about **1200×1500** (portrait) and the
   banner at **1920×600**, as WebP (quality ~75–80).
2. Save them in this folder, e.g. `login.webp` and `dashboard.webp`.
3. In `src/data/adminImagery.js`, import them instead of the Unsplash URLs:
   ```js
   import login from '../assets/admin/login.webp'
   import dashboard from '../assets/admin/dashboard.webp'
   export const LOGIN_IMAGE = { src: login }
   export const DASHBOARD_WELCOME_IMAGE = { src: dashboard, alt: '' }
   ```
4. Update the table above.
