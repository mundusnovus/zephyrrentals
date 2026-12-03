const fs = require('node:fs'),
  path = require('node:path');
const sharp = require('sharp');
const source = process.argv[2];
if (!source) throw Error('Usage: node scripts/prepare-assets.cjs /path/to/photo-folder');
const ranges = {
  living: [
    [11, 17],
    [28, 29],
    [40, 40],
    [49, 53],
    [56, 56],
    [63, 64],
    [73, 80],
    [90, 91],
    [131, 132],
    [136, 141],
    [145, 148],
    [151, 152],
  ],
  bedrooms: [
    [21, 24],
    [30, 33],
    [57, 58],
    [61, 62],
    [84, 86],
    [92, 96],
    [133, 135],
    [142, 144],
    [149, 150],
    [153, 154],
  ],
  kitchen: [
    [18, 20],
    [54, 55],
    [81, 83],
  ],
  bathrooms: [
    [25, 27],
    [36, 37],
    [41, 44],
    [59, 60],
    [65, 65],
    [87, 89],
    [97, 99],
  ],
  workspace: [
    [38, 39],
    [66, 67],
  ],
  outdoor: [
    [9, 10],
    [45, 46],
    [48, 48],
    [68, 70],
    [72, 72],
    [101, 106],
  ],
  laundry: [
    [47, 47],
    [71, 71],
    [107, 107],
  ],
  storage: [
    [34, 35],
    [100, 100],
  ],
};
function category(n) {
  if (n < 9 || (n >= 108 && n <= 130)) return n >= 118 ? 'neighborhood' : 'exterior';
  for (const [group, spans] of Object.entries(ranges))
    if (spans.some(([a, b]) => n >= a && n <= b)) return group;
  return 'living';
}
(async () => {
  let photos = [];
  const files = fs
    .readdirSync(source)
    .filter((f) => f.endsWith('.jpg'))
    .sort((a, b) => parseInt(a) - parseInt(b));
  for (const file of files) {
    const n = parseInt(file),
      unit = Number(file.match(/unit ([123])/i)?.[1] || 0),
      group = category(n),
      id = String(n).padStart(3, '0');
    const meta = await sharp(path.join(source, file)).metadata();
    const alt = unit
      ? 'Old Town Lofts, Unit ' +
        unit +
        ' — ' +
        ({
          living: 'living and dining space',
          bedrooms: 'bedroom',
          kitchen: 'kitchen',
          bathrooms: 'bathroom',
          workspace: 'workspace',
          outdoor: 'entrance or private patio',
          laundry: 'in-unit laundry',
          storage: 'storage space',
        }[group] || group)
      : n >= 118
        ? 'Aerial view of the Old Town Lofts neighborhood and Scottsdale Greenbelt'
        : 'Old Town Lofts building, grounds, or covered parking';
    await sharp(path.join(source, file))
      .rotate()
      .resize({ width: 1440, withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toFile('public/assets/photos/' + id + '.webp');
    await sharp(path.join(source, file))
      .rotate()
      .resize({ width: 540, withoutEnlargement: true })
      .webp({ quality: 77, effort: 4 })
      .toFile('public/assets/photos/' + id + '-small.webp');
    if ([12, 14, 45, 49, 53, 74, 128, 131].includes(n))
      await sharp(path.join(source, file))
        .rotate()
        .resize({ width: 2048, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toFile('public/assets/photos/' + id + '-large.webp');
    photos.push({
      id: n,
      unit,
      category: group,
      src: '/assets/photos/' + id + '.webp',
      thumb: '/assets/photos/' + id + '-small.webp',
      alt,
      width: Math.min(meta.width, 1440),
      height: Math.round((meta.height * Math.min(meta.width, 1440)) / meta.width),
      original: file,
    });
  }
  fs.writeFileSync('data/photos.json', JSON.stringify(photos, null, 2));
  console.log('Prepared ' + photos.length + ' property photos with responsive exports');
})();
