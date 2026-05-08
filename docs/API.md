# Maker Wall — API for the grid display

A short note for the colleague building the grid UI. Everything you need is in one endpoint.

## Endpoint

```
GET http://172.22.3.117:3000/api/images
```

No authentication, no parameters. Returns JSON.

## Response

```json
[
  { "title": "LED Matrix Build",  "path": "/images/1712764800_a1b2c3.jpg" },
  { "title": "3D Printer Mod",    "path": "/images/1712764900_d4e5f6.jpg" }
]
```

- The list is in upload order (oldest first). Reverse it client-side if you want newest first.
- All images are JPEGs, regardless of the format the maker uploaded.
- `path` is relative — prepend the host to get a fetchable URL: `http://172.22.3.117:3000/images/...`.

## Example — render a grid (vanilla JS)

```html
<div id="grid"></div>
<script>
const HOST = 'http://172.22.3.117:3000';

fetch(`${HOST}/api/images`)
  .then(r => r.json())
  .then(images => {
    const grid = document.getElementById('grid');
    images.reverse().forEach(({ title, path }) => {
      const card = document.createElement('figure');
      card.innerHTML = `
        <img src="${HOST}${path}" alt="${title}" loading="lazy">
        <figcaption>${title}</figcaption>
      `;
      grid.appendChild(card);
    });
  });
</script>

<style>
  #grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 1rem; }
  figure { margin: 0; }
  figure img { width: 100%; height: 240px; object-fit: cover; border-radius: 8px; }
  figcaption { padding-top: 0.5rem; font-size: 0.9rem; }
</style>
```

## Notes

- **CORS:** the API currently allows requests from any origin (defaults). If your display app runs in a browser on a different host, it should just work. If you hit a CORS error, ping me and I'll lock down origins or open them explicitly.
- **Polling:** there's no websocket. Re-fetch every 30s or so to pick up new uploads.
- **Image sizes:** uploads are stored at original resolution as JPEG (quality 85). If you need thumbnails for the grid, downscale client-side with `object-fit: cover` (as shown above) or let me add server-side thumbnails.
- **Reachability:** the service is on the HPI-studios network at `172.22.3.117:3000`. If your display lives off-network, we'll need a reverse proxy / public URL.

## Where uploads come from

Employees go to <http://172.22.3.117:3000/>, log in with the shared password, and upload a photo + title. That's it — they appear in `/api/images` immediately.
