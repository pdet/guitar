import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('../public/english-ctc.onnx', import.meta.url);
const url = 'https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/a19f851b3d42865797e410752b4c570c871e4825/onnx/model_quantized.onnx';
const verified = bytes => createHash('sha256').update(bytes).digest('hex') === 'cd5040c147381580ed73258143dd8e0c28e800a09e74ee42ee2b3e8cb4d760a3';

if (!await readFile(file).then(verified, () => false)) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not download the English voice model (' + response.status + ')');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error('Unexpected voice model checksum');
  await writeFile(file, bytes);
}
console.log('Verified the English voice model.');
