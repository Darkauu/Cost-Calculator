import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { parseSTL, parseOBJ, parse3MF, parseGcode, scanToolChanges, infillFrom } from '../js/parsers.js';
import { analyzeMesh } from '../js/geometry.js';
import { box, binarySTL, asciiSTL } from './helpers.js';

const close = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('STL binario y ASCII', () => {
  const { positions } = box(10, 20, 30);
  for (const buf of [binarySTL(positions), asciiSTL(positions)]) {
    const p = parseSTL(buf);
    assert.equal(p.length, positions.length);
    close(analyzeMesh(p).volumeMm3, 6000);
  }
});

test('OBJ con caras cuadradas e índices v/vt/vn', () => {
  const obj = `
v 0 0 0
v 10 0 0
v 10 10 0
v 0 10 0
v 0 0 10
v 10 0 10
v 10 10 10
v 0 10 10
f 1/1/1 4/1/1 3/1/1 2/1/1
f 5 6 7 8
f 1 2 6 5
f 2 3 7 6
f 3 4 8 7
f 4 1 5 8
`;
  const p = parseOBJ(obj);
  assert.equal(p.length / 9, 12);
  close(analyzeMesh(p).volumeMm3, 1000);
});

function modelXml(objects, build) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">
 <resources>${objects}</resources>
 <build>${build}</build>
</model>`;
}
function meshXml(id, { vertices, faces }) {
  return `<object id="${id}" type="model"><mesh><vertices>${vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices>
  <triangles>${faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object>`;
}

test('3MF simple con transformación de escala ×2', () => {
  const zip = zipSync({
    '3D/3dmodel.model': strToU8(modelXml(meshXml(1, box(10, 10, 10)), '<item objectid="1" transform="2 0 0 0 2 0 0 0 2 5 5 0"/>')),
  });
  const r = parse3MF(zip.buffer);
  assert.equal(r.sliced, null);
  const a = analyzeMesh(r.positions);
  close(a.volumeMm3, 8000);
  close(a.min[0], 5);
});

test('3MF estilo Bambu Studio: componentes en archivos separados + slice_info multicolor', () => {
  const main = modelXml(
    `<object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object>`,
    '<item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 100 0" printable="1"/>',
  );
  const obj = modelXml(meshXml(1, box(20, 20, 20)), '');
  const slice = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="5400"/>
    <metadata key="weight" value="42.50"/>
    <filament id="1" type="PLA" color="#FFFFFF" used_m="10" used_g="30.00"/>
    <filament id="2" type="PLA" color="#FF0000" used_m="4" used_g="12.50"/>
  </plate>
</config>`;
  const zip = zipSync({
    '3D/3dmodel.model': strToU8(main),
    '3D/Objects/object_1.model': strToU8(obj),
    'Metadata/slice_info.config': strToU8(slice),
  });
  const r = parse3MF(zip.buffer);
  close(analyzeMesh(r.positions).volumeMm3, 8000);
  close(r.sliced.grams, 42.5);
  close(r.sliced.hours, 1.5);
  assert.equal(r.sliced.filaments.length, 2);
  assert.equal(r.sliced.plates, 1);
});

test('G-code de Bambu Studio: tiempo y peso del encabezado', () => {
  const g = `; HEADER_BLOCK_START
; BambuStudio 02.03.00
; model printing time: 2h 10m 5s; total estimated time: 2h 16m 40s
; total layer number: 150
; total filament weight [g] : 37.21
; HEADER_BLOCK_END
; filament_type = PLA;PETG
; filament_colour = #FFFFFF;#000000
; sparse_infill_density = 20%
G28
; filament used [g] = 30.01, 7.20
`;
  const r = parseGcode(g);
  close(r.grams, 37.21);
  close(r.hours, (2 * 3600 + 16 * 60 + 40) / 3600);
  close(r.prepHours, (6 * 60 + 35) / 3600);   // total − tiempo del modelo
  assert.equal(r.filaments.length, 2);
  assert.equal(r.filaments[1].type, 'PETG');
  close(r.infill, 0.2);
});

test('G-code sin resumen lanza error claro', () => {
  assert.throws(() => parseGcode('G28\nG1 X10\n'), /G-code/);
});

// G-code multicolor como lo exporta Bambu Studio 2.x para la P2S: el firmware hace la purga
// (M620.10 A1 … L<mm>) y la torre de purga va marcada con "; FEATURE: Prime tower".
const P2S_GCODE = `; HEADER_BLOCK_START
; BambuStudio 02.04.00.70
; model printing time: 1h 12m 30s; total estimated time: 1h 25m 4s
; total layer number: 40
; total filament weight [g] : 38.02,12.00
; HEADER_BLOCK_END
; CONFIG_BLOCK_START
; filament_colour = #FFFFFF;#161616
; filament_density = 1.24,1.24
; filament_diameter = 1.75,1.75
; filament_type = PLA;PLA
; CONFIG_BLOCK_END
M83
M620 S0A
M620.10 A1 F299.339 H0.4 T240 P220 S1
T0
M621 S0A
; FEATURE: Outer wall
G1 X10 Y10 E1.5
M620 S1A
M620.10 A0 F299 L120 H0.4 T240 P220 S1
M620.10 A1 F299 L120 H0.4 T240 P220 S1
T1
;VG1 E120 F100
M621 S1A
; FEATURE: Prime tower
G1 X200 Y200 E10
G1 X210 Y200 E10
G1 X210 Y200 E-0.8
M620 S0A
M620.10 A1 F299 L150 H0.4 T240 P220 S1
T0
M621 S0A
M620 S1A
M620.10 A1 F299 L120 H0.4 T240 P220 S1
T1
M621 S1A
M620 S255
T255
M621 S255
`;
const G_PER_MM = Math.PI * 0.875 * 0.875 / 1000 * 1.24;

test('G-code multicolor de la P2S: suma los filamentos, cuenta cambios y purga', () => {
  const r = parseGcode(P2S_GCODE);
  close(r.grams, 50.02);
  assert.equal(r.filaments.length, 2);
  close(r.filaments[1].grams, 12);
  assert.equal(r.filaments[1].color, '#161616');
  assert.equal(r.changes, 3);
  close(r.purgeGrams, (120 + 150 + 120 + 20) * G_PER_MM);
});

test('purga estilo X1/P1: extrusiones entre FLUSH_START y FLUSH_END', () => {
  const g = `; filament_density: 1.24,1.24
; filament_diameter: 1.75,1.75
M83
M620 S0A
T0
G1 X1 E3
M620 S1A
G92 E0
; FLUSH_START
G1 E23.7 F300
G1 E10 F50
; FLUSH_END
G1 E-2 F1800
G1 E2 F300
M621 S1A
`;
  const r = scanToolChanges(g);
  assert.equal(r.changes, 1);
  close(r.purgeGrams, 33.7 * G_PER_MM);
});

test('.gcode.3mf: slice_info para tiempo/peso y G-code de la placa para cambios de color', () => {
  const slice = `<config><plate><metadata key="index" value="1"/><metadata key="prediction" value="5104"/><metadata key="weight" value="50.02"/>
    <filament id="1" type="PLA" color="#FFFFFF" used_g="38.02"/><filament id="2" type="PLA" color="#161616" used_g="12.00"/></plate></config>`;
  const zip = zipSync({ 'Metadata/slice_info.config': strToU8(slice), 'Metadata/plate_1.gcode': strToU8(P2S_GCODE) });
  const r = parse3MF(zip.buffer);
  close(r.sliced.grams, 50.02);
  assert.equal(r.sliced.changes, 3);
  assert.ok(r.sliced.purgeGrams > 1);
  close(r.sliced.prepHours, (12 * 60 + 34) / 3600);   // 1h25m4s − 1h12m30s
});

test('relleno: G-code (Bambu y Prusa) y project_settings del 3MF', () => {
  close(infillFrom('; sparse_infill_density = 15%'), 0.15);
  close(infillFrom('; fill_density = 35%'), 0.35);
  assert.equal(infillFrom('G28'), null);
  const { positions } = box(10, 10, 10);
  const tri = [];
  for (let i = 0; i < positions.length; i += 3) tri.push(`<vertex x="${positions[i]}" y="${positions[i + 1]}" z="${positions[i + 2]}"/>`);
  const n = tri.length;
  const model = `<model><resources><object id="1" type="model"><mesh><vertices>${tri.join('')}</vertices><triangles>${Array.from({ length: n / 3 }, (_, k) => `<triangle v1="${3 * k}" v2="${3 * k + 1}" v3="${3 * k + 2}"/>`).join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`;
  const zip = zipSync({ '3D/3dmodel.model': strToU8(model), 'Metadata/project_settings.config': strToU8('{"sparse_infill_density": "25%", "layer_height": "0.2"}') });
  const r = parse3MF(zip.buffer);
  assert.equal(r.sliced, null);
  close(r.infill, 0.25);
});
