const paths = {
  home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  book:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1z"/><path d="M12 5v15"/>',
  chart:'<path d="M4 20h17M5 16V9h3v7M11 16V4h3v12M17 16v-6h3v6"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M21 20v-3a6 6 0 0 0-4-5"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  file:'<path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8M8 16h6"/>',
  play:'<path d="m9 5 11 7-11 7z"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor" stroke="none"/><circle cx="16" cy="17" r="3" fill="currentColor" stroke="none"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  sparkles:'<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4zM20 2v4M18 4h4"/>',
  briefcase:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12c6 3 12 3 18 0M10 13h4v3h-4z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  message:'<path d="M21 15a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3zM7 8h10M7 12h7"/>',
  leaf:'<path d="M20 3C9 2 2 7 5 15c8 6 16-2 15-12zM3 21 16 8M9 15v-5M12 12h5"/>',
  temple:'<path d="m3 8 9-5 9 5zM3 21h18M4 18h16M6 9v8M10 9v8M14 9v8M18 9v8"/>',
  mountain:'<path d="m2 20 8-16 4 8 3-5 5 13zM7 10l3 2 2-2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.1"/>',
  eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  shield:'<path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6zM8 12l3 3 5-6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18"/>',
  trophy:'<path d="M8 3h8v8a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4M16 5h4v3a4 4 0 0 1-4 4M12 15v5M8 21h8"/>',
};

export function icon(name, size = 20) { return `<span class="icon" aria-hidden="true"><svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.book}</svg></span>`; }

export function laurel() { return '<svg class="brand-mark" width="36" height="51" viewBox="0 0 36 51" fill="none" aria-hidden="true"><path d="M30 48C7 41 3 22 21 3" stroke="currentColor" stroke-width="1.2"/><g fill="currentColor"><ellipse cx="17" cy="8" rx="2.6" ry="6" transform="rotate(25 17 8)"/><ellipse cx="11" cy="16" rx="2.6" ry="6" transform="rotate(-10 11 16)"/><ellipse cx="8" cy="25" rx="2.8" ry="6" transform="rotate(-30 8 25)"/><ellipse cx="10" cy="34" rx="2.8" ry="6" transform="rotate(-45 10 34)"/><ellipse cx="17" cy="42" rx="2.8" ry="6" transform="rotate(-60 17 42)"/><ellipse cx="21" cy="14" rx="2.5" ry="6" transform="rotate(58 21 14)"/><ellipse cx="17" cy="23" rx="2.5" ry="6" transform="rotate(65 17 23)"/><ellipse cx="19" cy="32" rx="2.7" ry="6" transform="rotate(60 19 32)"/><ellipse cx="25" cy="39" rx="2.5" ry="5" transform="rotate(50 25 39)"/></g></svg>'; }
