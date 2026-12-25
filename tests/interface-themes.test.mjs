import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('../miniapp/index.html',import.meta.url),'utf8');
const audio=await readFile(new URL('../miniapp/asterion-audio.js',import.meta.url),'utf8');
const themes=['standard','neon','cosmos','warhammer','hearthstone','dota','cs','mlbb','void','ancient','biomech','frost'];

test('theme selector exposes the requested eight visual identities and four original ASTERION skins',()=>{
  for(const theme of themes)assert.match(html,new RegExp('<option value="'+theme+'">'), 'missing theme '+theme);
  assert.match(html,/id="interfaceTheme"/);
  assert.match(html,/function applyInterfaceTheme\(theme\)/);
  assert.match(html,/window\.AsterionMusic\?\.setTheme\?\.\(selected\)/);
  assert.match(html,/readLocal\('void_interface_theme'\)\|\|'standard'/);
});

test('all selectable skins have their own lightweight original artwork file',async()=>{
  for(const theme of themes){
    const svg=await readFile(new URL('../miniapp/theme-art/theme-'+theme+'.svg',import.meta.url),'utf8');
    assert.match(svg,/^<svg[^>]+viewBox=/,theme+' artwork must be SVG');
    assert.ok(svg.length<20000,theme+' artwork must remain under the 20 KB mobile-art budget');
    assert.ok(html.includes("theme-art/theme-"+theme+".svg"),theme+' artwork must be referenced by CSS');
  }
});

test('theme system preserves identical navigation and control structure',()=>{
  assert.match(html,/<nav id="globalNav" class="bottomnav"/);
  assert.match(html,/id="interfaceTheme"/);
  assert.match(html,/id="gameCanvas"/);
  assert.match(html,/id="joystick"/);
  assert.match(html,/data-menu="play"/);
  assert.match(html,/data-menu="shop"/);
  assert.match(html,/data-menu="settings"/);
});

test('music engine switches theme-specific scale, tempo and sound timbre without changing game phases',()=>{
  for(const theme of themes)assert.match(audio,new RegExp(theme+':\\{root:'), 'missing soundtrack profile '+theme);
  assert.match(audio,/function setTheme\(next\)/);
  assert.match(audio,/window\.AsterionMusic=\{[^}]*setTheme/);
  assert.match(audio,/profile\.scale\[/);
  assert.match(audio,/profile\.bpm/);
});
