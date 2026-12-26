/* =================================================================
   PayTrack design system: one source for the admin app, the
   staff sign-in and the employee portal.

   Look: soft lavender canvas, white rounded cards with gentle
   violet-tinted shadows, a violet primary and a pink accent for
   feature cards. Poppins for text, IBM Plex Mono for IDs and times.

   Existing markup uses Tailwind's palette names (blue-600, slate-200,
   …). They are remapped here so the whole app changes in one place.
   Must load right after the Tailwind CDN script.
   ================================================================= */
(function () {
  // Cool lavender greys: canvas, text, hairlines
  var mist = {
    50: '#f7f7fc', 100: '#f0f0f8', 200: '#e5e5f1', 300: '#cfcfe0', 400: '#a6a6bf',
    500: '#7e7e99', 600: '#5f5f7a', 700: '#45455e', 800: '#2d2d45', 900: '#202036', 950: '#161627'
  };
  // Primary: violet
  var violet = {
    50: '#f4f2fe', 100: '#e9e5fc', 200: '#d5cdf8', 300: '#b8aaf1', 400: '#9986e7', 500: '#7f6adc',
    600: '#6c57d0', 700: '#5b47b9', 800: '#4a3b95', 900: '#3c3178', 950: '#251e4b'
  };
  // Accent: pink
  var pink = {
    50: '#fef1f6', 100: '#fde3ec', 200: '#fac6d9', 300: '#f6a0bd', 400: '#f07ea4', 500: '#e9618d',
    600: '#d94a7a', 700: '#b83a64', 800: '#942f52', 900: '#782845', 950: '#481427'
  };
  var green = {
    50: '#ecfbf3', 100: '#d3f5e2', 200: '#a8eac6', 300: '#72d9a4', 400: '#43c482', 500: '#26ad69',
    600: '#1c8f55', 700: '#197246', 800: '#185b3a', 900: '#154b31', 950: '#082a1b'
  };
  var amber = {
    50: '#fff8eb', 100: '#feedc7', 200: '#fdd98a', 300: '#fcc14d', 400: '#fbab24', 500: '#f08c0b',
    600: '#d46a06', 700: '#b04b09', 800: '#8f3a0f', 900: '#763010', 950: '#441704'
  };
  var red = {
    50: '#fef2f2', 100: '#fde3e3', 200: '#fccbcb', 300: '#f9a6a6', 400: '#f37474', 500: '#e84a4a',
    600: '#d33030', 700: '#b12525', 800: '#922323', 900: '#792323', 950: '#420e0e'
  };

  window.tailwind = window.tailwind || {};
  window.tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        fontFamily: {
          sans: ['Poppins', 'system-ui', '-apple-system', 'sans-serif'],
          mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
        },
        maxWidth: { app: '1400px' },
        colors: {
          slate: mist, gray: mist, zinc: mist, neutral: mist, stone: mist,
          blue: violet, indigo: violet, violet: violet, purple: violet, sky: violet, cyan: violet, teal: violet,
          pink: pink, fuchsia: pink, rose: pink,
          emerald: green, green: green, lime: green,
          amber: amber, yellow: amber, orange: amber,
          red: red
        },
        borderRadius: { sm: '6px', DEFAULT: '8px', md: '10px', lg: '14px', xl: '18px', '2xl': '22px', '3xl': '28px' },
        boxShadow: {
          sm: '0 2px 8px -4px rgb(76 64 170 / .14)',
          DEFAULT: '0 6px 18px -10px rgb(76 64 170 / .22)',
          md: '0 10px 28px -14px rgb(76 64 170 / .26)',
          lg: '0 18px 40px -18px rgb(76 64 170 / .32)',
          xl: '0 28px 64px -24px rgb(40 32 110 / .40)',
          '2xl': '0 28px 64px -24px rgb(40 32 110 / .40)'
        },
        fontWeight: { bold: '600', extrabold: '700' }
      }
    }
  };
})();

/* Line icons shared by the admin app and the portal */
var ICONS = {
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.2c2.3.2 4 1.8 4.7 4.8"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>',
  cash: '<rect x="3" y="6" width="18" height="12" rx="3"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>',
  chat: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M8.5 10.5h7"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  chart: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 16v-4M12 16V8M15.5 16v-6"/>',
  pulse: '<path d="M3 12h4l2.5-6 5 12L17 12h4"/>',
  building: '<path d="M5 20V6.5l7-3 7 3V20"/><path d="M9.5 20v-4h5v4M9 9.5h.01M15 9.5h.01M9 13h.01M15 13h.01"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-3.6 3.8-5.5 7-5.5s6 1.9 7 5.5"/>',
  sliders: '<path d="M5 7h8M17 7h2M5 17h2M11 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  inbox: '<path d="M4 13h4l1.5 3h5L16 13h4"/><path d="M4 13 6.5 5h11L20 13v6H4v-6Z"/>',
  check: '<path d="M5 12.5 10 17l9-10"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plane: '<path d="M3 13.5 21 6l-4.5 14-4-5.5L3 13.5Z"/><path d="m12.5 14.5 4-4"/>',
  sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/>',
  dots: '<circle cx="12" cy="5.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="18.5" r="1"/>'
};
function icon(name, cls) {
  return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}
