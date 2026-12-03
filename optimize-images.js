const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = __dirname;
const sourceRoot = path.join(root, "img");
const outputRoot = path.join(root, "img-optimized");
const ffmpeg = process.argv[2] || "ffmpeg";

if (!fs.existsSync(sourceRoot)) throw new Error("Missing source folder: " + sourceRoot);

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

const images = walk(sourceRoot).filter((file) => /\.(png|jpe?g)$/i.test(file));
const galleryFiles = new Set();
const addRange = (folder, prefix, count, suffix = ".png") => {
  for (let i = 1; i <= count; i++) galleryFiles.add(folder + "/" + prefix + i + suffix);
};
addRange("Anemone", "Anemone_", 5);
addRange("Cicle", "Cicle_", 5);
addRange("Molecola", "Molecola_", 3);
addRange("GER", "Ger_", 7);
addRange("T&B", "T&B_", 3);
for (const name of ["Rana.png", "Gufo.png", "drago.png", "crotalo.png", "Polpo.png", "Zombie.png", "yoga.png"]) {
  galleryFiles.add("Cromototem.img/" + name);
}

const relativeFiles = images.map((file) => path.relative(sourceRoot, file).split(path.sep).join("/"));
const stemCounts = new Map();
for (const relative of relativeFiles) {
  const parsed = path.posix.parse(relative);
  const key = parsed.dir + "/" + parsed.name;
  stemCounts.set(key, (stemCounts.get(key) || 0) + 1);
}

function outputStem(relative) {
  const parsed = path.posix.parse(relative);
  const key = parsed.dir + "/" + parsed.name;
  if ((stemCounts.get(key) || 0) > 1) return parsed.name + "-" + parsed.ext.slice(1);
  return parsed.name;
}

function convert(input, output, maxWidth, quality, preset) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const filter = "scale='min(" + maxWidth + ",iw)':-2:flags=lanczos,format=bgra";
  const result = spawnSync(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "1",
    "-i", input, "-map_metadata", "0", "-vf", filter, "-frames:v", "1",
    "-c:v", "libwebp", "-pix_fmt", "bgra", "-quality", String(quality),
    "-preset", preset, "-compression_level", "6", output,
  ], { encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0 || !fs.existsSync(output)) {
    throw new Error("WebP conversion failed for " + input + "\n" + (result.stderr || ""));
  }
}

let sourceBytes = 0;
let outputBytes = 0;
let previews = 0;
for (let index = 0; index < images.length; index++) {
  const input = images[index];
  const relative = relativeFiles[index];
  const folder = path.posix.dirname(relative);
  const stem = outputStem(relative);
  const isCover = folder === "Screen_card";
  const isJpeg = /\.(jpe?g)$/i.test(relative);
  const quality = isJpeg ? 88 : 90;
  const preset = isJpeg ? "photo" : "drawing";
  const mainRelative = path.posix.join(folder, stem + ".webp");
  const mainOutput = path.join(outputRoot, ...mainRelative.split("/"));

  convert(input, mainOutput, isCover ? 800 : 1920, quality, preset);
  sourceBytes += fs.statSync(input).size;
  outputBytes += fs.statSync(mainOutput).size;

  if (galleryFiles.has(relative)) {
    const previewRelative = path.posix.join(folder, stem + "-1200.webp");
    const previewOutput = path.join(outputRoot, ...previewRelative.split("/"));
    convert(input, previewOutput, 1200, quality, preset);
    outputBytes += fs.statSync(previewOutput).size;
    previews++;
  }
  console.log("[" + (index + 1) + "/" + images.length + "] " + relative);
}

console.log("Source image bytes: " + sourceBytes);
console.log("Optimized WebP bytes (including responsive previews): " + outputBytes);
console.log("Responsive 1200px previews: " + previews);
console.log("Total reduction: " + (100 * (1 - outputBytes / sourceBytes)).toFixed(1) + "%");
