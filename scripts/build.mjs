import { cp, mkdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const outputDirectory = process.argv[2];
const dist = outputDirectory
  ? pathToFileURL(resolve(outputDirectory) + sep)
  : new URL('dist/', root);
const parser = new URL('vendor/postal-mime/', dist);

await cp(new URL('extension/', root), dist, { recursive: true });
await mkdir(parser, { recursive: true });
await cp(new URL('node_modules/postal-mime/dist/esm/', root), parser, { recursive: true });
await cp(new URL('node_modules/postal-mime/LICENSE.txt', root), new URL('LICENSE.txt', parser));

console.log(`Send to Dot is ready to load from ${fileURLToPath(dist)}`);
