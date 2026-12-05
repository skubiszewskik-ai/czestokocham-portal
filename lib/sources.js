// Portale obserwowane przez wirtualnego redaktora (odczyt tekstu; zdjęcie bierzemy tylko przy tekstach o konkretnej osobie – lib/images.js)
import * as cheerio from 'cheerio';
import { fetchText } from './scraper.js';

export const SOURCES = [
  { name: 'miejska.pl', type: 'wp', base: 'https://miejska.pl' },
  { name: 'zycieczestochowy.pl', type: 'wp', base: 'https://zycieczestochowy.pl' },
  { name: 'gazetacz.com.pl', type: 'wp', base: 'https://gazetacz.com.pl' },
  { name: 'wpowiecie.pl', type: 'wp', base: 'https://wpowiecie.pl' },
  { name: 'czestochowskie24.pl', type: 'wp', base: 'https://czestochowskie24.pl' },
  { name: 'czestochowskie.pl', type: 'wp', base: 'https://czestochowskie.pl' },
  { name: 'czestochowaonline.pl', type: 'wp', base: 'https://www.czestochowaonline.pl' },
  { name: 'Radio Jura', type: 'wp', base: 'https://www.radiojura.pl' }, // lokalne radio – dużo krótkich komunikatów (MZD, starostwo, policja)
  { name: 'Radio Fiat', type: 'wp', base: 'https://fiat.fm' }, // częstochowskie radio – część wpisów kościelnych/krajowych odsiewa redaktor
  { name: 'gazetaregionalna.com', type: 'wp', base: 'https://gazetaregionalna.com' }, // powiaty częstochowski, kłobucki, myszkowski, lubliniecki
  { name: 'zycieregionu.com.pl', type: 'rss', base: 'https://zycieregionu.com.pl', feed: 'https://zycieregionu.com.pl/feed/' },
  { name: 'sport.czest.pl', type: 'wp', base: 'https://sport.czest.pl' }, // wyniki i zapowiedzi lokalnego sportu
  { name: 'Włókniarz Częstochowa', type: 'wp', official: true, base: 'https://www.wlokniarz.com' }, // komunikaty klubu
  // komunikaty policji – materiał urzędowy, można go swobodnie opracowywać
  { name: 'KMP Częstochowa', type: 'rss', official: true, base: 'https://czestochowa.policja.gov.pl', feed: 'https://czestochowa.policja.gov.pl/dokumenty/rss/42-rss-2341.rss' },
  { name: 'KPP Kłobuck', type: 'rss', official: true, base: 'https://klobuck.policja.gov.pl', feed: 'https://klobuck.policja.gov.pl/dokumenty/rss/47-rss-o-274.rss' },
  { name: 'KPP Myszków', type: 'rss', official: true, base: 'https://myszkow.policja.gov.pl', feed: 'https://myszkow.policja.gov.pl/dokumenty/rss/52-rss-o-294.rss' },
  // instytucje bez RSS – czytamy listę aktualności; data musi stać przy linku (strony artykułów mają w bocznym pasku daty innych wpisów)
  { name: 'MPK Częstochowa', type: 'html', official: true, base: 'https://mpk.czest.pl', list: 'https://mpk.czest.pl/aktualnosci', link: /\/aktualnosci\/20\d\d\/\d\d\/[^/?#]+$/ },
  { name: 'Starostwo Powiatowe w Częstochowie', type: 'html', official: true, base: 'https://www.czestochowa.powiat.pl', list: 'https://www.czestochowa.powiat.pl/', link: /^https:\/\/www\.czestochowa\.powiat\.pl\/[a-z0-9]+(-[a-z0-9]+){2,}$/ },
  { name: 'KM PSP Częstochowa', type: 'html', official: true, base: 'https://www.gov.pl', list: 'https://www.gov.pl/web/kmpsp-czestochowa/wiadomosci', link: /\/web\/kmpsp-czestochowa\/[a-z0-9]+(-+[a-z0-9]+){3,}$/ },
  // rakow.com wpuszcza tylko przeglądarki (test Cloudflare) – wiadomości o klubie bierzemy z mediów sportowych przez Bing News
  { name: 'Raków w mediach', type: 'bing', base: 'https://www.bing.com', query: '"Raków Częstochowa"', skip: /taksiegra|typy|kursy|bukmach|bonus|gdzie-ogladac|transmisja|msn\.com|\/tag\// },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => cheerio.load(`<div>${s || ''}</div>`).text();

/** HTML → czysty tekst z akapitami (bez skryptów, podpisów zdjęć i „czytaj też”) */
// Konkurencja: obserwowane portale i media (bez instytucji) – nie wymieniamy ich w naszych tekstach (lib/redaktor.js)
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
const RIVAL_NAMES = [
  ...SOURCES.filter((s) => !s.official && s.type !== 'bing').flatMap((s) => [s.name, new URL(s.base).hostname.replace(/^www\./, '')]),
  'wczestochowie', 'czestochowskie24', 'czestochowa online', 'gazeta czestochowska', 'zycie czestochowy', 'zycie regionu',
  'gazeta regionalna', 'gazeta wyborcza', 'wyborcza.pl', 'naszemiasto', 'dziennik zachodni',
];
export const RIVAL_RE = new RegExp([...new Set(RIVAL_NAMES.map((n) => plain(n)))]
  .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s?')).join('|'));
export const mentionsRival = (text) => RIVAL_RE.test(plain(String(text || '')));

/** Usuwa zdania, które wymieniają inne portale; zwraca tekst i liczbę usuniętych zdań */
export function stripRivalSentences(text) {
  let removed = 0;
  const out = String(text || '').split(/(?<=[.!?…])\s+/).filter((x) => (mentionsRival(x) ? (removed++, false) : true)).join(' ');
  return { text: out, removed };
}

/** To samo dla treści HTML (akapity, punkty, cytaty, śródtytuły); puste elementy znikają */
export function stripRivalsHtml(html) {
  const $ = cheerio.load(`<div id="root">${html}</div>`, null, false);
  let removed = 0;
  $('#root').find('p, li, blockquote, h2, h3').each((_, el) => {
    const node = $(el);
    if (!mentionsRival(node.text())) return;
    const r = stripRivalSentences(node.html());
    removed += r.removed;
    if ($('<div>').html(r.text).text().trim()) node.html(r.text);
    else node.remove();
  });
  $('#root').find('ul, ol').each((_, el) => { if (!$(el).children().length) $(el).remove(); });
  return { html: $('#root').html(), removed };
}

export function htmlToText(html) {
  const $ = cheerio.load(`<div id="r">${html || ''}</div>`);
  $('#r').find('script,style,iframe,figure,figcaption,noscript,form,.wp-block-embed,.sharedaddy,.jp-relatedposts').remove();
  const parts = [];
  $('#r').find('p,h2,h3,h4,li,blockquote').each((_, el) => {
    if ($(el).find('p,li').length) return;
    const t = $(el).text().replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
    if (t) parts.push(t);
  });
  const out = parts.length ? parts.join('\n\n') : $('#r').text().replace(/\s+/g, ' ').trim();
  return out.replace(/\n\n(czytaj (też|także|również)|zobacz (też|także|również))[^\n]*$/gim, '');
}

/** Treść strony bez szablonu: element z największą liczbą akapitów */
export function mainText(html) {
  const $ = cheerio.load(html);
  $('script,style,nav,header,footer,aside,form,noscript').remove();
  let best = null;
  let bestLen = 0;
  $('article, main, section, div').each((_, el) => {
    const len = $(el).children('p').text().length;
    if (len > bestLen) { best = el; bestLen = len; }
  });
  return best ? htmlToText($(best).html()) : '';
}

async function fetchWp(src, since) {
  const url = `${src.base}/wp-json/wp/v2/posts?per_page=20&after=${encodeURIComponent(since.toISOString())}&_fields=id,date_gmt,link,title,excerpt,content,sticky`;
  const posts = JSON.parse(await fetchText(url));
  const items = posts.map((p) => ({
    source: src.name,
    official: !!src.official,
    url: p.link,
    title: decode(p.title?.rendered).trim(),
    lead: decode(p.excerpt?.rendered).replace(/\s*(\[…\]|\[\.\.\.\]|…)\s*$/, '').trim(),
    text: htmlToText(p.content?.rendered),
    date: new Date(`${p.date_gmt}Z`),
  }));
  // część portali nie oddaje treści w API (np. kreator stron) – wtedy czytamy samą stronę artykułu
  for (const it of items) {
    if (it.text.length > 200) continue;
    await sleep(1500);
    try { it.text = mainText(await fetchText(it.url)); } catch {}
  }
  return items;
}

async function fetchRss(src, since) {
  const $ = cheerio.load(await fetchText(src.feed), { xml: true });
  const items = $('item').map((_, el) => ({
    url: $(el).find('link').text().trim(),
    title: $(el).find('title').text().trim(),
    lead: decode($(el).find('description').text()).trim(),
    date: new Date($(el).find('pubDate').text()),
  })).get().filter((i) => i.url && i.date > since);
  const out = [];
  for (const it of items) {
    await sleep(1500);
    try {
      out.push({ ...it, source: src.name, official: !!src.official, text: mainText(await fetchText(it.url)) });
    } catch {
      out.push({ ...it, source: src.name, official: !!src.official, text: it.lead });
    }
  }
  return out;
}

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
/** Pierwsza data w tekście: „4 grudnia 2026”, „04.12.2026” albo „2026-12-04” (południe czasu PL) → Date | null */
export function plDate(text) {
  const m = /\b(\d{1,2})[ .](\d{2}|[a-ząćęłńóśźż]+)[ .](20\d\d)\b|\b(20\d\d)-(\d\d)-(\d\d)\b/i.exec(text || '');
  if (!m) return null;
  const [d, mo, y] = m[1] ? [+m[1], /^\d/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[3]] : [+m[6], +m[5], +m[4]];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? new Date(Date.UTC(y, mo - 1, d, 11)) : null;
}

/** Lista aktualności instytucji: linki pasujące do `src.link` z datą w tym samym elemencie listy */
async function fetchHtml(src, since) {
  const $ = cheerio.load(await fetchText(src.list));
  const found = new Map();
  $('a[href]').each((_, a) => {
    const url = new URL($(a).attr('href'), src.list).toString().replace(/[?#].*$/, '');
    if (!src.link.test(url) || found.has(url)) return;
    let el = $(a);
    let date = null;
    for (let i = 0; i < 4 && el.length && !date; i++, el = el.parent()) date = plDate(el.text().replace(/\s+/g, ' '));
    if (date) found.set(url, { url, title: $(a).text().replace(/\s+/g, ' ').replace(/^\d{2}\.\d{2}\.\d{4}\s*/, '').trim(), date });
  });
  const out = [];
  for (const it of [...found.values()].filter((i) => i.date > since).slice(0, 8)) {
    await sleep(1500);
    try {
      const page = cheerio.load(await fetchText(it.url));
      const og = (page('meta[property="og:title"]').attr('content') || '').split(' - ')[0].replace(/\s+/g, ' ').trim();
      const text = page('.editor-content').length ? htmlToText(page('.editor-content').first().html()) : mainText(page.html()); // .editor-content: gov.pl
      out.push({ ...it, title: og || it.title, lead: '', source: src.name, official: true, text });
    } catch {}
  }
  return out;
}

/** Bing News (RSS) – artykuły z różnych serwisów; źródłem tekstu jest serwis, który go napisał */
async function fetchBing(src, since) {
  const $ = cheerio.load(await fetchText(`https://www.bing.com/news/search?q=${encodeURIComponent(src.query)}&format=rss&setlang=pl&cc=PL`), { xml: true });
  const items = $('item').map((_, el) => {
    const link = $(el).find('link').text().trim();
    let url = link;
    try { url = new URL(link).searchParams.get('url') || link; } catch {}
    return { url, title: decode($(el).find('title').text()).trim(), lead: decode($(el).find('description').text()).trim(), date: new Date($(el).find('pubDate').text()) };
  }).get().filter((i) => i.url.startsWith('http') && i.date > since && !src.skip?.test(`${i.url} ${i.title.toLowerCase()}`)).slice(0, 8);
  const out = [];
  for (const it of items) {
    await sleep(1500);
    try { out.push({ ...it, source: new URL(it.url).hostname.replace(/^www\./, ''), official: false, text: mainText(await fetchText(it.url)) }); } catch {}
  }
  return out;
}

/** Wpisy ze wszystkich portali z ostatnich `days` dni; awaria jednego portalu nie zatrzymuje reszty */
export async function fetchCompetitors({ days = 7, log = console.log, sources = SOURCES } = {}) {
  const since = new Date(Date.now() - days * 864e5);
  const all = [];
  for (const src of sources) {
    try {
      const items = await ({ rss: fetchRss, html: fetchHtml, bing: fetchBing }[src.type] || fetchWp)(src, since);
      all.push(...items.filter((i) => i.title && i.text.length > 200));
      log(`${src.name}: ${items.length} wpisów`);
    } catch (e) {
      log(`${src.name}: błąd ${e.message}`);
    }
    await sleep(1500);
  }
  return all;
}
