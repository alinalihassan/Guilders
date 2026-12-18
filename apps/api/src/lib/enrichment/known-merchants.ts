export type KnownMerchant = {
  match: RegExp;
  name: string;
  domain: string;
  category: string;
};

/** Widely used merchants we can recognise without asking a model. First match wins. */
export const KNOWN_MERCHANTS: KnownMerchant[] = [
  m(/\b(uber\s*\*?\s*one)\b/i, "Uber One", "uber.com", "Subscriptions"),
  m(/\buber\s*\*?\s*eats\b/i, "Uber Eats", "ubereats.com", "Drinks & Dining"),
  m(/\b(uber|ubr)\b/i, "Uber", "uber.com", "Transport"),
  m(
    /\bthuisbezorgd|takeaway\.com|just eat\b/i,
    "Thuisbezorgd",
    "thuisbezorgd.nl",
    "Drinks & Dining",
  ),
  m(/\bdeliveroo\b/i, "Deliveroo", "deliveroo.com", "Drinks & Dining"),
  m(/\bmc\s?donald'?s?\b/i, "McDonald's", "mcdonalds.com", "Drinks & Dining"),
  m(/\bdomino'?s\b/i, "Domino's Pizza", "dominos.com", "Drinks & Dining"),
  m(/\bburger king\b/i, "Burger King", "burgerking.com", "Drinks & Dining"),
  m(/\bkfc\b/i, "KFC", "kfc.com", "Drinks & Dining"),
  m(/\bstarbucks\b/i, "Starbucks", "starbucks.com", "Drinks & Dining"),
  m(/\balbert heijn\b|^ah( to go)?( \d+)?$/i, "Albert Heijn", "ah.nl", "Groceries"),
  m(/\bjumbo\b/i, "Jumbo", "jumbo.com", "Groceries"),
  m(/\blidl\b/i, "Lidl", "lidl.com", "Groceries"),
  m(/\baldi\b/i, "Aldi", "aldi.com", "Groceries"),
  m(/\bcarrefour\b/i, "Carrefour", "carrefour.com", "Groceries"),
  m(/\btesco\b/i, "Tesco", "tesco.com", "Groceries"),
  m(/\bmega image\b/i, "Mega Image", "mega-image.ro", "Groceries"),
  m(/\bkaufland\b/i, "Kaufland", "kaufland.com", "Groceries"),
  m(/\bpicnic\b/i, "Picnic", "picnic.app", "Groceries"),
  m(/\bflink\b/i, "Flink", "goflink.com", "Groceries"),
  m(/\bnetflix\b/i, "Netflix", "netflix.com", "Subscriptions"),
  m(/\bspotify\b/i, "Spotify", "spotify.com", "Subscriptions"),
  m(/\byoutube\s*premium\b/i, "YouTube Premium", "youtube.com", "Subscriptions"),
  m(/\bdisney\s?(plus|\+)/i, "Disney+", "disneyplus.com", "Subscriptions"),
  m(/\bpatreon\b/i, "Patreon", "patreon.com", "Subscriptions"),
  m(/\bgithub\b/i, "GitHub", "github.com", "Subscriptions"),
  m(/\bvercel\b/i, "Vercel", "vercel.com", "Subscriptions"),
  m(/\bcloudflare\b/i, "Cloudflare", "cloudflare.com", "Subscriptions"),
  m(/\b(openai|chatgpt)\b/i, "OpenAI", "openai.com", "Subscriptions"),
  m(/\b(anthropic|claude\.ai)\b/i, "Anthropic", "anthropic.com", "Subscriptions"),
  m(/\bcursor\b.*\b(usage|ai|pro)\b/i, "Cursor", "cursor.com", "Subscriptions"),
  m(/\bapple\.com\/bill\b|\bitunes\.com\b/i, "Apple", "apple.com", "Subscriptions"),
  m(/\bhbo\s?max\b/i, "HBO Max", "hbomax.com", "Subscriptions"),
  m(/\bbooking\.com\b/i, "Booking.com", "booking.com", "Travel"),
  m(/\bairbnb\b/i, "Airbnb", "airbnb.com", "Travel"),
  m(/\bryanair\b/i, "Ryanair", "ryanair.com", "Travel"),
  m(/\bklm\b/i, "KLM", "klm.com", "Travel"),
  m(/\bbolt(\.eu)?\b/i, "Bolt", "bolt.eu", "Transport"),
  m(/\bq-?park\b/i, "Q-Park", "q-park.com", "Transport"),
  m(/\beasypark\b/i, "EasyPark", "easypark.com", "Transport"),
  m(/\btotal ?energies\b/i, "TotalEnergies", "totalenergies.com", "Transport"),
  m(/\bshell\b/i, "Shell", "shell.com", "Transport"),
  m(/\besso\b/i, "Esso", "esso.com", "Transport"),
  m(/\b(ns groep|ns\.nl|ns reizigers)\b/i, "NS", "ns.nl", "Transport"),
  m(/\bkpn\b/i, "KPN", "kpn.com", "Utilities"),
  m(/\bziggo\b/i, "Ziggo", "ziggo.nl", "Utilities"),
  m(/\bvodafone\b/i, "Vodafone", "vodafone.com", "Utilities"),
  m(/\bodido\b/i, "Odido", "odido.nl", "Utilities"),
  m(/\btibber\b/i, "Tibber", "tibber.com", "Utilities"),
  m(/\bvattenfall\b/i, "Vattenfall", "vattenfall.com", "Utilities"),
  m(/\beneco\b/i, "Eneco", "eneco.nl", "Utilities"),
  m(/\blemonade\b/i, "Lemonade", "lemonade.com", "Insurance"),
  m(/\binshared\b/i, "InShared", "inshared.nl", "Insurance"),
  m(/\bbol\.com\b/i, "bol.com", "bol.com", "Shopping"),
  m(/\bcoolblue\b/i, "Coolblue", "coolblue.nl", "Shopping"),
  m(/\bamazon\b|\bamzn\b/i, "Amazon", "amazon.com", "Shopping"),
  m(/\bzalando\b/i, "Zalando", "zalando.com", "Shopping"),
  m(/\bh\s?&\s?m\b/i, "H&M", "hm.com", "Shopping"),
  m(/\bintratuin\b/i, "Intratuin", "intratuin.nl", "Household"),
  m(/\bikea\b/i, "IKEA", "ikea.com", "Household"),
  m(/\bsteam(games|powered)?\b/i, "Steam", "steampowered.com", "Entertainment"),
  m(/\bkruidvat\b/i, "Kruidvat", "kruidvat.nl", "Personal Care"),
  m(/\betos\b/i, "Etos", "etos.nl", "Personal Care"),
  m(/\brituals\b/i, "Rituals", "rituals.com", "Personal Care"),
  m(/\bbasic-?\s?fit\b/i, "Basic-Fit", "basic-fit.com", "Fitness"),
  m(/\bclasspass\b/i, "ClassPass", "classpass.com", "Fitness"),
  m(/\bdecathlon\b/i, "Decathlon", "decathlon.com", "Shopping"),
  m(/\bhema\b/i, "HEMA", "hema.nl", "Shopping"),
  m(/\bmedia\s?markt\b/i, "MediaMarkt", "mediamarkt.com", "Shopping"),
  m(/\bhornbach\b/i, "Hornbach", "hornbach.com", "Household"),
  m(/\bpraxis\b/i, "Praxis", "praxis.nl", "Household"),
];

function m(match: RegExp, name: string, domain: string, category: string): KnownMerchant {
  return { match, name, domain, category };
}

/** Plain-language hints for payment notes such as "Burgers n drinks" or "HUUR MEI". */
const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/\b(huur|rent|hypotheek|mortgage)\b/i, "Rent & Mortgage"],
  [/\b(groceries|boodschappen|supermarkt|supermarket)\b/i, "Groceries"],
  [
    /\b(pizza|burgers?|burrito|lunch|dinner|diner|breakfast|ontbijt|brunch|food|eten|drinks?|coffee|koffie|cafe|café|restaurant|sushi|gelato|ramen|borrel|bar)\b/i,
    "Drinks & Dining",
  ],
  [/\b(gemeente|taxes|belasting|municipality)\b/i, "Taxes"],
  [/\b(flights?|hotel|novotel|hostel|airport|trip|vacation|vakantie)\b/i, "Travel"],
  [/\b(parking|parkeren|charging|laden|benzine|fuel|taxi|train|trein)\b/i, "Transport"],
  [/\b(movies?|cinema|bioscoop|concert|festival|tickets?)\b/i, "Entertainment"],
  [/\b(insurance|verzekering)\b/i, "Insurance"],
  [/\b(gift|cadeau)\b/i, "Gifts & Donations"],
  [/\b(kapper|kapsalon|barber|hairdresser|salon)\b/i, "Personal Care"],
  [/\b(apotheek|pharmacy|tandarts|dentist|huisarts|hospital|ziekenhuis)\b/i, "Healthcare"],
  [/\b(gym|sportschool|fitness)\b/i, "Fitness"],
];

export function findKnownMerchant(text: string): KnownMerchant | null {
  return KNOWN_MERCHANTS.find((item) => item.match.test(text)) ?? null;
}

export function categoryFromKeywords(text: string): string | null {
  return CATEGORY_KEYWORDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}
