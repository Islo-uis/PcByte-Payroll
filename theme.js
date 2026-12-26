/* =================================================================
   PayTrack design system: one source for the admin app, the
   staff sign-in and the employee portal.

   Look: plain and quiet, like a well-kept ledger.
   - IBM Plex Sans for text, IBM Plex Mono for IDs, times and codes
   - warm paper neutrals instead of cool blue-grey
   - ink is the only accent: primary buttons, links, selection
   - colour is kept for meaning only: green = paid / approved,
     ochre = needs a look, oxblood = errors / deductions
   - flat surfaces with hairline borders, small radii, no gradients

   Existing markup uses Tailwind's palette names (blue-600, violet-100,
   …). They are remapped here so the whole app changes in one place.
   Must load right after the Tailwind CDN script.
   ================================================================= */
(function () {
  function v(name) { return 'rgb(var(' + name + ') / <alpha-value>)'; }

  // Warm neutrals: page, text, borders
  var paper = {
    50: '#f7f6f3', 100: '#efeee9', 200: '#e3e1da', 300: '#cfccc3', 400: '#a29e93',
    500: '#78746a', 600: '#5b5850', 700: '#43413b', 800: '#2b2a26', 900: '#1d1c19', 950: '#141412'
  };

  // Ink: the one accent. 500–700 flip in dark mode (see theme.css), so a
  // primary button stays the strongest thing on screen in both themes.
  var ink = {
    50: '#f3f2ee', 100: '#e8e6e0', 200: '#d5d2c9', 300: '#c9c5bb', 400: '#a29e93',
    500: v('--ink-500'), 600: v('--ink-600'), 700: v('--ink-700'),
    800: '#2b2a26', 900: '#1d1c19', 950: '#161614'
  };

  // Meaning-only colours, muted so they don't shout
  var green = {
    50: '#eef4ef', 100: '#dbe9de', 200: '#b8d3bf', 300: '#8ab59a', 400: '#5e9474', 500: '#417a59',
    600: '#336448', 700: '#2a523b', 800: '#21412f', 900: '#1a3426', 950: '#0f1f16'
  };
  var ochre = {
    50: '#faf4e8', 100: '#f3e6c9', 200: '#e8cf98', 300: '#dab268', 400: '#c99843', 500: '#b3802b',
    600: '#966722', 700: '#78511e', 800: '#61421d', 900: '#50371b', 950: '#2d1d0c'
  };
  var oxblood = {
    50: '#faf0ee', 100: '#f3ddd9', 200: '#e7bbb4', 300: '#d6928a', 400: '#c26a60', 500: '#a94c41',
    600: '#913c33', 700: '#77312a', 800: '#612923', 900: '#50231e', 950: '#2c110e'
  };

  window.tailwind = window.tailwind || {};
  window.tailwind.config = {
    darkMode: 'class',
    theme: {
      extend: {
        fontFamily: {
          sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
          mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace']
        },
        maxWidth: { app: '1400px' },
        colors: {
          slate: paper, gray: paper, zinc: paper, neutral: paper, stone: paper,
          blue: ink, indigo: ink, violet: ink, purple: ink, sky: ink, cyan: ink, teal: ink, fuchsia: ink, pink: ink,
          emerald: green, green: green, lime: green,
          amber: ochre, yellow: ochre, orange: ochre,
          red: oxblood, rose: oxblood
        },
        borderRadius: { sm: '3px', DEFAULT: '4px', md: '5px', lg: '6px', xl: '8px', '2xl': '10px', '3xl': '12px' },
        boxShadow: {
          sm: '0 0 #0000', DEFAULT: '0 0 #0000', md: '0 0 #0000',
          lg: '0 12px 32px -16px rgb(20 18 14 / .22)',
          xl: '0 24px 56px -24px rgb(20 18 14 / .32)',
          '2xl': '0 24px 56px -24px rgb(20 18 14 / .32)'
        },
        fontWeight: { bold: '600', extrabold: '650' }
      }
    }
  };
})();
