# Shared diaries

A small Cloudflare Worker that keeps the diaries people share by link from the [diary maker](https://josieg1.github.io/playlist-mood/make/).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/josieg1/playlist-mood/tree/main/store)

1. Press the button and sign in to Cloudflare, or make a free account.
2. Connect GitHub when it asks. Cloudflare makes a copy of this folder there.
3. Keep the suggested names and press the last button. It makes the database by itself.
4. Copy the address it shows, which ends in `workers.dev`, into `STORE` in `maker/share.js`. Then run `node maker/build.js`.

Until step 4, the diary maker doesn't offer sharing.

- Each diary is one row: its id, a hash of its editing key, a version number, when it was saved, and the diary, gzipped.
- Anyone with the link can read a diary. Only someone with its editing key can change or delete it. "Stop sharing" deletes the row.
- The whole address of a link comes after `#`, so GitHub Pages never sees which diary was opened.

To try it on your own computer: `npm install`, then `npm run dev`.
