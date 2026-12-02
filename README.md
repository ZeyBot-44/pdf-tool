# PDF Tool

A privacy-friendly PDF utility that runs entirely in your browser. Nothing is
uploaded: all processing happens on your own machine.

## Features

- **Merge** several PDFs into one
- **Reorder** pages by dragging
- **Rotate** individual pages
- **Delete** pages you don't need
- **Images to PDF** — add PNG/JPG files as pages
- **PDF to images** — export pages as PNG or JPG (zipped when there's more than one)

## How it works

The app is a static site (HTML, CSS, JavaScript) with no backend. It uses:

- [pdf.js](https://github.com/mozilla/pdf.js) to render page thumbnails and export images
- [pdf-lib](https://pdf-lib.js.org/) to build the output PDF
- [JSZip](https://stuk.github.io/jszip/) to package multiple exported images

These libraries are bundled in the `lib/` folder and served from the site
itself, not from an external CDN, so no third party is contacted when the page
loads. Nothing about the user or their files leaves their browser.

## Running locally

Because the app uses ES modules, open it through a local server rather than the
`file://` protocol:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## License

MIT
