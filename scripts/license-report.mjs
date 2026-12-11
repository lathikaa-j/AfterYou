import fs from "node:fs";
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const rows = Object.entries(lock.packages).filter(([path]) => path.startsWith("node_modules/")).map(([path, value]) => {
  let license = value.license || "";
  try { license = JSON.parse(fs.readFileSync(`${path}/package.json`, "utf8")).license || license; } catch {}
  return { name: path.slice(13), version: value.version, license: typeof license === "string" ? license : JSON.stringify(license), path };
});
const csv = ["package,version,license,installedPath", ...rows.map(row => [row.name, row.version, row.license, row.path].map(x => `"${String(x).replaceAll('"', '""')}"`).join(","))].join("\n") + "\n";
fs.writeFileSync("docs/dependency-licenses.csv", csv);
const grouped = rows.reduce((groups, row) => { const key = row.license || "UNKNOWN"; (groups[key] ||= []).push(row); return groups; }, {});
console.log(Object.fromEntries(Object.entries(grouped).map(([key, value]) => [key, value.length])));
console.log("Review:", rows.filter(row => !row.license || /GPL|AGPL|UNLICENSED|UNKNOWN/i.test(row.license)).map(row => `${row.name}@${row.version}: ${row.license}`).join("; ") || "none");
