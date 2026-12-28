// Crisp 28x28 inline SVG icons for every item definition (zero external assets).

const ICONS = {
  // 1: Scrap Knife
  1: `<svg viewBox="0 0 28 28"><path d="M19 4l5 5-11 11-4-4L19 4z" fill="#c7d5de" stroke="#182026" stroke-width="1.5"/><path d="M9 16l3 3-5 5-3-3 5-5z" fill="#8b5a2b" stroke="#182026" stroke-width="1.5"/></svg>`,
  // 2: Rusty Pipe
  2: `<svg viewBox="0 0 28 28"><path d="M5 21L19 7l3 3L8 24z" fill="#a85a3a" stroke="#182026" stroke-width="1.5"/><rect x="17" y="4" width="6" height="5" rx="1" transform="rotate(45 20 6.5)" fill="#7d4029" stroke="#182026" stroke-width="1.4"/></svg>`,
  // 3: Scrap Crossbow
  3: `<svg viewBox="0 0 28 28"><path d="M5 10c4-4 14-4 18 0" fill="none" stroke="#c49456" stroke-width="2.6" stroke-linecap="round"/><path d="M5 10l9 6 9-6" fill="none" stroke="#9db2bf" stroke-width="1.2"/><path d="M14 5v19" stroke="#8a5a32" stroke-width="3" stroke-linecap="round"/><path d="M14 3l-2.5 4h5z" fill="#e6f1f7"/></svg>`,
  // 4: Wooden Branch
  4: `<svg viewBox="0 0 28 28"><path d="M4 22l19-14M13 15l4-7M17 12l5 2" stroke="#9e6b3b" stroke-width="3.2" stroke-linecap="round" fill="none"/><path d="M4 22l19-14" stroke="#c78d52" stroke-width="1.1" stroke-linecap="round"/></svg>`,
  // 5: Scrap Metal
  5: `<svg viewBox="0 0 28 28"><polygon points="5,9 17,5 23,13 18,23 6,20" fill="#8d9fa8" stroke="#182026" stroke-width="1.5"/><circle cx="11" cy="11" r="1.6" fill="#2c3840"/><circle cx="17" cy="18" r="1.6" fill="#2c3840"/><path d="M9 17l9-6" stroke="#c9d7e0" stroke-width="1.3"/></svg>`,
  // 6: Cloth Rags
  6: `<svg viewBox="0 0 28 28"><path d="M6 7c5-2 11 1 16-1l-2 14c-5 2-10-1-15 2L6 7z" fill="#d5cbb8" stroke="#182026" stroke-width="1.5"/><path d="M9 11c4 1 7 0 10 1M8 16c4-1 7 1 10 0" stroke="#9e927c" stroke-width="1.3" fill="none"/></svg>`,
  // 7: Clean Bandage
  7: `<svg viewBox="0 0 28 28"><rect x="4" y="8" width="20" height="12" rx="3" fill="#eef4f7" stroke="#182026" stroke-width="1.5"/><path d="M14 10v8M10 14h8" stroke="#e84848" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  // 8: Herbal Salve
  8: `<svg viewBox="0 0 28 28"><rect x="8" y="6" width="12" height="4" rx="1" fill="#8b5a2b" stroke="#182026" stroke-width="1.4"/><rect x="6" y="10" width="16" height="13" rx="3" fill="#3bbd72" stroke="#182026" stroke-width="1.5"/><path d="M14 13v7M11 16.5h6" stroke="#e9fff2" stroke-width="2" stroke-linecap="round"/></svg>`,
  // 9: Wild Herbs
  9: `<svg viewBox="0 0 28 28"><path d="M14 24V10" stroke="#3aa85f" stroke-width="2.2" stroke-linecap="round"/><path d="M14 17c-6-1-8-6-7-10 5 0 8 4 7 10z" fill="#4cd678" stroke="#182026" stroke-width="1.2"/><path d="M14 14c6-1 8-6 7-10-5 0-8 4-7 10z" fill="#35b560" stroke="#182026" stroke-width="1.2"/></svg>`,
  // 10: Reinforced Spear
  10: `<svg viewBox="0 0 28 28"><path d="M4 24L20 8" stroke="#9e6b3b" stroke-width="2.8" stroke-linecap="round"/><polygon points="24,4 16,7 21,12" fill="#d9e6ee" stroke="#182026" stroke-width="1.4"/><path d="M16 10l2 2" stroke="#d5cbb8" stroke-width="2.2"/></svg>`,
  // 11: Makeshift Rifle
  11: `<svg viewBox="0 0 28 28"><path d="M3 19l6-4 5 1-6 6-5-3z" fill="#8c5830" stroke="#182026" stroke-width="1.4"/><path d="M9 15L24 7l1.5 2.5L11 18z" fill="#778996" stroke="#182026" stroke-width="1.4"/><circle cx="14" cy="17" r="1.5" fill="#d8e4ec"/></svg>`,
  // 12: Canvas Backpack
  12: `<svg viewBox="0 0 28 28"><path d="M10 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="#9a7d52" stroke-width="2"/><rect x="6" y="8" width="16" height="16" rx="3" fill="#9c7e4e" stroke="#182026" stroke-width="1.5"/><rect x="9" y="14" width="10" height="7" rx="1.5" fill="#7a6139" stroke="#182026" stroke-width="1.2"/><path d="M6 12h16" stroke="#d4b47a" stroke-width="1.4"/></svg>`,
  // 13: Iron Cleaver
  13: `<svg viewBox="0 0 28 28"><path d="M10 6h12v11c0 1.5-1 2.5-2.5 2.5H10V6z" fill="#cfdbe3" stroke="#182026" stroke-width="1.5"/><circle cx="19" cy="9" r="1.4" fill="#182026"/><path d="M10 16l-5 5 2.5 2.5 5-5z" fill="#7d4a26" stroke="#182026" stroke-width="1.4"/></svg>`,
  // 14: Canned Rations
  14: `<svg viewBox="0 0 28 28"><ellipse cx="14" cy="8" rx="8" ry="3" fill="#b7c6cf" stroke="#182026" stroke-width="1.4"/><path d="M6 8v12c0 1.7 3.6 3 8 3s8-1.3 8-3V8" fill="#6b8068" stroke="#182026" stroke-width="1.4"/><rect x="6" y="12" width="16" height="5" fill="#d99b43" opacity="0.88"/></svg>`,
  // 15: Trail Meal
  15: `<svg viewBox="0 0 28 28"><path d="M5 14h18c0 5.5-3.8 9-9 9s-9-3.5-9-9z" fill="#8f633a" stroke="#182026" stroke-width="1.5"/><circle cx="11" cy="12" r="3" fill="#4cd678"/><circle cx="16" cy="11" r="3.2" fill="#e8a142"/><circle cx="19" cy="13" r="2.2" fill="#e65353"/></svg>`,
  // 16: Raw Meat
  16: `<svg viewBox="0 0 28 28"><path d="M6 16c0-5 5-10 11-10 4 0 6 3 6 7 0 5-5 10-11 10-4 0-6-3-6-7z" fill="#c94444" stroke="#182026" stroke-width="1.5"/><ellipse cx="15" cy="13" rx="4.2" ry="2.6" transform="rotate(-25 15 13)" fill="#f0c8c0"/><circle cx="14.5" cy="13.5" r="1.4" fill="#c94444"/></svg>`,
  // 17: Animal Hide
  17: `<svg viewBox="0 0 28 28"><path d="M8 5l4 3h4l4-3 2 5-3 4 3 6-4 3-4-2-4 2-4-3 3-6-3-4 2-5z" fill="#9c6c42" stroke="#182026" stroke-width="1.5"/><path d="M10 11c2 2 6 2 8 0M11 17c2 1 4 1 6 0" stroke="#754c29" stroke-width="1.3" fill="none"/></svg>`,
  // 18: Roasted Meat
  18: `<svg viewBox="0 0 28 28"><path d="M5 17c0-5 5-10 11-10 4 0 6 3 6 7 0 5-5 10-11 10-4 0-6-3-6-7z" fill="#8f4522" stroke="#182026" stroke-width="1.5"/><path d="M10 12l5 5M13 10l5 5M8 15l5 5" stroke="#47200e" stroke-width="1.5" stroke-linecap="round"/><path d="M19 9l4-3" stroke="#eee6d5" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  // 19: Empty Water Vessel
  19: `<svg viewBox="0 0 28 28"><rect x="11" y="4" width="6" height="4" rx="1" fill="#8b6239" stroke="#182026" stroke-width="1.4"/><path d="M9 8h10l3 5v8c0 2-2 3-8 3s-8-1-8-3v-8l3-5z" fill="#9eaeb8" stroke="#182026" stroke-width="1.5"/><path d="M9 14h10" stroke="#5d6f7a" stroke-width="1.4" stroke-dasharray="2 2"/></svg>`,
  // 20: Dirty Pond Water
  20: `<svg viewBox="0 0 28 28"><rect x="11" y="4" width="6" height="4" rx="1" fill="#8b6239" stroke="#182026" stroke-width="1.4"/><path d="M9 8h10l3 5v8c0 2-2 3-8 3s-8-1-8-3v-8l3-5z" fill="#7a8c62" stroke="#182026" stroke-width="1.5"/><path d="M7 15c3-2 5 2 8 0s4 1 6 0v6c0 1.5-2 2.5-7 2.5S7 22.5 7 21v-6z" fill="#5d6e3b"/><circle cx="12" cy="18" r="1.2" fill="#3b4722"/><circle cx="17" cy="19" r="1" fill="#3b4722"/></svg>`,
  // 21: Clean Water
  21: `<svg viewBox="0 0 28 28"><rect x="11" y="4" width="6" height="4" rx="1" fill="#8b6239" stroke="#182026" stroke-width="1.4"/><path d="M9 8h10l3 5v8c0 2-2 3-8 3s-8-1-8-3v-8l3-5z" fill="#7fc8e8" stroke="#182026" stroke-width="1.5"/><path d="M7 14c3-2 5 2 8 0s4 1 6 0v7c0 1.5-2 2.5-7 2.5S7 22.5 7 21v-7z" fill="#2da7e0"/><path d="M10 12l2-2" stroke="#e8fbff" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  // 22: Lit Torch
  22: `<svg viewBox="0 0 28 28"><path d="M8 24l7-12" stroke="#8b5a2b" stroke-width="3.6" stroke-linecap="round"/><path d="M13 13l4 2-1.5 3-4-2z" fill="#c9bfa8" stroke="#182026" stroke-width="1"/><path d="M18 3c2 3 4 5 3 8.5a4.2 4.2 0 0 1-7.5-1.5c.8-2.5 2.5-4.2 4.5-7z" fill="#ff7b1c" stroke="#182026" stroke-width="1.1"/><path d="M17.5 6.5c1 1.8 1.8 3 1.2 4.5a2 2 0 0 1-3.4-.6c.4-1.3 1.2-2.4 2.2-3.9z" fill="#ffe46b"/></svg>`,
  // 23: Wooden Slingshot
  23: `<svg viewBox="0 0 28 28"><path d="M14 24v-9l-6-9M14 15l6-9" fill="none" stroke="#9e6b3b" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 6l-3 7 18-1-3-6" fill="none" stroke="#d9a44a" stroke-width="1.5" stroke-linejoin="round"/><ellipse cx="14" cy="12" rx="3" ry="1.8" fill="#6b4226" stroke="#182026" stroke-width="1"/></svg>`,
  // 0: Campfire icon (for Build Campfire recipe!)
  0: `<svg viewBox="0 0 28 28"><path d="M6 22l16-6M6 16l16 6" stroke="#7d4f28" stroke-width="3" stroke-linecap="round"/><path d="M14 4c3 4 6 7 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3-1-3 0-5 1-7z" fill="#f57c24" stroke="#182026" stroke-width="1.2"/><path d="M14 10c2 2.5 3 4 3 6a3 3 0 0 1-6 0c0-2 1.5-3.5 3-6z" fill="#ffe169"/></svg>`,
};

const FALLBACK_ICON = `<svg viewBox="0 0 28 28"><rect x="5" y="5" width="18" height="18" rx="3" fill="#6b7f8c" stroke="#182026" stroke-width="1.5"/></svg>`;

export function getItemIconSvg(defId) {
  return ICONS[defId] || FALLBACK_ICON;
}
