/**
 * Build-time fetch: pulls the photo menu from Sanity's `production` dataset
 * (project 12plpqm0, the same dataset the website's /menu reads) and writes a
 * plain generated JS file the static site loads.
 *
 * Stage 4, "one dish, many menus": every dish lives once, as a dish card. The
 * photo menu shows the cards ticked "Show on the photo menu" (showOnTableMenu),
 * grouped and ordered as the Daytime and Dinner menus (structuredMenu) have
 * them, with the same per-menu rules as /menu: a section appears on a menu when
 * that menu is in its `menus`, and a dish when its `availability` includes the
 * menu or is empty. Only Food and Drinks sections are drawn; a section left
 * with no ticked dish is dropped.
 *
 * Runs at Vercel build time (`npm run build`), never in the browser. It reads
 * WITHOUT a token: everything it needs is public in `production`, and a reader
 * without a token never sees unpublished drafts, so only published content can
 * reach the page. It only reads; it never writes to Sanity.
 *
 * Dataset is hardcoded (never env-driven) so a stray env var can never point
 * this build somewhere else.
 */
import { createClient } from '@sanity/client'
import imageUrlBuilder from '@sanity/image-url'
import QRCode from 'qrcode'
import { writeFileSync } from 'node:fs'

const PROJECT_ID = '12plpqm0'
const DATASET = 'production'

const client = createClient({
  projectId: PROJECT_ID,
  dataset: DATASET,
  apiVersion: '2021-10-21',
  // Build-time script: always read fresh data, never the API CDN cache;
  // a stale cache here would silently ship outdated menu content.
  useCdn: false,
})

if (client.config().dataset !== DATASET) {
  throw new Error(
    `Refusing to build: client dataset is "${client.config().dataset}", expected "${DATASET}".`
  )
}

const urlFor = (source) => imageUrlBuilder(client).image(source)

// The two menus, in switch order. The front end opens Dinner from the dinner
// start (settings.dinnerService.opens) until 5am, Daytime otherwise.
const MENU_TYPES = ['daytime', 'dinner']
const SECTION_TYPES = ['food', 'drinks']

// Same section and dish filters as sunday-website's /menu (MENU_QUERY_BY_TYPE),
// plus the photo menu tick.
const MENU_QUERY = `*[_type == "structuredMenu" && menuType == $menu][0]{
  "sections": sections[$menu in @->menus]->{
    _id, title, titleTranslations, "key": slug.current, sectionType,
    "dishes": dishes[
      @->showOnTableMenu == true &&
      (!defined(@->availability) || count(@->availability) == 0 || $menu in @->availability)
    ]->{
      _id, name, description, specialNote, translations,
      containsPork, porkOnRequest, halalBeef, halalChicken, preparationNote,
      image{ asset, hotspot, crop },
      tableMenuImage{ asset, hotspot, crop }
    }
  }
}`

const LABELS_QUERY = `*[_id == "tableMenuLabels"][0]{foodTab, drinksTab, daytimeMenu, dinnerMenu, ingredients, itemsCount, byoTitle, byoSupport, byoCta, byoUrl, reviewTitle, reviewSupport, reviewCta, reviewUrl, followTitle, followSupport, followCta, followScan, porkTag, porkOnRequestNote, halalBeefTag, halalChickenTag, kitchenNote}`

const SETTINGS_QUERY = `*[_id == "settings"][0]{dinnerService, "instagram": contactDetails.instagram, "rednote": contactDetails.rednoteUrl}`

// Instagram card fallback, used only while Site settings' Instagram link is
// empty or not a link.
const INSTAGRAM_FALLBACK = 'https://www.instagram.com/house.of.sunday'
// Chinese guests cannot use Instagram: in Chinese the card and the QR code
// lead to our RedNote (Xiaohongshu) profile instead, Site settings' RedNote
// link first (the owner's share link, which opens the app).
const REDNOTE_FALLBACK = 'https://xhslink.com/m/5tNYZiQatp'

// Adding a language = add its code here (and to the schema + front-end LOCALES).
const LOCALES = ['en', 'zh', 'ru', 'id', 'ja', 'ko', 'ar']
const TRANSLATED = LOCALES.filter((l) => l !== 'en')

// Old ?section= keys from the `menu` dataset that differ from the production
// slugs. Printed QR codes and shared links use them, so they keep working.
const SECTION_ALIASES = { mains: 'lunch', matcha: 'japanese-matcha' }

const DEFAULT_DINNER_START = '18:00'

// English defaults keep the site rendering even if a label is emptied in the
// Studio (and double as the en fallback shape).
const DEFAULT_LABELS = {
  foodTab: { en: 'Food' },
  drinksTab: { en: 'Drinks' },
  daytimeMenu: { en: 'Daytime menu' },
  dinnerMenu: { en: 'Dinner menu' },
  ingredients: { en: 'Ingredients' },
  itemsCount: { en: 'items' },
  // BYO end-of-menu card. byoTitle/byoSupport hold literal newlines: the
  // front-end renders them with `white-space: pre-line`, so where a line
  // breaks is a per-language content decision, not markup.
  byoTitle: { en: 'Build Your Own\n(with macros)' },
  byoSupport: {
    en:
      'Pick your protein, bases, sides, vegetables and more. ' +
      'Macros, weight and calories on every ingredient. ' +
      'Build your plate in our macro calculator.',
  },
  byoCta: { en: 'View BYO Menu' },
  // Review-invitation card, same mechanism as the BYO card.
  reviewTitle: { en: 'Help us with a Review' },
  reviewSupport: {
    en:
      "We know it can feel a bit awkward to ask, but your words make a huge " +
      "difference for a small business like ours. We appreciate you, thank you " +
      "for visiting us.",
  },
  reviewCta: { en: 'LEAVE A REVIEW' },
  // Instagram card (end of the menu on phones; a QR code in the side rail on
  // the sideways iPad). Built-in words in ALL seven languages, so the card is
  // complete while the Studio fields are empty. The same words are typed in
  // sunday-studio (tableMenuLabels.js, FOLLOW_TODAY) as grey placeholders:
  // change one, change the other. The offer is the HELLO10 welcome gift that
  // Instagram's own auto reply sends on a guest's first message.
  followTitle: {
    en: 'Follow us & DM\nthe word "SUNDAY" for a gift',
    // Chinese: RedNote, and no gift: RedNote has no automatic welcome
    // message (the owner chose to keep it that way, 11 Dec 2026), so the
    // Chinese card only invites guests to follow for our posts.
    zh: '在小红书关注我们',
    ru: 'Подпишитесь и напишите\n«SUNDAY», вас ждёт подарок',
    id: 'Follow kami & DM\nkata "SUNDAY" untuk hadiah',
    ja: 'フォロー＆「SUNDAY」と\nDMでプレゼント',
    ko: '팔로우하고 DM으로\n"SUNDAY", 선물이 있어요',
    ar: 'تابعنا وأرسل كلمة "SUNDAY"،\nهدية بانتظارك',
  },
  followSupport: {
    en: "Send us the word SUNDAY on Instagram and we'll reply with 10% off your bill and a Hydrate on us. Show it to our team when you pay.",
    zh: '新菜、特色菜和巴厘岛的日常，都会先在小红书上分享。',
    ru: 'Отправьте нам слово SUNDAY в Instagram, и в ответ мы пришлём скидку 10% на счёт и освежающий напиток в подарок. Покажите сообщение нашей команде при оплате.',
    id: 'Kirim kata SUNDAY ke kami di Instagram, kami akan membalas dengan diskon 10% untuk tagihan Anda dan satu minuman Pelepas Dahaga dari kami. Tunjukkan pesannya ke tim kami saat membayar.',
    ja: 'Instagramで「SUNDAY」とメッセージを送っていただくと、お会計10%オフとさっぱり系ドリンク1杯のプレゼントをお返事でお届けします。お会計の際にメッセージをお見せください。',
    ko: 'Instagram으로 "SUNDAY"라고 메시지를 보내주시면 계산 금액 10% 할인과 갈증 해소 음료 1잔 선물을 답장으로 보내드려요. 계산하실 때 메시지를 보여주세요.',
    ar: 'أرسل لنا كلمة SUNDAY على إنستغرام وسنرد عليك بخصم 10% على فاتورتك ومشروب ترطيب هدية منا. أظهر الرسالة لفريقنا عند الدفع.',
  },
  followCta: {
    en: 'Open Instagram',
    zh: '打开小红书',
    ru: 'Открыть Instagram',
    id: 'Buka Instagram',
    ja: 'Instagramを開く',
    ko: 'Instagram 열기',
    ar: 'افتح إنستغرام',
  },
  followScan: {
    en: '10% off and a Hydrate on us\nScan with your camera and show the message to our team',
    zh: '用手机相机扫一扫',
    ru: 'Скидка 10% и напиток в подарок\nНаведите камеру и покажите сообщение нашей команде',
    id: 'Diskon 10% dan minuman dari kami\nPindai dengan kamera, tunjukkan pesannya ke tim kami',
    ja: 'お会計10%オフとドリンク1杯プレゼント\nカメラで読み取り、メッセージを私たちのチームにお見せください',
    ko: '10% 할인과 음료 1잔 선물\n카메라로 스캔하고 메시지를 저희 팀에 보여주세요',
    ar: 'خصم 10% ومشروب هدية منا\nامسح الرمز بكاميرتك وأظهر الرسالة لفريقنا',
  },
  // Dietary / preparation notes. Deliberately NO English default: these
  // switch on language by language, so a language shows the note only once
  // its text is filled in Studio.
  porkTag: {},
  porkOnRequestNote: {},
  halalBeefTag: {},
  halalChickenTag: {},
  kitchenNote: {},
}

// {en: ..., zh: ..., ru: ...} with null for missing locales; each language
// falls back to its hardcoded default where there is one (en always has one,
// so the site never renders blank).
const shapeLocale = (field, fallback = {}) =>
  Object.fromEntries(
    LOCALES.map((loc) => [
      loc,
      field?.[loc] || fallback[loc] || (loc === 'en' ? '' : null),
    ])
  )

// Card fields: English is the card's own field, the other languages live in
// translations.<lang>. Empty languages become null (the front end shows
// English for names and descriptions).
const cardLocale = (english, card, key) =>
  Object.fromEntries(
    LOCALES.map((loc) => [
      loc,
      loc === 'en' ? english || '' : card.translations?.[loc]?.[key] || null,
    ])
  )

// The red special line ("Only on Saturdays"). Only for a dish whose note is
// translated in at least one language (today only Feijoada), so the English
// Special notes written for the website do not appear on the photo menu.
// English: the shorter translations.en.specialNote when filled, else the
// card's Special note.
function shapeSpecialNote(card) {
  if (!TRANSLATED.some((loc) => card.translations?.[loc]?.specialNote)) return null
  const english = card.translations?.en?.specialNote || card.specialNote || ''
  return cardLocale(english, card, 'specialNote')
}

// Which photo: the card's optional "Upright photo for the photo menu"
// (tableMenuImage) when it has one, otherwise the card's own photo (image),
// the one the website shows. Each comes with its own crop and crop point.
const tableMenuPhoto = (card) =>
  card.tableMenuImage?.asset?._ref ? card.tableMenuImage : card.image

// Photo: the card's crop is cut by the image URL (rect=); the crop point is
// applied by the page as CSS object-position, the same way the website's dish
// rows place it. Size and quality as before (800 wide, q80, auto format). A
// photo wider than the 4:5 tile is asked for 1000 high instead, so the part
// the tile shows keeps the same 800 x 1000 pixels as an upright photo, as far
// as the file has them (fit=max never enlarges).
//
// imgLg is the same photo at twice that size (1600 wide, or 2000 high for a
// wide photo), same crop, format and quality. Only the lightbox of the wide
// (sideways iPad) layout loads it; the grid and the phone page keep img.
// fit=max: a file smaller than 1600 wide comes back at its own full size.
function shapeImage(image) {
  if (!image?.asset?._ref) return { img: null, imgLg: null, imgPos: null }
  const dims = image.asset._ref.match(/-(\d+)x(\d+)-[a-z]+$/)
  const crop = image.crop || {}
  const width = dims ? Number(dims[1]) * (1 - (crop.left || 0) - (crop.right || 0)) : 0
  const height = dims ? Number(dims[2]) * (1 - (crop.top || 0) - (crop.bottom || 0)) : 0
  const wide = width && height && width / height > 0.8
  const sized = wide ? urlFor(image).height(1000) : urlFor(image).width(800)
  const sizedLg = wide ? urlFor(image).height(2000) : urlFor(image).width(1600)
  const round = (v) => Math.round(v * 1000) / 10
  return {
    img: sized.fit('max').auto('format').quality(80).url(),
    imgLg: sizedLg.fit('max').auto('format').quality(80).url(),
    imgPos: image.hotspot ? `${round(image.hotspot.x)}% ${round(image.hotspot.y)}%` : null,
  }
}

const shapeDish = (card) => ({
  name: cardLocale(card.name, card, 'name'),
  desc: card.description || TRANSLATED.some((l) => card.translations?.[l]?.description)
    ? cardLocale(card.description, card, 'description')
    : null,
  tag: shapeSpecialNote(card),
  // Language-independent facts; the text comes from the porkTag /
  // porkOnRequestNote / halal labels, so each language switches on separately.
  pork: Boolean(card.containsPork),
  porkOnRequest: Boolean(card.containsPork && card.porkOnRequest),
  halalBeef: Boolean(card.halalBeef),
  halalChicken: Boolean(card.halalChicken),
  // Preparation note: no English fallback (shown only where filled).
  note: card.preparationNote ? shapeLocale(card.preparationNote) : null,
  ...shapeImage(tableMenuPhoto(card)),
})

const slugify = (s) =>
  (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

function dinnerStartFrom(settings) {
  const d = settings?.dinnerService
  const valid = d?.enabled === true && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.opens || '')
  return valid ? d.opens : DEFAULT_DINNER_START
}

function fail(message) {
  console.error('BUILD FAILED:', message)
  process.exit(1)
}

async function main() {
  const [menuDocs, labelsDoc, settings] = await Promise.all([
    Promise.all(MENU_TYPES.map((menu) => client.fetch(MENU_QUERY, { menu }))),
    client.fetch(LABELS_QUERY),
    client.fetch(SETTINGS_QUERY),
  ])

  // Refuse to publish a broken page: Vercel keeps the last good deployment
  // live when the build fails.
  if (!labelsDoc) fail('the "Photo menu labels" document (tableMenuLabels) is missing.')

  const dishes = {}
  const menus = {}
  MENU_TYPES.forEach((menuType, i) => {
    const doc = menuDocs[i]
    if (!doc) fail(`no "${menuType}" menu (structuredMenu) in "${DATASET}".`)
    menus[menuType] = { food: [], drinks: [] }
    const seenKeys = new Set()
    for (const s of doc.sections || []) {
      if (!s || !SECTION_TYPES.includes(s.sectionType)) continue
      const key = s.key || slugify(s.title)
      if (!key || seenKeys.has(key)) continue
      const items = []
      for (const card of s.dishes || []) {
        if (!card?._id || !card.name) continue
        if (!dishes[card._id]) dishes[card._id] = shapeDish(card)
        if (!items.includes(card._id)) items.push(card._id)
      }
      if (!items.length) continue
      seenKeys.add(key)
      menus[menuType][s.sectionType].push({
        key,
        title: shapeLocale({ en: s.title, ...s.titleTranslations }),
        items,
      })
    }
    const count = SECTION_TYPES.reduce(
      (n, t) => n + menus[menuType][t].reduce((m, sec) => m + sec.items.length, 0), 0)
    if (!count) fail(`the "${menuType}" menu has no dish ticked "Show on the photo menu".`)
  })

  const labels = Object.fromEntries(
    Object.entries(DEFAULT_LABELS).map(([key, fallback]) => [
      key,
      shapeLocale(labelsDoc?.[key], fallback),
    ])
  )

  // Card destinations (language-independent, NOT locale fields). null when
  // unset in Studio: the front-end then keeps the hardcoded fallback href in
  // index.html's markup, so an emptied field can never produce a dead button.
  const urls = {
    byo: labelsDoc?.byoUrl || null,
    review: labelsDoc?.reviewUrl || null,
  }

  // Instagram card: the profile link is Site settings' (Contact and links),
  // one place for every site. The QR code for the sideways iPad is drawn here,
  // once, as a small SVG (Ink on a clear ground, so the rail's Sand shows through), so the page needs no QR library.
  const instagram = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/?$/.test(settings?.instagram || '')
    ? settings.instagram
    : INSTAGRAM_FALLBACK
  urls.instagram = instagram
  const rednote = /^https:\/\/[^\s]+$/.test(settings?.rednote || '') ? settings.rednote : REDNOTE_FALLBACK
  urls.rednote = rednote
  const qr = (url) => QRCode.toString(url, {
    type: 'svg', margin: 0, errorCorrectionLevel: 'M',
    color: { dark: '#121212', light: '#0000' },
  })
  // One QR per platform: followQr.instagram for every language, .rednote for zh.
  const followQr = { instagram: await qr(instagram), rednote: await qr(rednote) }

  const dinnerStart = dinnerStartFrom(settings)

  for (const m of MENU_TYPES) {
    const parts = SECTION_TYPES.map((t) =>
      `${t}: ${menus[m][t].map((s) => `${s.key} (${s.items.length})`).join(', ')}`)
    console.log(`${m} menu. ${parts.join('. ')}`)
  }
  console.log(
    `Fetched ${Object.keys(dishes).length} dish(es) from dataset "${DATASET}". Dinner from ${dinnerStart}.`
  )

  const data = { menus, dishes, labels, urls, followQr, dinnerStart, sectionAliases: SECTION_ALIASES }
  const out = `// AUTO-GENERATED by scripts/build-menu.mjs (dataset "${DATASET}"). Do not edit by hand.\n` +
    `window.MENU_DATA = ${JSON.stringify(data, null, 2)};\n`
  writeFileSync(new URL('../menu-data.generated.js', import.meta.url), out)
  console.log('Wrote menu-data.generated.js')
}

main().catch((e) => fail(e.message))
