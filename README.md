# U-Finder

Find mountain and trail races in Spain and Andorra, and plan your season.

**App: https://usainzg.github.io/u-finder/**

- Search by race, town or province; filter by distance, region and month
- One-tap filter for the Basque Country and Navarre; the app remembers the area you choose
- Map of every race, and races near you
- Distances, climb and steepness for each race, with a link to the official site
- **My season**: save races, pick your distance, see the days between races, export to your calendar or share a link
- Spanish and English, light and dark, installable on a phone, works offline (except map tiles)

There is no account and no server. Your season is saved in your browser, and your location never leaves the page.

## Data

[`data/races.json`](data/races.json) holds a hand-picked set of 2027 races. It is **not a complete calendar**. Each race has:

- `source`: the federation, circuit or organiser page its date comes from
- `checked`: when that page was last checked
- `approx: true`: the source gives only a province or area, so the map position is approximate
- `distancesFromPreviousEdition: true`: the 2027 distances were not published yet

Dates change. Always confirm with the organiser before you register.

To add a race, [open an issue](https://github.com/usainzg/u-finder/issues/new?template=add-race.yml) or add an entry to `data/races.json` and run the tests. Distances under 21 km are *short*, 21–42 *medium*, 42–80 *long* and 80 or more *ultra*; mark uphill-only races with `"vertical": true`.

## Development

Plain HTML, CSS and JavaScript: no build step and nothing to install.

```sh
npm start   # http://localhost:8080
npm test    # logic and data checks (Node 22 or later)
```

GitHub Pages serves the `main` branch, so a push to `main` publishes the site.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. [Leaflet](https://leafletjs.com) (BSD-2) and the [Barlow](https://tribby.com/fonts/barlow/) typeface (OFL) are included in `vendor/` with their licences. Inspired by [Runnun](https://runnun.app/); not affiliated with it.
