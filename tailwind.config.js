const brandScale = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map(n => [n, `rgb(var(--brand-${n}) / <alpha-value>)`])
);

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}", // ¡Esta línea es clave!
  ],
  theme: {
    extend: {
      fontFamily: {
        // Texto: Inter. Títulos y cifras: Chakra Petch (angulosa). Ver src/index.css.
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Chakra Petch"', '"Inter Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Marca: sigue el tema elegido (ver src/index.css). `emerald-*` queda como alias para no tocar cada pantalla.
        emerald: brandScale,
        brand: brandScale,
        // Verde "de estado" (ganado, confirmado): un paso más oscuro para que el texto pase el contraste 4.5:1.
        green: {
          50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 300: '#86efac', 400: '#4ade80',
          500: '#16a34a', 600: '#15803d', 700: '#166534', 800: '#14532d', 900: '#052e16',
        },
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
    require('@tailwindcss/aspect-ratio'),
    require('@tailwindcss/typography'),
    // 'tailwindcss-children' no es un plugin oficial común, asegúrate de que lo necesitas y de que está instalado.
  ],
}