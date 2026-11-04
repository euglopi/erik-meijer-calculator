import { instantiate } from '../.wasm-build/browser.js';
import moduleUrl from '../.wasm-build/browser.wasm?url';
import markup from './help.html?raw';
import styles from './help.css?inline';
import { setupChat } from './chat.js';

export async function openHelp(launcher) {
  const wasm = await instantiate(await WebAssembly.compileStreaming(fetch(moduleUrl)));
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  document.querySelector('#root').insertAdjacentHTML('beforeend', markup);
  launcher.setAttribute('aria-controls', 'help-chat');
  setupChat(wasm)();
}
