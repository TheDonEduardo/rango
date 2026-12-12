// Iconos SVG inline.
export const P={
  flame:'M12 2c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .2 1.5 1 2.3 2 2.5C10.5 8 11 5 12 2z',
  bolt:'M13 2 4 14h6l-1 8 9-12h-6z',
  star:'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z',
  bars:'M4 20v-8h4v8zm6 0V4h4v16zm6 0v-5h4v5z',
  heart:'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'
};
export const SP='fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
export const ico=(k,cls='')=>`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}" fill="currentColor"/></svg>`;
export const icoMenu=`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;
export const icoX=`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" ${SP}/></svg>`;
export const icoOk=`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" ${SP}/></svg>`;
export const LOGO=`<svg viewBox="0 0 18 26" aria-hidden="true"><line class="w" x1="9" x2="9" y1="1" y2="25"/><rect class="b" x="2" y="7" width="14" height="12" rx="3"/></svg>`;
export const icoLock=`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`;

// Iconos discretos de las filas de Herramientas (trazo, 24×24).
const trazo=d=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
export const icoHerr={
  calc:trazo('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h2M12 12h2M8 16h2M12 16h2"/>'),
  tamano:trazo('<rect x="3" y="9" width="18" height="6" rx="1"/><path d="M7 9v3M11 9v2M15 9v3"/>'),
  dcf:trazo('<path d="M5 20V10M12 20V4M19 20v-7"/>'),
  pago:trazo('<path d="M3 17h7l4-10h7"/>'),
  simulador:trazo('<path d="M3 18l5-6 4 3 8-9"/>'),
  rama:trazo('<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 8v8M6 12h10"/>'),
  ayuda:trazo('<path d="M12 3v3M12 18v3"/><rect x="8.5" y="6" width="7" height="12" rx="1.5"/>'),
  diario:trazo('<path d="M6 4h11a1 1 0 0 1 1 1v15H7a1 1 0 0 1-1-1z"/><path d="M9 9h6M9 13h6"/>'),
};
