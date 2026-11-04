import { instantiate } from '../.wasm-build/app.js';

export function instantiateApp(module) {
  return instantiate(module, {
    host: { formatNumber: (number) => String(Number(number.toPrecision(12))) },
  });
}
