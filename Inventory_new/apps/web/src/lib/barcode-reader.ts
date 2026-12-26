// Reads a barcode from a camera picture. Loaded only when a camera is opened (the reader is about
// 1 MB). Not every browser reads barcodes by itself (iPhone and Windows ones don't), so the app
// brings its own reader and works the same everywhere.

import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

// Served with the app, not from the library's own site.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

const OPTIONS: ReaderOptions = {
  // What is printed on goods, cartons, tyres and shop labels.
  formats: [
    'EAN13',
    'EAN8',
    'UPCA',
    'UPCE',
    'Code128',
    'Code39',
    'ITF',
    'Codabar',
    'QRCode',
    'DataMatrix',
  ],
  tryHarder: true,
  maxNumberOfSymbols: 1,
};

export async function readBarcode(picture: ImageData): Promise<string | null> {
  const [found] = await readBarcodes(picture, OPTIONS);
  return found?.isValid ? found.text : null;
}
