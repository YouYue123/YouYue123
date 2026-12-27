// Renders travel-map-light.svg and travel-map-dark.svg from places.json.
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { geoArea, geoCentroid, geoContains, geoNaturalEarth1, geoPath } from "d3-geo"
import { feature, merge, mesh } from "topojson-client"
import { presimplify, simplify } from "topojson-simplify"

const require = createRequire(import.meta.url)
const read = (path) => JSON.parse(readFileSync(path, "utf8"))
const places = read(new URL("./places.json", import.meta.url))
const world = simplify(presimplify(read(require.resolve("world-atlas/countries-50m.json"))), 0.01)

const WIDTH = 1200
const HEIGHT = 560
const THEMES = {
  light: { land: "#dfe3e8", border: "#ffffff", text: "#59636e", visited: "#257de0", worked: "#eb6834" },
  dark: { land: "#2d333b", border: "#0d1117", text: "#9198a1", visited: "#338ced", worked: "#e76624" }
}

const countries = world.objects.countries.geometries.filter((g) => g.properties.name !== "Antarctica")

// The dataset draws Crimea as part of Russia; keep it with Ukraine.
const russia = countries.find((g) => g.properties.name === "Russia")
const ukraine = countries.find((g) => g.properties.name === "Ukraine")
const polygons = (g) => (g.type === "Polygon" ? [g.arcs] : g.arcs)
const isCrimea = (arcs) => geoContains(feature(world, { type: "Polygon", arcs }), [34.2, 45.2])
const crimea = polygons(russia).filter(isCrimea)
if (crimea.length !== 1) throw new Error("Could not find Crimea in the border data")
Object.assign(ukraine, { type: "MultiPolygon", arcs: [...polygons(ukraine), ...crimea] })
russia.arcs = polygons(russia).filter((arcs) => !crimea.includes(arcs))

const named = (names) =>
  names.map((name) => {
    const match = countries.find((g) => g.properties.name === name)
    if (!match) throw new Error(`Unknown place in places.json: ${name}`)
    return match
  })
const visited = named(places.visited)
const worked = named(places.worked)
const others = countries.filter((g) => !visited.includes(g) && !worked.includes(g))

const land = merge(world, countries)
const projection = geoNaturalEarth1().rotate([-11, 0]).fitExtent([[8, 8], [WIDTH - 8, HEIGHT - 8]], land)
const path = geoPath(projection).digits(1)
const shape = (geometries) => path(merge(world, geometries))
const borders = path(mesh(world, { type: "GeometryCollection", geometries: countries }, (a, b) => a !== b))

// Places too small to see at this scale get a dot.
const dots = (geometries, color, theme) =>
  geometries
    .map((g) => feature(world, g))
    .filter((f) => geoArea(f) < 1e-4)
    .map((f) => projection(geoCentroid(f)))
    .map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${color}" stroke="${theme.border}" stroke-width="2"/>`)
    .join("")

const legend = (label, color, y, theme) =>
  `<circle cx="66" cy="${y}" r="8" fill="${color}"/><text x="84" y="${y + 6.5}" fill="${theme.text}">${label}</text>`

for (const [name, theme] of Object.entries(THEMES)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="World map of places visited and worked">
<path fill="${theme.land}" d="${shape(others)}"/>
<path fill="${theme.visited}" d="${shape(visited)}"/>
<path fill="${theme.worked}" d="${shape(worked)}"/>
<path fill="none" stroke="${theme.border}" stroke-width="0.8" stroke-linejoin="round" d="${borders}"/>
${dots(visited, theme.visited, theme)}${dots(worked, theme.worked, theme)}
<g font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" font-size="19">${legend("Visited", theme.visited, 440, theme)}${legend("Worked", theme.worked, 472, theme)}</g>
</svg>
`
  writeFileSync(new URL(`./travel-map-${name}.svg`, import.meta.url), svg)
}
