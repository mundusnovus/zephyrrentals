const fs = require('node:fs'),
  path = require('node:path'),
  sharp = require('sharp');
(async () => {
  const root = process.argv[2];
  if (!root)
    throw Error('Usage: node scripts/contact-sheets.cjs /path/to/photo-folder /path/to/output');
  const files = fs
    .readdirSync(root)
    .filter((s) => s.endsWith('.jpg'))
    .sort((a, b) => parseInt(a) - parseInt(b));
  const out = process.argv[3] || 'contact-sheets';
  fs.mkdirSync(out, { recursive: true });
  for (let start = 0; start < files.length; start += 40) {
    const subset = files.slice(start, start + 40),
      items = [];
    for (let i = 0; i < subset.length; i++) {
      const filename = subset[i];
      const thumb = await sharp(path.join(root, filename))
        .resize(230, 150, { fit: 'cover' })
        .toBuffer();
      items.push({ input: thumb, left: (i % 5) * 240, top: Math.floor(i / 5) * 180 });
      const num = parseInt(filename);
      const label = Buffer.from(
        '<svg width="230" height="24"><rect width="230" height="24" fill="white"/><text x="8" y="17" font-size="14" font-family="sans-serif">' +
          num +
          ' · ' +
          (filename.match(/unit ([123])/)?.[1]
            ? 'Unit ' + filename.match(/unit ([123])/)[1]
            : 'Shared / exterior') +
          '</text></svg>',
      );
      items.push({ input: label, left: (i % 5) * 240, top: Math.floor(i / 5) * 180 + 150 });
    }
    await sharp({
      create: {
        width: 1200,
        height: Math.ceil(subset.length / 5) * 180,
        channels: 3,
        background: '#e8edf2',
      },
    })
      .composite(items)
      .jpeg({ quality: 85 })
      .toFile(path.join(out, 'contact-' + (start + 1) + '.jpg'));
  }
  console.log('Contact sheets ready');
})();
