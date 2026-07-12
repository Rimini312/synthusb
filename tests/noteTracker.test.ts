/**
 * Pruebas del NoteTracker y del parser MIDI.
 * Ejecutar con: npm test
 * Sin framework: aserciones simples ejecutables en Node.
 */
import { NoteTracker, type EngineSink } from "../src/midi/noteTracker";
import { parseMidi } from "../src/midi/manager";
import type { MidiEvent } from "../src/midi/types";

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    console.error(`  ✗ FALLO: ${msg}`);
    failures++;
  }
}

interface Call { op: string; id?: number; note?: number; scale?: number }

function makeHarness() {
  const calls: Call[] = [];
  const sink: EngineSink = {
    voiceOn: (id, note) => calls.push({ op: "on", id, note }),
    voiceRelease: (id, _w, scale) => calls.push({ op: "release", id, scale }),
    voiceKill: (id) => calls.push({ op: "kill", id }),
    controlChange: () => {},
    pitchBend: () => {},
    channelPressure: () => {},
    polyAftertouch: () => {},
    allSoundOff: () => calls.push({ op: "allSoundOff" }),
  };
  let now = 0;
  const tracker = new NoteTracker(sink, () => now);
  const ev = (partial: Partial<MidiEvent> & { kind: MidiEvent["kind"] }): void => {
    now += 0.01;
    tracker.handle({
      raw: new Uint8Array(0), channel: 0, hrTime: now * 1000, audioTime: now,
      deviceId: "test", ...partial,
    } as MidiEvent);
  };
  return { calls, tracker, ev };
}

console.log("Parser MIDI:");
{
  const on = parseMidi(new Uint8Array([0x90, 60, 100]), 0, 0, "t");
  assert(on.kind === "noteOn" && on.note === 60 && on.velocity === 100, "Note On parseado");
  const zero = parseMidi(new Uint8Array([0x90, 60, 0]), 0, 0, "t");
  assert(zero.kind === "noteOff", "Note On velocidad 0 → Note Off");
  const off = parseMidi(new Uint8Array([0x80, 60, 40]), 0, 0, "t");
  assert(off.kind === "noteOff" && off.releaseVelocity === 40, "Release velocity conservada");
  const bendMax = parseMidi(new Uint8Array([0xe0, 0x7f, 0x7f]), 0, 0, "t");
  assert(bendMax.bend14 === 8191, "Pitch bend 14 bits máximo = +8191");
  const bendCenter = parseMidi(new Uint8Array([0xe0, 0x00, 0x40]), 0, 0, "t");
  assert(bendCenter.bend14 === 0, "Pitch bend centro = 0");
  const unk = parseMidi(new Uint8Array([0xf8]), 0, 0, "t");
  assert(unk.raw.length === 1 && unk.raw[0] === 0xf8, "Bytes crudos conservados en mensajes de sistema");
}

console.log("Pedal sustain (CC64):");
{
  const { calls, ev } = makeHarness();
  ev({ kind: "controlChange", controller: 64, value: 127 }); // pedal pisado
  ev({ kind: "noteOn", note: 60, velocity: 100 });
  ev({ kind: "noteOff", note: 60, releaseVelocity: 64 });    // tecla soltada
  assert(!calls.some((c) => c.op === "release"), "Tecla soltada con pedal → NO se libera");
  ev({ kind: "noteOn", note: 64, velocity: 100 });           // otra tecla sigue pulsada
  ev({ kind: "controlChange", controller: 64, value: 0 });   // soltar pedal
  const releases = calls.filter((c) => c.op === "release");
  assert(releases.length === 1, "Al soltar pedal se libera SOLO la nota sostenida");
  const onCalls = calls.filter((c) => c.op === "on");
  assert(releases[0].id === onCalls[0].id, "…y es exactamente la nota que estaba en pedal");
}

console.log("Medio pedal:");
{
  const { calls, ev } = makeHarness();
  ev({ kind: "controlChange", controller: 64, value: 127 });
  ev({ kind: "noteOn", note: 60, velocity: 100 });
  ev({ kind: "noteOff", note: 60, releaseVelocity: 64 });
  ev({ kind: "controlChange", controller: 64, value: 30 }); // zona parcial
  const rel = calls.find((c) => c.op === "release");
  assert(rel !== undefined && rel.scale! > 1 && rel.scale! < 4.1, `Release alargado en zona parcial (x${rel?.scale?.toFixed(2)})`);
}

console.log("Sostenuto (CC66):");
{
  const { calls, ev } = makeHarness();
  ev({ kind: "noteOn", note: 48, velocity: 90 });            // pulsada ANTES del pedal
  ev({ kind: "controlChange", controller: 66, value: 127 }); // sostenuto captura C3
  ev({ kind: "noteOn", note: 55, velocity: 90 });            // pulsada DESPUÉS
  ev({ kind: "noteOff", note: 48 });
  ev({ kind: "noteOff", note: 55 });
  const rels1 = calls.filter((c) => c.op === "release");
  assert(rels1.length === 1, "Solo se libera la nota NO capturada por sostenuto");
  ev({ kind: "controlChange", controller: 66, value: 0 });
  assert(calls.filter((c) => c.op === "release").length === 2, "Al soltar sostenuto se libera la capturada");
}

console.log("Notas repetidas y atascadas:");
{
  const { calls, ev, tracker } = makeHarness();
  ev({ kind: "noteOn", note: 60, velocity: 100 });
  ev({ kind: "noteOn", note: 60, velocity: 80 }); // repetida sin Note Off
  assert(calls.filter((c) => c.op === "on").length === 2, "Nota repetida crea voz nueva");
  assert(calls.filter((c) => c.op === "release").length === 1, "…y libera la voz anterior");
  ev({ kind: "noteOff", note: 60 });
  assert(tracker.activeNotes().length === 0, "Sin notas activas tras Note Off");
  ev({ kind: "noteOff", note: 72 }); // Note Off huérfano
  assert(true, "Note Off huérfano no lanza excepción");
  ev({ kind: "noteOn", note: 40, velocity: 90 });
  tracker.panic();
  assert(tracker.activeNotes().length === 0, "Pánico limpia todo el estado");
  assert(calls.some((c) => c.op === "allSoundOff"), "Pánico ordena All Sound Off al motor");
}

console.log("Suspensión / pérdida de foco:");
{
  const { ev, tracker } = makeHarness();
  ev({ kind: "noteOn", note: 60, velocity: 90 });
  ev({ kind: "controlChange", controller: 64, value: 127 });
  ev({ kind: "noteOn", note: 64, velocity: 90 });
  tracker.releasePhysicallyHeld();
  const states = tracker.activeNotes().map((n) => n.state);
  assert(states.every((s) => s === "sustained"), "Teclas pulsadas pasan a sostenidas por pedal (no se cortan colas)");
  ev({ kind: "controlChange", controller: 64, value: 0 });
  assert(tracker.activeNotes().length === 0, "…y se liberan al soltar el pedal: cero notas atascadas");
}

console.log("");
if (failures > 0) {
  console.error(`${failures} prueba(s) fallida(s).`);
  process.exit(1);
}
console.log("Todas las pruebas pasan.");
