import '@fontsource-variable/national-park/wght.css';
import './style.css';
import { MODULE_1 } from './course/module1';
import { readAgain, saved } from './progress';
import { Stage } from './scene/stage';
import { App } from './ui/app';
import { h } from './ui/dom';

const ui = document.getElementById('ui')!;

async function start() {
  // Lantern numbers and note labels are drawn to textures, so the font must be ready first.
  await Promise.all([700, 800].map((w) => document.fonts.load(`${w} 80px "National Park Variable"`))).catch(() => undefined);
  const stage = new Stage(document.getElementById('scene') as HTMLCanvasElement, MODULE_1.length);
  stage.highway.setLefty(saved.settings.lefty);
  stage.world.setLanterns(MODULE_1.map((l) => l.id in saved.stars), 0);
  const app = new App(ui, stage);
  app.title();
  addEventListener('storage', readAgain);
  // Songs can be dropped anywhere. Without this the browser would leave the page to open the file.
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    app.drop([...(e.dataTransfer?.files ?? [])]);
  });
}

start().catch((e: unknown) => {
  console.error(e);
  ui.replaceChildren(
    h('section', { class: 'sign card' }, h('h2', {}, 'The scene could not start'), h('p', {}, 'Emberstring needs WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.')),
  );
});
