import { defineConfig } from "vite";

// base: "./" → todas las rutas del bundle son relativas.
// Esto permite servir la app desde https://usuario.github.io/repositorio/
// sin configurar nada más.
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    sourcemap: true,
  },
});
