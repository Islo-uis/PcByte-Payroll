/* =================================================================
   Byte Plus design system: one source for the admin app, the
   sign-in and the employee portal.

   Byte Plus by PcByte. Layout follows a CRM workspace: navy chrome
   (top bar and side nav), a light blue-grey canvas, white cards with
   blue-grey hairlines and uppercase table headers. Colour comes from
   the PcByte gear logo: royal blue #0b54c4 for actions and links,
   orange #fc6609 as the accent, gear navy #1a2b47 for the chrome. Lexend Deca for text. Flat line icons inline with text.

   Existing markup uses Tailwind's palette names (blue-600, slate-200,
   …). They are remapped here so the whole app changes in one place:
   blue/indigo/violet/sky → brand blue, pink/orange → logo orange,
   cyan/teal → teal, slate & friends → blue-grey neutrals. Must load right after the
   Tailwind CDN script.
   ================================================================= */
(function () {
  var grey = {
    50: '#f5f8fa', 100: '#eaf0f6', 200: '#dfe3eb', 300: '#cbd6e2', 400: '#7c98b6',
    500: '#516f90', 600: '#425b76', 700: '#33475b', 800: '#2a3b52', 900: '#1a2b47', 950: '#111d31'
  };
  // Byte Plus brand blue, sampled from the PcByte gear logo.
  var brand = {
    50: '#eef4fd', 100: '#d8e6fb', 200: '#b3cdf6', 300: '#7fa9ee', 400: '#4a84e3', 500: '#1f66d6',
    600: '#0b54c4', 700: '#0944a0', 800: '#0b3a82', 900: '#0e3166', 950: '#0b1f40'
  };
  // Accent orange, from the logo's circuit traces and swoosh.
  var orange = {
    50: '#fff4ec', 100: '#ffe4d0', 200: '#ffc59f', 300: '#ffa063', 400: '#fd8034', 500: '#fc6609',
    600: '#e05400', 700: '#b84402', 800: '#92380a', 900: '#76300c', 950: '#401604'
  };
  var teal = {
    50: '#e5f5f8', 100: '#c7eaf0', 200: '#9bd8e3', 300: '#6cc5d4', 400: '#3ab2c5', 500: '#00a4bd',
    600: '#0091ae', 700: '#007a8c', 800: '#00616f', 900: '#004a55', 950: '#002a31'
  };
  var green = {
    50: '#e5f8f6', 100: '#c8f0ea', 200: '#99e3d8', 300: '#5fd3c2', 400: '#2ac7b0', 500: '#00bda5',
    600: '#00a38d', 700: '#00806e', 800: '#006657', 900: '#004f44', 950: '#002e28'
  };
  var amber = {
    50: '#fef8f0', 100: '#fcebd0', 200: '#f9d9a2', 300: '#f5c26b', 400: '#f2b04a', 500: '#e8a33a',
    600: '#c7832a', 700: '#9a6516', 800: '#7a4f12', 900: '#5e3d0f', 950: '#352207'
  };
  var red = {
    50: '#fdedee', 100: '#fbd9db', 200: '#f8b4b7', 300: '#f5868b', 400: '#f26b71', 500: '#f2545b',
    600: '#d94c53', 700: '#b83e44', 800: '#943237', 900: '#73272b', 950: '#3f1517'
  };

  window.tailwind = window.tailwind || {};
  window.tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        fontFamily: {
          sans: ['"Lexend Deca"', 'system-ui', '-apple-system', 'sans-serif'],
          mono: ['"Roboto Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
        },
        maxWidth: { app: '1440px' },
        colors: {
          slate: grey, gray: grey, zinc: grey, neutral: grey, stone: grey,
          blue: brand, indigo: brand, violet: brand, purple: brand, sky: brand,
          pink: orange, fuchsia: orange, accent: orange,
          cyan: teal, teal: teal, rose: red,
          emerald: green, green: green, lime: green,
          amber: amber, yellow: amber, orange: orange,
          red: red
        },
        borderRadius: { sm: '3px', DEFAULT: '3px', md: '3px', lg: '4px', xl: '6px', '2xl': '8px', '3xl': '10px' },
        boxShadow: {
          sm: '0 1px 2px rgb(33 51 67 / .06)', DEFAULT: '0 1px 3px rgb(33 51 67 / .08)', md: '0 2px 6px rgb(33 51 67 / .08)',
          lg: '0 4px 16px -2px rgb(33 51 67 / .16)',
          xl: '0 12px 32px -8px rgb(33 51 67 / .28)',
          '2xl': '0 12px 32px -8px rgb(33 51 67 / .28)'
        },
        fontWeight: { bold: '600', extrabold: '600' }
      }
    }
  };
})();

/* Flat line icons shared by the admin app and the portal */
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
  alert: '<path d="M12 4 3 19.5h18L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
  file: '<path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5v4h4M10 12h5M10 15.5h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  ticket: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4V7.5Z"/><path d="M14 6v12" stroke-dasharray="1.6 2"/>',
  wifi: '<path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.7a7.5 7.5 0 0 1 11 0M9.5 15.8a3.2 3.2 0 0 1 5 0"/><path d="M12 19h.01"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>',
  sms: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>',
  zap: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z"/>',
  layers: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5 12 4Z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>',
  board: '<rect x="3.5" y="4.5" width="5" height="15" rx="1.5"/><rect x="10.5" y="4.5" width="5" height="10" rx="1.5"/><rect x="17.5" y="4.5" width="3" height="7" rx="1.5"/>',
  archive: '<rect x="3.5" y="4.5" width="17" height="4" rx="1.2"/><path d="M5 8.5V19h14V8.5M10 12.5h4"/>',
  send: '<path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4 17-6.5Z"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/>',
  pause: '<circle cx="12" cy="12" r="8"/><path d="M10 9v6M14 9v6"/>',
  play: '<circle cx="12" cy="12" r="8"/><path d="m10.5 9 4.5 3-4.5 3V9Z"/>',
  flag: '<path d="M6 21V4M6 4.5h10.5l-2 4 2 4H6"/>',
  tag: '<path d="M4 4h7.5l8.5 8.5-7.5 7.5L4 11.5V4Z"/><path d="M8.5 8.5h.01"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  router: '<rect x="3.5" y="12.5" width="17" height="6" rx="2"/><path d="M7.5 15.5h.01M11 15.5h.01M15.5 12.5 18 6M8.5 12.5 6 6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
  dots: '<circle cx="12" cy="5.5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="18.5" r="1"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  printer: '<path d="M7 8V4h10v4"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 13h10v7H7z"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5l-8.5 8.5a2.1 2.1 0 0 1-3-3l8.5-8.5a4 4 0 0 0-2-2Z" transform="translate(-1 -1)"/>',
  sort: '<path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  shield: '<path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6l-7-2.5Z"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  signal: '<path d="M5 19v-3M9.5 19v-6M14 19v-9M18.5 19V5"/>',
  box: '<path d="m12 3.5 8 4v9l-8 4-8-4v-9l8-4Z"/><path d="m4 7.5 8 4 8-4M12 11.5v9"/>',
  cart: '<path d="M3.5 4.5h2.2l2.1 10.5h10.4l1.8-7.5H6.6"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>',
  swap: '<path d="M4 8h14M14.5 4.5 18 8l-3.5 3.5M20 16H6M9.5 12.5 6 16l3.5 3.5"/>',
  map: '<path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2Z"/><path d="M9 4.5v13M15 6.5v13"/>'
};
function icon(name, cls) {
  return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}
