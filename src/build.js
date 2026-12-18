// node build.js <scene>  ->  ../<scene>/index.html
const fs = require('fs'), path = require('path');
const S = require('./scenes.json');
const name = process.argv[2];
const m = S[name]; if (!m) throw new Error('no scene ' + name);
let html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
const kit = fs.readFileSync(path.join(__dirname, 'kit.js'), 'utf8');
const scene = fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
html = html.split('{{TITLE}}').join(esc(m.title)).replace('{{SEARCH}}', esc(m.search)).replace('{{SUB}}', esc(m.sub))
  .replace('{{NOTE}}', esc(m.note || '')).replace('{{ACCENT}}', m.accent || '#ffc56b');
const data = m.data ? 'const DATA = ' + fs.readFileSync(path.join(__dirname, m.data), 'utf8').trim() + ';\n' : '';
const extra = m.extra ? fs.readFileSync(path.join(__dirname, m.extra), 'utf8') : '';
html = html.replace('{{EXTRA}}', () => extra).replace('{{KIT}}', () => kit).replace('{{SCENE}}', () => data + scene);
const out = path.join(__dirname, '..', name); fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('built', name, html.length);
