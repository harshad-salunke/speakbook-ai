// SpeakBook AI — line icon set (24×24, stroke). No emoji anywhere in the UI.
const P = {
  logo: '<rect x="3.5" y="3" width="13" height="18" rx="2"/><path d="M7.5 8h5M7.5 12h3M7.5 16h4"/><path d="M19.5 9v6M22 10.5v3"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/>',
  speaker: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
  home: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
  registers: '<path d="M5 3.5h11a2 2 0 0 1 2 2v15H7a2 2 0 0 1-2-2z"/><path d="M5 18.5a2 2 0 0 1 2-2h11M9 8h5M9 11.5h5"/>',
  reports: '<path d="M14 3H6.5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V7.5z"/><path d="M14 3v4.5h4.5M9 17v-3M12 17v-6M15 17v-4"/>',
  settings: '<path d="M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1"/><circle cx="15" cy="6.5" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  left: '<path d="m14.5 6-6 6 6 6"/>',
  arrow: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
  speakerOff: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/>',
  truck: '<path d="M2.5 6h11v10h-11zM13.5 9.5H18l3.5 3.5V16h-8z"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M6.5 8h5"/><path d="M14 10h2a2 2 0 0 1 2 2v4.5a1.5 1.5 0 0 0 3 0V8l-3-3"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/><path d="M14.5 6.5 17 4l3 3-2.5 2.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  send: '<path d="M4.5 12 20 4.5 14 20l-2.5-6z"/><path d="m11.5 14 8.5-9.5"/>',
  message: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.1z"/><path d="M9 10.5h6M9 13.5h4"/>',
  sheet: '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4v16"/>',
  pdf: '<path d="M14 3H6.5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V7.5z"/><path d="M14 3v4.5h4.5M9 13h6M9 16.5h6"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sparkle: '<path d="M12 3.5l1.7 5L19 10.2l-5.3 1.7L12 17l-1.7-5.1L5 10.2l5.3-1.7z"/><path d="M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
  phone: '<path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.6 1.5A16.5 16.5 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z"/>',
  // personas
  store: '<path d="M3.5 9.5 5 4.5h14l1.5 5M3.5 9.5V20h17V9.5M3.5 9.5h17M9.5 20v-5.5h5V20"/>',
  hardhat: '<path d="M3 17.5h18V20H3zM5 17.5a7 7 0 0 1 14 0M10 10.5V6.5h4v4"/>',
  scissors: '<circle cx="6" cy="6.5" r="2.8"/><circle cx="6" cy="17.5" r="2.8"/><path d="M8.2 8.3 20 19.5M8.2 15.7 20 4.5"/>',
  bottle: '<path d="M9.5 2.5h5v3l2 3V20a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8.5l2-3z"/><path d="M7.5 13h9"/>',
  factory: '<path d="M3 21V11l6 4v-4l6 4V7.5l6-3V21z"/><path d="M7 18h2M12 18h2M17 18h2"/>',
  house: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/><path d="M9.5 21v-5.5h5V21"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  // registers
  book: '<path d="M3 5.5h6a3 3 0 0 1 3 3V20a2 2 0 0 0-2-2H3zM21 5.5h-6a3 3 0 0 0-3 3V20a2 2 0 0 1 2-2h7z"/>',
  package: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  users: '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.7a3.3 3.3 0 0 1 0 6.6M18 14.2a6 6 0 0 1 3.5 5.8"/>',
  layers: '<path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5"/>',
  receipt: '<path d="M5.5 3h13v18l-2.6-1.7L13.3 21l-2.6-1.7L8.1 21l-2.6-1.7z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1"/><path d="M6.5 8v3M10 8v4M13.5 8v3M17 8v4"/>',
  shirt: '<path d="M8.5 3.5 3.5 6.5l2 4.5 2.5-1v10.5h8V10l2.5 1 2-4.5-5-3a3.5 3.5 0 0 1-7 0z"/>',
  wallet: '<path d="M4 7a2 2 0 0 1 2-2h12v3.5"/><path d="M4 7v11a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2z"/><path d="M16.5 14.5h.01"/>',
  droplet: '<path d="M12 3.5s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10.5 12 3.5 12 3.5z"/>',
  wheat: '<path d="M12 21V8.5"/><path d="M12 8.5C10 7.5 9 5.5 9 3.5c2 0 3 2 3 5zM12 8.5c2-1 3-3 3-5-2 0-3 2-3 5zM12 13c-2-1-4-2-4-4 2 0 4 1 4 4zM12 13c2-1 4-2 4-4-2 0-4 1-4 4zM12 17.5c-2-1-4-2-4-4 2 0 4 1 4 4zM12 17.5c2-1 4-2 4-4-2 0-4 1-4 4z"/>',
  usercheck: '<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 11l2 2 4-4"/>',
  note: '<path d="M5 3.5h10l4 4V20a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 20z"/><path d="M8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.note}</svg>`;
}

export const PERSONA_ICON = { kirana: 'store', construction: 'hardhat', tailor: 'scissors', dairy: 'bottle', milkcentre: 'factory', household: 'house', custom: 'sparkle' };

const REG_ICON = { udhaar: 'book', stock: 'package', sales: 'cash', labour: 'users', material: 'layers', expenses: 'receipt', measurements: 'ruler',
  orders: 'shirt', payments: 'wallet', milk: 'droplet', money_received: 'cash', feed: 'wheat', maid: 'usercheck', farmer_payments: 'wallet' };
const KIND_ICON = { task: 'calendar', ledger: 'book', quantity: 'package', money: 'cash', attendance: 'users', measure: 'ruler', order: 'shirt', payment: 'wallet', record: 'note' };

export const regIcon = (r) => (r.icon && P[r.icon] ? r.icon : REG_ICON[r.key] || KIND_ICON[r.kind] || 'note');
