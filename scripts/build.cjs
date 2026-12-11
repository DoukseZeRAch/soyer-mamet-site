const fs = require("node:fs");
const path = require("node:path");
const destination = path.resolve(__dirname, "../outputs/site");
fs.mkdirSync(destination, { recursive: true });
for (const file of ["index.html", "equipe/index.html", "sylvie/index.html", "offre/index.html", "assets/config.js", "assets/submission.js", ".nojekyll"]) {
  const target = path.join(destination, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.resolve(__dirname, "..", file), target);
}
console.log("Site statique préparé dans outputs/site");
