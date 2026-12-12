// House of Sunday — Visual Menu data + rendering
//
// Menu content is fetched from Sanity (dataset "production", the dish cards)
// at build time (see scripts/build-menu.mjs) and written to
// menu-data.generated.js as `window.MENU_DATA`, loaded before this file.
// MENU_DATA shape:
//   menus:  { daytime: { food: [section], drinks: [section] }, dinner: {...} }
//   dishes: { <card id>: item }   (each dish once, even when on both menus)
//   labels, urls, dinnerStart ("HH:MM", Bali time), sectionAliases
// section = { key, title: {<locale>: string}, items: [<card id>] } and
// item = { name, desc, tag: {<locale>: string}|null, img: url|null,
//          imgLg: url|null (sharper photo, wide-layout lightbox only),
//          imgPos: "x% y%"|null (the card's crop point),
//          pork: bool, porkOnRequest: bool, halalBeef: bool, halalChicken: bool,
//          note: {<locale>: string}|null },
// with one key per entry in SUPPORTED_LANGS below.

const MENU = window.MENU_DATA || { menus: {}, dishes: {} };
const MENU_TYPES = ['daytime', 'dinner'];

// UI labels (tab names, toggle copy, BYO card) come from the
// visualMenuUiLabels singleton via the same generated file; hardcoded
// English if absent. Merged per key (not either/or) so a generated file
// built before a label existed still renders English, never blank.
const DEFAULT_LABELS = {
  foodTab: { en: 'Food' },
  drinksTab: { en: 'Drinks' },
  daytimeMenu: { en: 'Daytime menu' },
  dinnerMenu: { en: 'Dinner menu' },
  ingredients: { en: 'Ingredients' },
  itemsCount: { en: 'items' },
  byoTitle: { en: 'Build Your Own\n(with macros)' },
  byoSupport: { en: 'Pick your protein, bases, sides, vegetables and more. Macros, weight and calories on every ingredient. Build your plate in our macro calculator.' },
  byoCta: { en: 'View BYO Menu' },
  reviewTitle: { en: 'Help us with a Review' },
  reviewSupport: { en: "We know it can feel a bit awkward to ask, but your words make a huge difference for a small business like ours. We appreciate you, thank you for visiting us." },
  reviewCta: { en: 'LEAVE A REVIEW' },
  followTitle: { en: 'Follow us & DM\nthe word "SUNDAY" for a gift' },
  followSupport: { en: "Send us the word SUNDAY on Instagram and we'll reply with 10% off your bill and a Hydrate on us. Show it to our team when you pay." },
  followCta: { en: 'Open Instagram' },
  followScan: { en: '10% off and a Hydrate on us\nScan with your camera and show the message to our team' },
};
const LABELS = { ...DEFAULT_LABELS, ...(MENU.labels || {}) };

// Adding a language = add its code here, a pill in index.html, and the
// locale in the schema + build script.
const SUPPORTED_LANGS = ['en', 'zh', 'ru', 'id', 'ja', 'ko', 'ar'];

// ----- wide layout (iPad held sideways, desktop browsers) -----
// The same query as the wide block at the end of index.html's CSS: change
// both together. Phones and portrait iPads never match it, and everything
// wide-only below asks isWide() first.
const WIDE_QUERY = '(min-width: 900px) and (min-height: 600px) and (orientation: landscape)';
const wideMq = window.matchMedia(WIDE_QUERY);
const isWide = () => wideMq.matches;

// Counters that attach directly to the number: CJK (「4款」,「4品」) and
// Korean ("4가지" — 한글 맞춤법 §43 permits attaching counters to Arabic
// numerals; universal menu convention).
const NO_SPACE_COUNT_LANGS = ['zh', 'ja', 'ko'];

// ----- deep-link parameters (?lang= / ?section= / ?tab= / ?menu=) -----
// Parsed at module load, BEFORE the first render, so a URL-specified language
// is applied to the very first paint rather than flashing the stored/default
// language and re-rendering.
const deepLink = (() => {
  let params;
  try {
    params = new URLSearchParams(window.location.search);
  } catch {
    return { lang: null, section: null, tab: null, menu: null };
  }
  const rawLang = (params.get('lang') || '').trim().toLowerCase();
  const rawSection = (params.get('section') || '').trim().toLowerCase();
  const rawTab = (params.get('tab') || '').trim().toLowerCase();
  const rawMenu = (params.get('menu') || '').trim().toLowerCase();
  return {
    // Only accept languages we actually ship; anything else is ignored so a
    // stale or hand-edited link degrades to normal behaviour.
    lang: SUPPORTED_LANGS.includes(rawLang) ? rawLang : null,
    section: rawSection || null,
    // ?tab= is the printed-QR spelling (matches the main site's /menu?tab=).
    // Strictly the two tab names; anything else falls through to the default
    // silently. When both ?tab= and ?section= are present and the section
    // resolves, section wins — it's the more specific instruction.
    tab: rawTab === 'food' || rawTab === 'drinks' ? rawTab : null,
    // ?menu=daytime / ?menu=dinner opens that menu at any hour.
    menu: MENU_TYPES.includes(rawMenu) ? rawMenu : null,
  };
})();

// ----- which menu opens (Daytime / Dinner) -----
// Decided ONCE, on page load, and never flipped under a guest who is reading.
// Bali time (Asia/Makassar, UTC+8, no summer time) whatever the phone's own
// time zone: Dinner from the dinner start (settings.dinnerService.opens,
// 18:00 by default) until 5am, Daytime from 5am. UTC+8 is computed directly
// rather than through Intl's time zones, which some older phones lack.
const DINNER_END_EARLY = 5 * 60; // 5am: the small hours still count as dinner
function baliMinutesNow() {
  const utcMinutes = Math.floor(Date.now() / 60000);
  return (((utcMinutes + 8 * 60) % 1440) + 1440) % 1440;
}
function menuByClock() {
  const m = /^(\d{1,2}):(\d{2})$/.exec(MENU.dinnerStart || '');
  const dinnerStart = m ? Number(m[1]) * 60 + Number(m[2]) : 18 * 60;
  const now = baliMinutesNow();
  return now >= dinnerStart || now < DINNER_END_EARLY ? 'dinner' : 'daytime';
}

// Sections of one menu and tab.
function menuSections(menu, tab) {
  return ((MENU.menus || {})[menu] || {})[tab] || [];
}
function menuHasDishes(menu) {
  return menuSections(menu, 'food').length + menuSections(menu, 'drinks').length > 0;
}

// Old ?section= keys (from before the dish cards) map to today's keys.
function canonicalSectionKey(value) {
  return ((MENU.sectionAliases || {})[value]) || value;
}
function findSection(menu, key) {
  for (const tab of ['food', 'drinks']) {
    if (menuSections(menu, tab).some(s => s.key === key)) return tab;
  }
  return null;
}

// Precedence: ?menu= > the menu a ?section= link points into (when that
// section is not on the clock's menu, e.g. ?section=breakfast at night: the
// link is the more specific instruction) > the clock. A menu without dishes
// (should never ship: the build refuses) falls back to the other one.
let currentMenu = (() => {
  let menu = deepLink.menu || menuByClock();
  if (!deepLink.menu && deepLink.section) {
    const key = canonicalSectionKey(deepLink.section);
    if (!findSection(menu, key)) {
      const other = MENU_TYPES.find(m => m !== menu && findSection(m, key));
      if (other) menu = other;
    }
  }
  if (!menuHasDishes(menu)) menu = MENU_TYPES.find(menuHasDishes) || menu;
  return menu;
})();

// ----- visitor mode (?src=) -----
// Table guests scan the printed QR (no ?src=) and get the menu exactly as
// before. Visitors still deciding arrive with ?src= (ads = Google Ads
// sitelinks, ig = Instagram bio; any other value also counts) and get the
// Location + Book / Order bar instead of the review card. The src is kept in
// sessionStorage for the rest of the visit; storage can throw (private mode,
// blocked site data), in which case the URL alone decides. Language and tab
// switches never touch the URL or reload, so the URL keeps it too.
// Normalised to a short slug because it ends up in dataLayer (wa_source).
const VISITOR_SRC_KEY = 'hos_menu_src';
const visitorSrc = (() => {
  let fromUrl = '';
  try {
    fromUrl = (new URLSearchParams(window.location.search).get('src') || '')
      .trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  } catch {}
  if (fromUrl) {
    try { sessionStorage.setItem(VISITOR_SRC_KEY, fromUrl); } catch {}
    return fromUrl;
  }
  try { return sessionStorage.getItem(VISITOR_SRC_KEY) || null; } catch { return null; }
})();

// Precedence: ?lang= > English. Every visit starts in English by design —
// a language chosen on a previous visit is deliberately not carried over, so
// the menu presents the same way to everyone arriving fresh. Switching during
// a session is in-memory only and unaffected.
let currentLang = deepLink.lang || 'en';

// Every localized field falls back to English when the translation for the
// current language is still empty (e.g. content migrated, not yet translated).
function pick(field) {
  if (!field) return '';
  return field[currentLang] || field.en;
}

// Dietary / preparation notes (pork tag, bacon-on-request, item notes,
// kitchen note) switch on language by language: they show ONLY where the
// current language has text, never an English fallback.
function pickExact(field) {
  return (field && field[currentLang]) || '';
}

// Count labels: "4 items" (en), "4款" (zh — measure words attach directly,
// no space), "4 позиции" (ru). A label holding pipe-separated plural forms
// (e.g. "позиция|позиции|позиций" = one|few|many) is resolved per count via
// the browser's native plural rules for the current language.
// Languages with more categories (Arabic: zero/one/two/few/many/other) can
// name them instead: "one:صنف|two:صنفان|few:أصناف|many:صنفًا|other:صنف".
// A missing category falls back to `other`, then to the last form.
function itemsCountLabel(n) {
  let label = pick(LABELS.itemsCount);
  if (label.includes('|')) {
    const forms = label.split('|');
    const category = new Intl.PluralRules(currentLang).select(n);
    const named = forms.map(f => f.match(/^\s*(zero|one|two|few|many|other)\s*:(.*)$/));
    if (named.some(Boolean)) {
      const byCategory = Object.fromEntries(named.filter(Boolean).map(m => [m[1], m[2].trim()]));
      label = byCategory[category] || byCategory.other || forms[forms.length - 1];
    } else {
      const index = { one: 0, few: 1, many: 2 }[category];
      label = forms[index !== undefined ? index : forms.length - 1] || forms[forms.length - 1];
    }
  }
  const noSpace = NO_SPACE_COUNT_LANGS.includes(currentLang) && LABELS.itemsCount[currentLang];
  return noSpace ? `${n}${label}` : `${n} ${label}`;
}

const SUN_PLACEHOLDER = `
  <div class="item__photo item__photo--placeholder">
    <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 401.36 687.3"><path d="M342.187,336.698c.615-1.416-.564-2.966-2.092-2.742-41.383,6.065-44.903-7.291-81.427-8.774-.359-.015-.626-.358-.629-.717-.382-44.257,45.927-60.012,43.537-105.015-.397-5.486-3.154-17.374-9.41-19.594-1.246-.442-2.502.601-2.398,1.92,3.768,48.019-53.288,61.903-64.738,104.563-.159.593-.944.735-1.271.215-17.959-28.594,5.581-67.981,2.44-98.709-1.472-13.093-8.119-30.393-20.689-36.576-1.167-.574-2.496.454-2.184,1.717,16.344,66.237-35.406,80.535-22.797,134.385.132.565-.443,1.042-.97.798-31.775-14.751-31.36-27.422-36.926-59.334-3.896-14.246-13.404-42.43-29.206-43.623-1.358-.103-2.302,1.36-1.686,2.575,23.702,46.677-4.591,66.81,34.479,117.283.687.888,1.136,1.647,1.395,2.136.172.326.054.737-.261.928-17.605,10.707-41.156-1.897-60.876,2.354-9.032,1.947-19.251,7.7-24.934,16.212-.357.534-1.496,2.349-2.337,4.115-.722,1.517.79,3.132,2.362,2.539,42.387-15.99,51.901,19.075,92.374,14.223.628-.075,1.032.644.628,1.131-11.375,13.719-21.907,26.635-25.412,44.733-5.926,31.001,1.459,49.125-27.662,69.54-1.935,3.492,6.205,2.168,7.922,1.891,57.216-9.733,40.192-63.731,77.468-90.807.287-.208.701-.165.938.098,33.1,36.691-19.089,97.786,33.014,121.708,1.436.659,2.921-.809,2.332-2.274-21.549-53.633,23.363-75.259,9.948-119.845-.191-.636.512-1.161,1.054-.779,5.171,3.642,10.494,7.451,14.93,11.708,25.85,27.251,16.375,57.985,60.762,76.017,5.659,2.299,5.946.907,3.518-3.401-15.029-26.666-14.658-34.971-24.919-68.928-6.311-20.885-16.279-31.127-30.186-43.165-.35-.303-.315-.875.076-1.122,17.876-11.291,34.764-1.336,56.502-6.593,8.98-2.172,19.251-7.7,24.934-16.212.399-.598,1.778-2.799,2.622-4.741Z"/></svg>
  </div>`;

// imgPos is the card's crop point (Sanity hotspot), placed the same way the
// website's dish rows place it. It only moves a photo whose shape differs
// from the 4:5 tile; an upright 4:5 photo fills the tile either way.
const itemPhoto = (item, name) => item.img
  ? `<div class="item__photo">
      <img loading="lazy" src="${item.img}" alt="${name}"${item.imgPos ? ` style="object-position: ${item.imgPos}"` : ''} />
    </div>`
  : SUN_PLACEHOLDER;

const itemCard = (item, sectionKey) => {
  const name = pick(item.name);
  const desc = item.desc ? pick(item.desc) : '';
  const tag  = item.tag ? pick(item.tag) : '';
  const porkTag = item.pork ? pickExact(LABELS.porkTag) : '';
  const porkNote = item.porkOnRequest && porkTag ? pickExact(LABELS.porkOnRequestNote) : '';
  const halalTags = [
    item.halalBeef ? pickExact(LABELS.halalBeefTag) : '',
    item.halalChicken ? pickExact(LABELS.halalChickenTag) : '',
  ].filter(Boolean);
  const note = pickExact(item.note);
  const safeName = name.replace(/"/g, '&quot;');
  const safeDesc = desc.replace(/"/g, '&quot;');
  const safeTag  = tag.replace(/"/g, '&quot;');
  return `
  <article class="item" data-section="${sectionKey}">
    <button class="item__photo-btn"
            type="button"
            data-name="${safeName}"
            data-desc="${safeDesc}"
            ${item.img ? `data-img="${item.img}"` : ''}
            ${item.img && item.imgLg ? `data-img-lg="${item.imgLg}"` : ''}
            ${tag ? `data-tag="${safeTag}"` : ''}
            aria-label="Open photo of ${safeName}">
      ${itemPhoto(item, safeName)}
    </button>
    ${tag ? `<div class="item__head">
      <h3 class="item__name">${name}</h3>
      <div class="item__tag item__tag--special">${tag}</div>
    </div>` : `<h3 class="item__name">${name}</h3>`}
    ${desc ? `<details class="item__details">
      <summary class="item__toggle">
        <span class="item__toggle-label">${pick(LABELS.ingredients)}</span>
        <span class="item__chevron" aria-hidden="true">▾</span>
      </summary>
      <p class="item__desc">${desc}</p>
    </details>` : ''}
    ${porkTag ? `<div class="item__tag item__tag--diet">${porkTag}</div>` : ''}
    ${halalTags.map(t => `<div class="item__tag item__tag--diet">${t}</div>`).join('')}
    ${porkNote ? `<p class="item__desc">${porkNote}</p>` : ''}
    ${note ? `<p class="item__desc">${note}</p>` : ''}
  </article>`;
};

function renderPanel(type) {
  const sections = menuSections(currentMenu, type);
  const panel = document.getElementById('panel-' + type);
  panel.innerHTML = sections.map(s => `
    <div class="section" id="section-${type}-${s.key}">
      <div class="section-head">
        <h2 class="section-head__title">${pick(s.title)}</h2>
        <div class="section-head__count">${itemsCountLabel(s.items.length)}</div>
      </div>
      <div class="grid">${s.items.map(id => MENU.dishes[id]).filter(Boolean).map(i => itemCard(i, s.key)).join('')}</div>
    </div>
  `).join('');
}

// How far below the top of the screen a section title lands. Phone page: just
// under the sticky header. Wide layout: there is no top header (the header is
// the side rail, as tall as the screen), so the title lands where the first
// title sits when the page opens: the dish area's own top padding.
function widePanelTop() {
  const panel = document.getElementById('panel-' + currentTab);
  return (panel && parseFloat(getComputedStyle(panel).paddingTop)) || 36;
}
function sectionLandingOffset() {
  if (isWide()) return widePanelTop();
  return document.querySelector('.head').getBoundingClientRect().height + 8;
}

// Scroll a section clear of the sticky header. Shared by chip clicks and
// deep-linking so both land identically — a native anchor jump (#id) does NOT
// account for the sticky header and leaves the heading hidden underneath it.
function scrollToSection(el, behavior = 'smooth') {
  const y = el.getBoundingClientRect().top + window.scrollY - sectionLandingOffset();
  window.scrollTo({ top: y, behavior });
}

// Wide layout: the sections are a list in the rail. If the list is ever
// taller than the screen the rail scrolls on its own, so keep the active
// section in sight. Moves only the rail, never the page.
function revealChipInRail(chip) {
  const rail = document.querySelector('.head');
  if (!chip || rail.scrollHeight <= rail.clientHeight) return;
  const r = rail.getBoundingClientRect();
  const c = chip.getBoundingClientRect();
  if (c.top < r.top + 8) rail.scrollTop -= r.top + 8 - c.top;
  else if (c.bottom > r.bottom - 8) rail.scrollTop += c.bottom - (r.bottom - 8);
}

function renderChips(type) {
  const sections = menuSections(currentMenu, type);
  const chipsEl = document.getElementById('chips');
  chipsEl.innerHTML = sections.map((s, i) =>
    `<button class="chip" data-section="${s.key}" aria-current="${i === 0 ? 'true' : 'false'}">${pick(s.title)}</button>`
  ).join('');

  chipsEl.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      // Swap aria-current on chips, and center the active chip in the row
      chipsEl.querySelectorAll('.chip').forEach(other =>
        other.setAttribute('aria-current', other === c ? 'true' : 'false')
      );
      if (isWide()) revealChipInRail(c);
      else c.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
      // Jump to the corresponding section
      const el = document.getElementById(`section-${currentTab}-${c.dataset.section}`);
      if (el) scrollToSection(el, 'smooth');
    });
  });
}

function renderTabLabels() {
  document.querySelector('[data-tab="food"]').textContent = pick(LABELS.foodTab);
  document.querySelector('[data-tab="drinks"]').textContent = pick(LABELS.drinksTab);
}

// Daytime / Dinner switch under the logo. Words follow the language; the
// open menu is aria-pressed.
function renderMenuSwitch() {
  document.querySelectorAll('.menu-switch__btn').forEach(b => {
    b.textContent = pick(LABELS[b.dataset.menu + 'Menu']);
    b.setAttribute('aria-pressed', String(b.dataset.menu === currentMenu));
  });
}

// The guest taps the other menu: keep the language and the Food / Drinks
// tab, redraw both panels and the chips for that menu, back to the top.
function switchMenu(menu) {
  if (menu === currentMenu || !MENU_TYPES.includes(menu) || !menuHasDishes(menu)) return;
  const previousMenu = currentMenu;
  currentMenu = menu;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'menu_switch',
    menu: menu,
    previous_menu: previousMenu,
    menu_language: currentLang
  });
  renderMenuSwitch();
  renderPanel('food');
  renderPanel('drinks');
  renderChips(currentTab);
  setupScrollSpy();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

// End-of-menu BYO card (static markup in index.html, rendered once and on
// every language switch). Newlines in byoTitle/byoSupport are real content —
// the elements render with `white-space: pre-line`, so textContent is enough
// and each translation controls its own line breaks.
function renderByoCard() {
  document.getElementById('byoCardTitle').textContent = pick(LABELS.byoTitle);
  document.getElementById('byoCardSupport').textContent = pick(LABELS.byoSupport);
  document.getElementById('byoCardCta').textContent = pick(LABELS.byoCta);
}

// Review-invitation card: same mechanism as the BYO card.
// Footer kitchen note ("prepared in a shared kitchen"): hidden in languages
// without text, like the other dietary notes.
function renderKitchenNote() {
  const el = document.getElementById('kitchenNote');
  const text = pickExact(LABELS.kitchenNote);
  el.textContent = text;
  el.hidden = !text;
}

function renderReviewCard() {
  document.getElementById('reviewCardTitle').textContent = pick(LABELS.reviewTitle);
  document.getElementById('reviewCardSupport').textContent = pick(LABELS.reviewSupport);
  document.getElementById('reviewCardCta').textContent = pick(LABELS.reviewCta);
}

// Instagram card (phones) and the rail's QR invitation (wide layout): same
// words, re-rendered on every language switch. The QR code itself is drawn
// at build time (MENU.followQr) and never changes with the language.
function renderFollowCard() {
  document.getElementById('followCardTitle').textContent = pick(LABELS.followTitle);
  document.getElementById('followCardSupport').textContent = pick(LABELS.followSupport);
  document.getElementById('followCardCta').textContent = pick(LABELS.followCta);
  document.getElementById('railFollowTitle').textContent = pick(LABELS.followTitle);
  // The scan field's first line is the gift, set apart; the rest is how to scan.
  const [gift, ...how] = String(pick(LABELS.followScan) || '').split('\n');
  const scan = document.getElementById('railFollowScan');
  scan.textContent = '';
  if (how.length) {
    const g = document.createElement('span');
    g.className = 'rail-follow__gift';
    g.textContent = gift;
    scan.append(g, how.join('\n'));
  } else {
    scan.textContent = gift;
  }
  document.getElementById('railFollowQr')
    .setAttribute('aria-label', pick(LABELS.followCta));
}

// Chinese guests cannot use Instagram: in Chinese the card's link and the
// rail's QR code lead to our RedNote profile (Site settings' RedNote link).
const FOLLOW_PLATFORM_BY_LANG = { zh: 'rednote' };
const followPlatform = () => FOLLOW_PLATFORM_BY_LANG[currentLang] || 'instagram';
const FOLLOW_FALLBACK = {
  instagram: 'https://www.instagram.com/house.of.sunday',
  rednote: 'https://xhslink.com/m/5tNYZiQatp',
};

// Link and QR code for the current language; switchLang() re-applies it.
function applyFollow() {
  const platform = followPlatform();
  const urls = MENU.urls || {};
  document.getElementById('followCard').href = urls[platform] || FOLLOW_FALLBACK[platform];
  const qr = MENU.followQr && MENU.followQr[platform];
  document.getElementById('railFollowQr').innerHTML = qr || '';
  document.getElementById('railFollow').hidden = !qr;
}

// Card destinations are Sanity-managed (settings live on the same
// visualMenuUiLabels singleton; language-independent, so not locale fields).
// The hrefs already present in index.html's markup are deliberate FALLBACKS,
// not centralisation violations: they only stay in effect when the Sanity
// field is empty or the generated data predates it, so the buttons can never
// render without a working destination. Applied once — URLs don't change with
// the language toggle.
function applyCardUrls() {
  const urls = MENU.urls || {};
  if (urls.byo) document.getElementById('byoCard').href = urls.byo;
  applyReviewUrl();
}

// Per-language review destinations. Chinese guests don't use Google Maps;
// they post on Xiaohongshu (RedNote), so the zh menu sends them to the House
// of Sunday RedNote profile instead. Any language not listed here (or listed
// with an empty value) keeps the Google review link: Sanity reviewUrl first,
// then the hardcoded fallback href in index.html. Unlike the BYO link, this
// one changes with the language toggle, so switchLang() re-applies it.
const REVIEW_URL_BY_LANG = {
  // House of Sunday on Xiaohongshu (RedNote ID: houseofsunday).
  zh: 'https://www.xiaohongshu.com/user/profile/6a4a0a9d000000000d034c01',
};
const GOOGLE_REVIEW_FALLBACK = 'https://g.page/r/CdEIFKddGm8bEAI/review';

function applyReviewUrl() {
  const card = document.getElementById('reviewCard');
  const google = (MENU.urls && MENU.urls.review) || GOOGLE_REVIEW_FALLBACK;
  card.href = REVIEW_URL_BY_LANG[currentLang] || google;
}

function reviewPlatform() {
  return REVIEW_URL_BY_LANG[currentLang] ? 'rednote' : 'google';
}

function renderLangButtons() {
  document.querySelectorAll('.lang-btn').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.lang === currentLang))
  );
}

// Keep the document language in sync with the UI language. This matters most
// for CJK: zh and ja share Han-unified codepoints, and system fallback fonts
// pick regional glyph shapes from the document language — with a wrong/static
// lang, Japanese kanji can render with Chinese-styled glyphs (and vice versa).
// Direction follows too: Arabic mirrors the whole layout (flex rows, chip
// scroll origin, text alignment) via dir="rtl" on <html>.
const RTL_LANGS = ['ar'];
function syncDocumentLang() {
  document.documentElement.lang = currentLang;
  document.documentElement.dir = RTL_LANGS.includes(currentLang) ? 'rtl' : 'ltr';
}

function switchLang(lang) {
  if (lang === currentLang || !SUPPORTED_LANGS.includes(lang)) return;
  const previousLang = currentLang;
  currentLang = lang;
  if (typeof window !== 'undefined') {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'menu_language_change',
      menu_language: lang,
      previous_language: previousLang
    });
  }
  syncDocumentLang();
  renderLangButtons();
  renderTabLabels();
  renderMenuSwitch();
  renderByoCard();
  renderReviewCard();
  renderFollowCard();
  applyFollow();
  applyReviewUrl();
  renderKitchenNote();
  renderPanel('food');
  renderPanel('drinks');
  renderChips(currentTab);
  document.getElementById('panel-food').hidden = currentTab !== 'food';
  document.getElementById('panel-drinks').hidden = currentTab !== 'drinks';
  setupScrollSpy();
}

let currentTab = 'food';

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab[role="tab"]').forEach(t =>
    t.setAttribute('aria-selected', t.dataset.tab === tab ? 'true' : 'false')
  );
  document.getElementById('panel-food').hidden = tab !== 'food';
  document.getElementById('panel-drinks').hidden = tab !== 'drinks';
  renderChips(tab);
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

// ----- deep-link target resolution -----
// ?section= accepts either a tab name ("food" / "drinks") or an individual
// section key ("coffee", "lunch", ...; old keys such as "mains" and "matcha"
// via MENU.sectionAliases). Section keys are language-independent (they come
// from Sanity), so a link keeps working in every language. The open menu was
// already chosen with the section in mind (see currentMenu). Unknown values
// resolve to null and are ignored: the page just loads normally.
function resolveSectionTarget(value) {
  if (!value) return null;
  if (value === 'food' || value === 'drinks') return { tab: value, sectionKey: null };
  const key = canonicalSectionKey(value);
  const tab = findSection(currentMenu, key);
  return tab ? { tab, sectionKey: key } : null;
}

// Applied once, at the end of init(), so panels are already rendered and the
// scroll-spy observer exists. Scrolls instantly rather than smoothly: this is
// a page load, not a user gesture — a scroll animation on arrival reads as a
// glitch and can be interrupted by the visitor's own scrolling.
function applyDeepLinkSection() {
  // ?section= takes precedence when it resolves; ?tab= is the fallback.
  const target = resolveSectionTarget(deepLink.section)
    || (deepLink.tab ? { tab: deepLink.tab, sectionKey: null } : null);
  if (!target) return;

  // Requirement: never try to scroll to a panel the tab system has hidden.
  if (target.tab !== currentTab) switchTab(target.tab);

  if (!target.sectionKey) return; // tab-level link: switchTab already put us at the top

  let landedAt = null;
  const scrollToTarget = () => {
    const el = document.getElementById(`section-${target.tab}-${target.sectionKey}`);
    if (!el) return;
    scrollToSection(el, 'auto');
    landedAt = Math.round(window.scrollY);
    // Highlight the matching chip immediately rather than waiting for the
    // observer to catch up after the jump.
    document.querySelectorAll('#chips .chip').forEach(c =>
      c.setAttribute('aria-current', String(c.dataset.section === target.sectionKey))
    );
  };

  // Scroll synchronously. Panels are rendered by this point, and the photo
  // boxes reserve their height via CSS aspect-ratio, so layout is already
  // final — no need to wait.
  //
  // Deliberately NOT requestAnimationFrame: rAF does not fire while a page is
  // hidden (opened in a background tab, or prerendered by the browser), which
  // would silently break exactly the shared/marketing links this exists for.
  scrollToTarget();

  // Safety net for late layout shifts (a slow font, an unsized asset) — but
  // only re-assert if the visitor hasn't scrolled away themselves, so we
  // never yank the page out from under someone.
  window.addEventListener('load', () => {
    if (landedAt !== null && Math.abs(window.scrollY - landedAt) < 4) scrollToTarget();
  }, { once: true });
}

// ----- chip auto-highlight on scroll -----
// The active-section band is derived from the real header height so it always
// contains the position chip-clicks scroll to (headerH + 8). Hardcoded
// percentage margins broke when the header grew (language toggle): the click
// landing ended up below the band on short viewports, so the observer's final
// event re-highlighted the previous section.
let scrollSpyObserver = null;

function setupScrollSpy() {
  if (scrollSpyObserver) scrollSpyObserver.disconnect();
  // Wide layout: no top header, so the band starts just above where a
  // tapped section's title lands (see sectionLandingOffset).
  const headerH = isWide()
    ? Math.max(0, Math.round(widePanelTop()) - 8)
    : Math.round(document.querySelector('.head').getBoundingClientRect().height);
  const bandHeight = Math.round(window.innerHeight * 0.25);
  const bottomMargin = Math.max(0, window.innerHeight - headerH - bandHeight);
  scrollSpyObserver = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        const id = e.target.id; // section-food-breakfast
        const parts = id.split('-');
        const sectionKey = parts.slice(2).join('-');
        document.querySelectorAll('#chips .chip').forEach(c =>
          c.setAttribute('aria-current', c.dataset.section === sectionKey ? 'true' : 'false')
        );
        if (isWide()) revealChipInRail(document.querySelector('#chips .chip[aria-current="true"]'));
      }
    });
  }, { rootMargin: `-${headerH}px 0px -${bottomMargin}px 0px`, threshold: 0 });

  document.querySelectorAll('.section').forEach(s => scrollSpyObserver.observe(s));
}

// Pixel-based rootMargin doesn't self-adjust like percentages did, so rebuild
// the observer when the viewport changes (rotation, window resize).
let scrollSpyResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(scrollSpyResizeTimer);
  scrollSpyResizeTimer = setTimeout(setupScrollSpy, 200);
});

// ----- rotating the iPad (phone page <-> wide layout) -----
// The two layouts put the same dish at very different scroll positions, so
// the guest's place is remembered as "the first dish on screen" (section +
// position in it, which survives a redraw) and restored after the switch.
let layoutIsWide = isWide();
let placeAnchor = null;
let placeTimer = null;
// Where a rotation put the page. Until the guest scrolls away from it, the
// remembered dish is kept as it was: the two grids have different rows, so
// re-reading it after each turn would creep a row back on every rotation.
let placeHeldAtY = null;

function rememberPlace() {
  placeTimer = null;
  if (isWide() !== layoutIsWide) return;   // mid-rotation: keep the place from before it
  if (placeHeldAtY !== null) {
    if (Math.abs(window.scrollY - placeHeldAtY) < 4) return;
    placeHeldAtY = null;
  }
  placeAnchor = null;
  if (window.scrollY < 4) return;          // at the top: stay at the top
  const line = sectionLandingOffset();
  const items = document.querySelectorAll(`#panel-${currentTab} .item`);
  for (let i = 0; i < items.length; i++) {
    if (items[i].getBoundingClientRect().bottom > line) {
      const section = items[i].closest('.section');
      placeAnchor = {
        tab: currentTab,
        sectionId: section.id,
        index: [...section.querySelectorAll('.item')].indexOf(items[i]),
      };
      return;
    }
  }
}
window.addEventListener('scroll', () => {
  if (!placeTimer) placeTimer = setTimeout(rememberPlace, 120);
}, { passive: true });

function onLayoutChange() {
  // The chips, tabs and pills have a short CSS transition and change size
  // between the two layouts. Left running, the header would still be
  // mid-resize while it is measured below, so finish the change at once.
  const root = document.documentElement;
  root.classList.add('is-switching-layout');
  try {
    layoutIsWide = isWide();
    setupScrollSpy();
    fitLightboxPhoto();
    restorePlace();
  } finally {
    root.classList.remove('is-switching-layout');
  }
}

function restorePlace() {
  const a = placeAnchor;
  if (!a || a.tab !== currentTab) return;
  const section = document.getElementById(a.sectionId);
  const item = section && section.querySelectorAll('.item')[a.index];
  if (!item) return;
  const y = item.getBoundingClientRect().top + window.scrollY - sectionLandingOffset();
  window.scrollTo({ top: Math.max(0, y), behavior: 'instant' in window ? 'instant' : 'auto' });
  placeHeldAtY = window.scrollY;
  const key = a.sectionId.split('-').slice(2).join('-');
  document.querySelectorAll('#chips .chip').forEach(c =>
    c.setAttribute('aria-current', String(c.dataset.section === key))
  );
  if (isWide()) revealChipInRail(document.querySelector('#chips .chip[aria-current="true"]'));
}
if (wideMq.addEventListener) wideMq.addEventListener('change', onLayoutChange);
else if (wideMq.addListener) wideMq.addListener(onLayoutChange);   // older Safari

// ----- lightbox -----
let lbReturnFocus = null;
// Wide layout only: the photos of the open tab in menu order (tiles without
// a photo are not in it), and where the lightbox is in that list.
let lbCards = [];
let lbIndex = -1;
let lbSharpLoader = null;

function fillLightbox(card) {
  document.getElementById('lbImg').src  = card.dataset.img;
  document.getElementById('lbImg').alt  = card.dataset.name;
  document.getElementById('lbName').textContent = card.dataset.name;
  document.getElementById('lbDesc').textContent = card.dataset.desc;
  const tagEl = document.getElementById('lbTag');
  if (card.dataset.tag) { tagEl.textContent = card.dataset.tag; tagEl.hidden = false; }
  else { tagEl.hidden = true; }
  lbSharpLoader = null;
  if (isWide()) loadSharperPhoto(card);
}

// Wide layout: the grid photo (already loaded) shows at once, then the
// sharper version takes its place when it has arrived. Phones never ask for it.
function loadSharperPhoto(card) {
  const sharp = card.dataset.imgLg;
  if (!sharp || sharp === card.dataset.img) return;
  const loader = new Image();
  lbSharpLoader = loader;
  const swap = () => {
    if (lbSharpLoader !== loader) return;   // the guest has moved to another dish
    document.getElementById('lbImg').src = sharp;
  };
  loader.onload = () => (loader.decode ? loader.decode().then(swap, swap) : swap());
  loader.src = sharp;
}

// Wide layout: size the photo to the screen (as tall as fits, 85% of the
// height) whatever the file's own size, and tell the CSS how wide it is drawn
// so the dish name starts at the photo's edge. Phone page: nothing is set.
function fitLightboxPhoto() {
  const lb = document.getElementById('lb');
  const img = document.getElementById('lbImg');
  if (!isWide() || !lb.classList.contains('is-open') || !img.naturalWidth) {
    img.style.width = '';
    img.style.height = '';
    lb.style.removeProperty('--lb-w');
    return;
  }
  const scale = Math.min(
    (lb.clientHeight * 0.85) / img.naturalHeight,
    (lb.clientWidth - 232) / img.naturalWidth
  );
  const w = Math.floor(img.naturalWidth * scale);
  img.style.width = w + 'px';
  img.style.height = Math.floor(img.naturalHeight * scale) + 'px';
  lb.style.setProperty('--lb-w', w + 'px');
}

function updateLightboxNav() {
  document.getElementById('lbPrev').hidden = lbIndex <= 0;
  document.getElementById('lbNext').hidden = lbIndex < 0 || lbIndex >= lbCards.length - 1;
}

// Wide layout: previous / next dish in the open tab, across sections.
function stepLightbox(delta) {
  if (!isWide() || !document.getElementById('lb').classList.contains('is-open')) return;
  const card = lbCards[lbIndex + delta];
  if (!card) return;
  lbIndex += delta;
  fillLightbox(card);
  updateLightboxNav();
  // Have the neighbours' photos ready so the next step shows at once.
  [lbCards[lbIndex - 1], lbCards[lbIndex + 1]].forEach(n => {
    if (n) new Image().src = n.dataset.img;
  });
}

function openLightbox(card) {
  if (!card.dataset.img) return; // no photo yet — nothing to zoom into
  const lb = document.getElementById('lb');
  lbCards = [...document.querySelectorAll(`#panel-${currentTab} .item__photo-btn[data-img]`)];
  lbIndex = lbCards.indexOf(card);
  fillLightbox(card);
  updateLightboxNav();
  lbReturnFocus = (document.activeElement && document.activeElement !== document.body)
    ? document.activeElement
    : card;
  lb.classList.add('is-open');
  lb.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  document.getElementById('lbClose').focus();
  fitLightboxPhoto();
}
function closeLightbox() {
  const lb = document.getElementById('lb');
  if (!lb.classList.contains('is-open')) return;
  let returnTo = lbReturnFocus;
  lbReturnFocus = null;
  // Wide layout: after stepping to another dish, come back to THAT dish in
  // the grid, so its name and Ingredients are right there.
  const steppedTo = isWide() && lbCards[lbIndex] && lbCards[lbIndex] !== returnTo
    ? lbCards[lbIndex] : null;
  if (steppedTo) returnTo = steppedTo;
  lbCards = [];
  lbIndex = -1;
  lbSharpLoader = null;
  lb.classList.remove('is-open');
  lb.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  fitLightboxPhoto();   // clears the wide sizing
  if (steppedTo) steppedTo.closest('.item').scrollIntoView({ block: 'center' });
  if (returnTo && typeof returnTo.focus === 'function') {
    requestAnimationFrame(() => returnTo.focus({ preventScroll: true }));
  }
}

// ----- Book / Order drawer (visitor mode) -----
// Port of the main site's Book / Order drawer (sunday-website
// components/book-order-modal.jsx): same four options, same order, same
// links; WhatsApp rows push whatsapp_click (the main site's WhatsappLink /
// trackWhatsappClick), GoFood and Grab are plain links that GTM's existing
// link-click triggers catch. Every row opens in a new tab, so the push is
// never raced by navigation.
const WA_NUMBER = '6281338570957';

// Location opens the House of Sunday Google profile, never a route. Same URL
// as the main site footer's Location link, whose canonical copy is Sanity
// (production dataset, settings.contactDetails.googleMapsLocation). The menu
// build reads only the isolated `menu` dataset by design, so it is one
// constant here; keep it in step with that field.
const LOCATION_URL = 'https://www.google.com/maps/search/?api=1&query=House+of+Sunday+Canggu&query_place_id=ChIJBcy8yP850i0R0QgUp10abxs';
const DEFAULT_BOOK_TEXT = "Hi, I'd like to book a table";
const buildBookHref = (text) =>
  `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(text || DEFAULT_BOOK_TEXT)}`;

const ORDER_LINKS = [
  { label: 'Book a table', href: buildBookHref(DEFAULT_BOOK_TEXT), intent: 'book' },
  { label: 'Order via WhatsApp', href: "https://wa.me/6281338570957?text=Hi%2C%20I'd%20like%20to%20order%20takeaway", intent: 'order-takeaway' },
  { label: 'Order on GoFood', href: 'https://gofood.link/a/Fw83yaw' },
  { label: 'Order on Grab', href: 'https://r.grab.com/o/jYJbIrQf' },
];

function trackWhatsappClick(intent) {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'whatsapp_click',
    wa_source: 'menu:' + visitorSrc,
    wa_intent: intent || 'unknown',
  });
}

function renderOrderLinks() {
  const list = document.getElementById('bookSheetList');
  list.innerHTML = ORDER_LINKS.map(link => `
    <li><a class="sheet__row"
           href="${link.href.replace(/"/g, '&quot;')}"
           ${link.intent ? `data-wa-intent="${link.intent}"` : ''}
           target="_blank" rel="noopener noreferrer nofollow">
      ${link.label}
    </a></li>`).join('');
  list.addEventListener('click', (e) => {
    const row = e.target.closest('[data-wa-intent]');
    if (row) trackWhatsappClick(row.dataset.waIntent);
  });
}

let sheetReturnFocus = null;

function openSheet() {
  const sheet = document.getElementById('bookSheet');
  // iOS Safari does not focus a tapped button, so fall back to the trigger.
  sheetReturnFocus = (document.activeElement && document.activeElement !== document.body)
    ? document.activeElement
    : document.getElementById('visitBook');
  sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  document.getElementById('bookSheetPanel').focus();
}
function closeSheet() {
  const sheet = document.getElementById('bookSheet');
  if (sheet.hidden) return;
  sheet.hidden = true;
  document.body.style.overflow = '';
  if (sheetReturnFocus && typeof sheetReturnFocus.focus === 'function') {
    sheetReturnFocus.focus({ preventScroll: true });
  }
  sheetReturnFocus = null;
}

function initVisitorMode() {
  if (!visitorSrc) return;
  document.body.classList.add('is-visitor');

  // The review card only makes sense after a visit; the BYO card then
  // carries the end-of-menu gap instead.
  document.getElementById('reviewCard').hidden = true;
  document.getElementById('byoCard').classList.add('byo-card--last');

  document.getElementById('visitBar').hidden = false;
  const locationLink = document.getElementById('visitLocation');
  locationLink.href = LOCATION_URL;
  locationLink.addEventListener('click', () => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: 'location_click', wa_source: 'menu:' + visitorSrc });
  });

  renderOrderLinks();
  document.getElementById('visitBook').addEventListener('click', openSheet);
  document.getElementById('bookSheetClose').addEventListener('click', closeSheet);
  // Tapping the dimmed area (outside the panel) closes it.
  document.getElementById('bookSheet').addEventListener('click', (e) => {
    if (e.target.id === 'bookSheet') closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSheet();
  });
}

// ----- iPad home screen app: start fresh for the next table -----
// Only when the menu was opened from its home screen icon AND is in the wide
// layout: after 3 minutes without a touch, the lightbox and any open
// Ingredients close and the menu returns to the top of Food, in English. The
// Daytime / Dinner choice is re-read from the clock here as well: the app is
// never reloaded, so the on-load choice alone would leave an iPad opened at
// lunch on the Daytime menu all evening. Nobody is reading at this point, so
// the rule "never flip the menu under a guest" still holds. Silent: no
// tracking events (this is not a guest's choice). Phones and normal browser
// tabs never get any of this.
const IDLE_RESET_MS = 3 * 60 * 1000;
let idleTimer = null;

function isHomeScreenApp() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

function resetForNextTable() {
  if (!isWide()) return;
  closeLightbox();
  closeSheet();
  let menu = deepLink.menu || menuByClock();
  if (!menuHasDishes(menu)) menu = currentMenu;
  if (currentLang !== 'en' || menu !== currentMenu) {
    currentLang = 'en';
    currentMenu = menu;
    syncDocumentLang();
    renderLangButtons();
    renderTabLabels();
    renderMenuSwitch();
    renderByoCard();
    renderReviewCard();
    renderFollowCard();
    applyFollow();
    applyReviewUrl();
    renderKitchenNote();
    renderPanel('food');
    renderPanel('drinks');
  } else {
    document.querySelectorAll('.item__details[open]').forEach(d => { d.open = false; });
  }
  switchTab('food');   // Food chips, back to the top
  document.querySelector('.head').scrollTop = 0;
  placeAnchor = null;
  placeHeldAtY = null;
  setupScrollSpy();
}

function armIdleReset() {
  clearTimeout(idleTimer);
  // Re-armed after each reset too, so an iPad nobody touches still moves
  // from Daytime to Dinner at the dinner start.
  idleTimer = setTimeout(() => { resetForNextTable(); armIdleReset(); }, IDLE_RESET_MS);
}

function initIdleReset() {
  if (!isHomeScreenApp()) return;
  ['touchstart', 'pointerdown', 'keydown', 'wheel', 'scroll'].forEach(type =>
    window.addEventListener(type, armIdleReset, { passive: true })
  );
  armIdleReset();
}

// ----- init -----
function init() {
  initVisitorMode();
  // Render both panels (we just hide the inactive one)
  renderTabLabels();
  renderMenuSwitch();
  renderByoCard();
  renderReviewCard();
  renderFollowCard();
  renderKitchenNote();
  applyCardUrls();
  applyFollow();
  renderPanel('food');
  renderPanel('drinks');
  renderChips('food');

  // Language toggle reflects the starting language (?lang= or English)
  syncDocumentLang();
  renderLangButtons();
  document.querySelectorAll('.lang-btn').forEach(b => {
    b.addEventListener('click', () => switchLang(b.dataset.lang));
  });

  document.querySelectorAll('.menu-switch__btn').forEach(b => {
    b.addEventListener('click', () => switchMenu(b.dataset.menu));
  });

  // Tabs: swap aria-selected and switch panels. Scoped to role="tab": the
  // card CTAs and the visitor bar reuse the .tab class for its look, and a
  // click on them must not call switchTab(undefined) (which hid both panels).
  document.querySelectorAll('.tab[role="tab"]').forEach(t => {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  });

  // Photo taps → lightbox (event delegation). The ingredients <details>
  // toggle is native, so we only bind the photo button here.
  document.querySelectorAll('.panel').forEach(panel => {
    panel.addEventListener('click', (e) => {
      const photoBtn = e.target.closest('.item__photo-btn');
      if (photoBtn) openLightbox(photoBtn);
    });
  });

  // BYO card outbound click. Same dataLayer pattern as menu_language_change;
  // the link opens in a new tab, so the push is never raced by navigation.
  // The GTM trigger + GA4 tag for this event live in the container, not here.
  document.getElementById('byoCard').addEventListener('click', () => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'byo_link_click',
      menu_language: currentLang
    });
  });
  // Instagram card tap: the site-wide instagram_click event (already in the
  // GTM container), with cta_place "photo-menu".
  document.getElementById('followCard').addEventListener('click', () => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: followPlatform() === 'rednote' ? 'link_click' : 'instagram_click',
      cta_place: 'photo-menu',
      link_label: followPlatform(),
      menu_language: currentLang
    });
  });
  document.getElementById('reviewCard').addEventListener('click', () => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'review_link_click',
      menu_language: currentLang,
      review_platform: reviewPlatform()
    });
  });

  // Lightbox
  document.getElementById('lbClose').addEventListener('click', closeLightbox);
  document.getElementById('lb').addEventListener('click', (e) => {
    if (e.target.id === 'lb') closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
  });

  // Wide layout: arrows, keyboard arrows and a sideways swipe step through
  // the dishes. In Arabic the direction mirrors, like the page. On the phone
  // page stepLightbox() does nothing and the arrows are never drawn.
  const lbEl = document.getElementById('lb');
  const lbForward = () => (document.documentElement.dir === 'rtl' ? -1 : 1);
  document.getElementById('lbPrev').addEventListener('click', () => stepLightbox(-1));
  document.getElementById('lbNext').addEventListener('click', () => stepLightbox(1));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') stepLightbox(lbForward());
    else if (e.key === 'ArrowLeft') stepLightbox(-lbForward());
  });
  let swipeStart = null;
  lbEl.addEventListener('touchstart', (e) => {
    swipeStart = e.touches.length === 1
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
      : null;
  }, { passive: true });
  lbEl.addEventListener('touchend', (e) => {
    if (!swipeStart || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - swipeStart.x;
    const dy = e.changedTouches[0].clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    stepLightbox(dx < 0 ? lbForward() : -lbForward());   // swipe towards the next dish
  }, { passive: true });
  document.getElementById('lbImg').addEventListener('load', fitLightboxPhoto);
  window.addEventListener('resize', fitLightboxPhoto);

  setupScrollSpy();

  // Last: panels are rendered, tabs are wired, the observer is live.
  applyDeepLinkSection();

  initIdleReset();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
