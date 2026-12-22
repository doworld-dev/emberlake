import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);

export async function page() {
  const processor = await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: ['src/sound/processor.js'],
    bundle: true,
    format: 'esm',
    target: 'es2020',
    minify: true,
    write: false,
  });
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
      define: { __WORKLET_JS__: JSON.stringify(processor.outputFiles[0].text) },
      loader: { '.webp': 'dataurl', '.glsl': 'text' },
      write: false,
    }),
  ]);
  return html
    .replace('<!-- styles -->', () => '<style>\n' + css + '</style>')
    .replace('<!-- app -->', () => '<script>\n' + js.outputFiles[0].text + '</script>');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await page();
  await writeFile(new URL('index.html', root), html);
  console.log('index.html · ' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB');
}
