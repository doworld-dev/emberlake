import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);

async function audioScript(entry) {
  const result = await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify: true,
    write: false,
  });
  return result.outputFiles[0].text;
}

export async function page() {
  const [processor, prepare] = await Promise.all([
    audioScript('src/sound/processor.js'),
    audioScript('src/sound/prepare.js'),
  ]);
  const [html, css, js] = await Promise.all([
    readFile(new URL('src/index.html', root), 'utf8'),
    readFile(new URL('src/styles.css', root), 'utf8'),
    build({
      absWorkingDir: fileURLToPath(root),
      entryPoints: ['src/main.js'],
      bundle: true,
      format: 'iife',
      target: ['es2020'],
      minify: true,
      define: {
        __WORKLET_JS__: JSON.stringify(processor),
        __PREPARE_JS__: JSON.stringify(prepare),
      },
      loader: { '.webp': 'dataurl', '.jpg': 'dataurl', '.glsl': 'text' },
      write: false,
    }),
  ]);
  return html
    .replace('<!-- styles -->', () => '<style>\n' + css + '</style>')
    .replace('<!-- app -->', () => '<script>\n' + js.outputFiles[0].text + '</script>');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await page();
  const output = new URL('index.html', root);
  if (process.argv.includes('--check')) {
    if ((await readFile(output, 'utf8')) !== html) {
      throw new Error('Run npm run build to refresh the offline page.');
    }
  } else {
    await writeFile(output, html);
  }
  console.log('index.html · ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB');
}
