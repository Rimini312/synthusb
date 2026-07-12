# Onda Studio — Etapa 1: base funcional

Instrumento MIDI web instalable como PWA, pensado para Android de gama media (Galaxy A25/A26) con un Roland GO:PIANO conectado por USB.

**Estado del proyecto: Etapa 1 de 8, completa y comprobable.** Este README es honesto sobre lo que existe y lo que no. No hay botones falsos: todo lo que ves en la interfaz funciona.

## Qué funciona hoy (real y verificable)

- **Web MIDI completo**: Note On/Off, velocidad de pulsación y de liberación, pitch bend a 14 bits, aftertouch de canal y polifónico, program change y todos los CC. Los mensajes no reconocidos conservan sus bytes crudos para versiones futuras.
- **Timestamps vinculados al reloj de audio**: los eventos MIDI se convierten de `performance.now()` al reloj del `AudioContext` mediante `getOutputTimestamp()` con filtrado por mediana (`src/midi/clock.ts`). Compensación de latencia de entrada configurable.
- **Pedales correctos**: CC64 con medio pedal (release proporcional al valor parcial), CC66 sostenuto con captura de notas, CC67 soft/una corda (reduce velocidad y oscurece el timbre). La lógica vive en un solo sitio (`NoteTracker`) y servirá igual para todos los motores futuros.
- **Prevención de notas atascadas**: Note On con velocidad 0, notas repetidas con ID de voz propio, Note Off huérfanos, All Notes Off / All Sound Off / Reset Controllers, botón de pánico, limpieza al desconectar MIDI, al cambiar de preset y al suspender la app, timeout de seguridad opcional (desactivado por defecto para no cortar notas largas legítimas). **Cubierto por 20 pruebas automatizadas** (`npm test`).
- **Motor sustractivo polifónico real**: 2 osciladores, filtro con envolvente, key-tracking y apertura por velocidad, ADSR, vibrato por mod wheel/aftertouch, robo de voces inteligente (primero voces en release), delay y reverb por convolución con IR sintetizada. 4 presets de fábrica como datos JSON.
- **Detección de capacidades del dispositivo**: la app muestra qué transmite realmente tu teclado (release velocity, aftertouch, medio pedal, CCs) observando el tráfico, sin suposiciones.
- **Diagnóstico**: monitor MIDI en vivo, notas activas con su estado (pulsada/pedal/sostenuto), info de audio y latencia, pruebas sin teclado (acorde, secuencia, pedal, polifonía) e informe exportable en JSON.
- **Modo sin teclado**: teclado táctil multitáctil con velocidad por posición vertical, mapeo QWERTY (A–K, Z/X octava, espacio = sustain con latch).
- **PWA offline**: manifest, Service Worker cache-first, iconos generados localmente, rutas relativas listas para GitHub Pages.
- **Bus maestro con headroom** y limitador de seguridad anti-clipping (no es el limitador del máster: eso es Etapa 6), medidor de nivel con aviso de saturación.

## Qué NO existe todavía (limitaciones honestas)

- **No hay grabación MIDI ni piano roll** (Etapa 4). Tocar sí; grabar todavía no.
- **No hay piano multisampleado**. Requiere un banco de muestras real y con licencia clara; simularlo con osciladores contradiría la especificación. Por eso el preset "piano" de la Etapa 1 es un piano eléctrico honesto ("Nocturno EP"), no un falso "Clean Grand".
- **Solo existe el motor sustractivo**. FM, wavetable, granular, modelado físico, etc. son Etapa 2. La interfaz `Engine` común ya está definida y el motor actual la cumple, así que se añadirán sin tocar el tracker ni la UI.
- **No hay arpegiador** (Etapa 3), **ni mezclador multipista, render offline, auto-máster ni exportación de audio** (Etapas 5–7).
- **No hay IndexedDB todavía**: los ajustes usan localStorage. IndexedDB llega con proyectos y clips (Etapa 4).
- El DSP corre en el **grafo nativo de Web Audio**, no en AudioWorklet propio. Decisión deliberada para la Etapa 1: los nodos nativos corren en el hilo de audio con latencia mínima y CPU baja en gama media. AudioWorklet/WASM entran con los motores que lo necesiten (Etapa 2).
- La **medición de latencia** muestra `baseLatency`/`outputLatency` reportadas por el navegador; una medición de ida y vuelta con micrófono queda para más adelante.
- **Firefox no soporta Web MIDI** de forma estable; usa Chrome/Edge en Android. La app lo detecta y lo indica en Diagnóstico.

## Instalación y desarrollo

```bash
npm install
npm run dev        # desarrollo en http://localhost:5173
npm test           # pruebas del tracker y el parser MIDI
npm run build      # tsc estricto + build de producción en dist/
npm run preview    # sirve dist/ localmente
```

## Deploy a GitHub Pages

1. Crea un repositorio y sube el proyecto.
2. `npm run build` genera `dist/` con **rutas relativas** (`base: "./"` en `vite.config.ts`): funciona en `https://usuario.github.io/repositorio/` sin cambios.
3. Publica `dist/` en la rama `gh-pages` (por ejemplo `npx gh-pages -d dist`, o una GitHub Action que haga build y suba `dist/`).
4. En Settings → Pages, selecciona la rama `gh-pages`.
5. Al publicar una versión nueva, **cambia `CACHE_VERSION` en `public/sw.js`** para invalidar el caché offline anterior.

Web MIDI requiere HTTPS: GitHub Pages lo cumple.

## Checklist GO:PIANO (Android)

1. Conecta el GO:PIANO al teléfono con un cable USB OTG (el GO:PIANO es dispositivo MIDI class-compliant: no necesita drivers).
2. Enciende el piano **antes** de abrir la app (o usa el selector de dispositivo: hay reconexión automática).
3. Abre la app en Chrome y acepta el permiso MIDI.
4. Toca una tecla: el punto cian de la cabecera debe parpadear y en Diagnóstico verás los eventos.
5. Pisa el pedal: la barra ámbar vertical de la cabecera debe subir. Nota: el pedal incluido del GO:PIANO es de tipo interruptor (0/127); la app soporta medio pedal si conectas un pedal continuo compatible.
6. Comprueba en "Capacidades detectadas" qué transmite realmente tu unidad.
7. Si algo suena mal: botón PÁNICO, y exporta el informe de diagnóstico para depurar.

## Checklist Android (A25/A26)

- Instala como PWA ("Añadir a pantalla de inicio") para pantalla completa.
- Tras la primera carga, activa el modo avión y verifica que la app abre: debe funcionar offline.
- Con auriculares o DAC USB la latencia de salida baja; la app usa `latencyHint: "interactive"` y el sample rate nativo del dispositivo (sin resampleos).
- Deja sonar un pad, bloquea la pantalla y desbloquea: no debe quedar ninguna nota atascada (las teclas "pulsadas" se liberan de forma segura al suspender).

## Arquitectura

```
src/
  midi/
    types.ts        Eventos con bytes crudos siempre conservados
    clock.ts        Sincronización performance.now() ↔ reloj de audio
    manager.ts      Web MIDI, parseo, reconexión, detección de capacidades
    noteTracker.ts  Estados de nota, pedales, prevención de notas atascadas
  audio/
    context.ts      AudioContext ÚNICO compartido
    masterBus.ts    Headroom + limitador de seguridad + medidor
    engines/
      types.ts      Interfaz Engine + esquema de presets (contrato de todas las etapas)
      subtractive/  Motor de la Etapa 1 + presets JSON
  state/settings.ts Ajustes persistidos
  ui/               Shell, teclado táctil/QWERTY, diagnóstico
tests/              Pruebas del tracker y el parser
scripts/            Generador de iconos PNG sin dependencias
```

**Decisiones técnicas registradas:**

- *Pedal en el tracker, no en el motor*: la lógica de CC64/66/67 se resuelve una sola vez y todos los motores futuros la heredan gratis; el motor solo recibe órdenes de voz (`voiceOn/voiceRelease/voiceKill`).
- *Teclado táctil por `MidiManager.inject()`*: los eventos sintéticos recorren exactamente el mismo camino que el MIDI real, así que las pruebas manuales ejercitan el sistema completo.
- *Reverb por convolución con IR sintetizada*: reverb real (no un truco), sin descargar muestras, con coste de CPU aceptable en gama media.
- *Sin framework de UI*: DOM directo + CSS. En una app de una pantalla por pestaña, un framework solo añadiría peso al bundle y al arranque en móvil.

## Cómo añadir un preset (hoy)

Añade un objeto a `src/audio/engines/subtractive/presets.ts` siguiendo el esquema `EnginePreset`. En la Etapa 2 los presets pasarán a archivos JSON independientes cargados bajo demanda, con importación/exportación desde la interfaz.

## Licencias

- Código: MIT (ver LICENSE).
- Iconos: generados por `scripts/make-icons.mjs`, sin recursos de terceros.
- No hay muestras de audio en la Etapa 1. Cuando se añada el piano multisampleado (Etapa 2), sus licencias se documentarán aquí explícitamente antes de incluirlo.
