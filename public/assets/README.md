# Brand assets

Drop the supplied binary assets into this folder using these exact names:

| File | Used for |
| --- | --- |
| `Logo.png` | Navbar brand + interactive 3D hero logo |
| `1.jpeg` … `12.jpeg` | 3D sticker star field and timeline scrollytelling |

Vite serves everything in `public/` from the site root, so the app requests
`/assets/Logo.png` and `/assets/1.jpeg` … `/assets/12.jpeg`.

Notes:

- Sticker JPEGs can keep their solid black background. At load time the app
  flood-fills only the near-black region connected to the image border, so the
  white die-cut outline and any black artwork inside the sticker are preserved.
- If a file is missing, the site still builds and runs: the navbar shows the
  wordmark and the 3D scene generates a procedural Y2K sticker/logo texture.
  The real assets are never overwritten or replaced on disk.
