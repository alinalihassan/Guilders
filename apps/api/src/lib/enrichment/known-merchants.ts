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
  m(/\bburger king\b|^bk \d+\b/i, "Burger King", "burgerking.com", "Drinks & Dining"),
  m(/\bkfc\b/i, "KFC", "kfc.com", "Drinks & Dining"),
  m(/\bstarbucks\b/i, "Starbucks", "starbucks.com", "Drinks & Dining"),
  m(/\bdirk v(an )?d(en )?\s?broek\b/i, "Dirk", "dirk.nl", "Groceries"),
  m(/\balbert heijn\b|^ah( to go)?( \d+)?$/i, "Albert Heijn", "ah.nl", "Groceries"),
  m(/\bjumbo\b/i, "Jumbo", "jumbo.com", "Groceries"),
  // The name of the shop's owner follows, and banks write the chain in capitals.
  m(/^PLUS (?!SIZE|ONE|FITNESS|ULTRA)\p{L}{3,}/u, "Plus", "plus.nl", "Groceries"),
  m(/\blidl\b/i, "Lidl", "lidl.com", "Groceries"),
  m(/\baldi\b/i, "Aldi", "aldi.com", "Groceries"),
  m(/\bcarrefour\b/i, "Carrefour", "carrefour.com", "Groceries"),
  m(/\btesco\b/i, "Tesco", "tesco.com", "Groceries"),
  m(/\bmega ?image\b/i, "Mega Image", "mega-image.ro", "Groceries"),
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
  m(/\bholland2stay\b/i, "Holland2Stay", "holland2stay.com", "Rent & Mortgage"),
  // The campus is where people who work there have lunch.
  m(/\bbooking\.com\b(?! campus)/i, "Booking.com", "booking.com", "Travel"),
  m(/\bairbnb\b/i, "Airbnb", "airbnb.com", "Travel"),
  m(/\bryanair\b/i, "Ryanair", "ryanair.com", "Travel"),
  m(/\bklm\b/i, "KLM", "klm.com", "Travel"),
  m(/\bbolt(\.eu)?\b/i, "Bolt", "bolt.eu", "Transport"),
  // Checking in with a bank card: every trip has its own code instead of a name.
  m(/\bovpay\b|^nlov[a-z\d]{8,}/i, "OVpay", "ovpay.nl", "Transport"),
  m(/\bq-?park\b/i, "Q-Park", "q-park.com", "Transport"),
  m(/\beasypark/i, "EasyPark", "easypark.com", "Transport"),
  m(/\btotal ?energies\b/i, "TotalEnergies", "totalenergies.com", "Transport"),
  m(/\bshell\b/i, "Shell", "shell.com", "Transport"),
  m(/\besso\b/i, "Esso", "esso.com", "Transport"),
  m(/\b(ns groep|ns\.nl|ns reizigers)\b/i, "NS", "ns.nl", "Transport"),
  m(/\btesla\b/i, "Tesla", "tesla.com", "Transport"),
  m(/\btfl\b|\btransport for london\b/i, "TfL", "tfl.gov.uk", "Transport"),
  m(/\bwaternet\b/i, "Waternet", "waternet.nl", "Utilities"),
  m(/\bgreenchoice\b/i, "Greenchoice", "greenchoice.nl", "Utilities"),
  m(/\bkpn\b/i, "KPN", "kpn.com", "Utilities"),
  m(/\bziggo\b/i, "Ziggo", "ziggo.nl", "Utilities"),
  m(/\bvodafone\b/i, "Vodafone", "vodafone.com", "Utilities"),
  m(/\bodido\b/i, "Odido", "odido.nl", "Utilities"),
  m(/\btibber\b/i, "Tibber", "tibber.com", "Utilities"),
  m(/\bvattenfall\b/i, "Vattenfall", "vattenfall.com", "Utilities"),
  m(/\beneco\b/i, "Eneco", "eneco.nl", "Utilities"),
  m(/\blemonade\b/i, "Lemonade", "lemonade.com", "Insurance"),
  m(/\buniv[eé]\b/i, "Univé", "unive.nl", "Insurance"),
  m(/\bcz (groep|zorgverzeker\w*)/i, "CZ", "cz.nl", "Insurance"),
  m(/\basr (ikz|zorg|verzekering\w*|schade|leven)\b/i, "a.s.r.", "asr.nl", "Insurance"),
  m(/\bfreo\b/i, "Freo", "freo.nl", "Financial"),
  m(/\bduo hoofdrekening\b/i, "DUO", "duo.nl", "Financial"),
  m(/\bbelastingdienst\b/i, "Belastingdienst", "belastingdienst.nl", "Taxes"),
  m(/\b(cardmarket|sammelkartenmarkt)\b/i, "Cardmarket", "cardmarket.com", "Hobbies"),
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
  m(/\bominimo\b/i, "Ominimo", "ominimo.eu", "Insurance"),
  m(/\bhms\s?host\b/i, "HMSHost", "hmshost.com", "Drinks & Dining"),
  m(/\b(the )?new ?motion\b/i, "Shell Recharge", "shellrecharge.com", "Transport"),
  m(/\boasa\b/i, "OASA", "oasa.gr", "Transport"),
  m(/\bsecretlab\b/i, "Secretlab", "secretlab.eu", "Household"),
  m(/\bsickboards\b/i, "Sickboards", "sickboards.nl", "Hobbies"),
  m(/\bpragmatic ?engineer\b/i, "The Pragmatic Engineer", "pragmaticengineer.com", "Subscriptions"),
  m(/\bin3\b/i, "in3", "payin3.eu", "Shopping"),
  m(/\blunch ?money\b/i, "Lunch Money", "lunchmoney.app", "Subscriptions"),
  m(/\bt3 ?chat\b/i, "T3 Chat", "t3.chat", "Subscriptions"),
  m(/\b(koninklijke )?post ?nl\b/i, "PostNL", "postnl.nl", "Shopping"),
  m(/\bde bijenkorf\b/i, "De Bijenkorf", "debijenkorf.nl", "Shopping"),
  m(/\bbazaar ?of ?magic\b/i, "Bazaar of Magic", "bazaarofmagic.eu", "Hobbies"),
  m(/\bpawshake\b/i, "Pawshake", "pawshake.com", "Pets"),
  m(/\bmetrorex\b/i, "Metrorex", "metrorex.ro", "Transport"),
  m(/\bgymly\b/i, "Gymly", "gymly.io", "Fitness"),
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

/**
 * Words that give a payment away, in notes such as "Burgers n drinks" or "HUUR MEI" and in names
 * such as "Stadsbakkerij". First match wins.
 */
const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/\b(huur|rent|hypotheek|mortgage|miete|loyer|alquiler|affitto|chirie)\b/i, "Rent & Mortgage"],
  [/\b(dieren(arts|kliniek|winkel)\w*|tierarzt|veterinar\w*|vet|pet\s?shop|trimsalon)\b/i, "Pets"],
  [
    /\b(groceries|boodschappen|super(markt|market|marche|marché|mercado|mercato)|minimarket|alimentari?|slijterij)\b|\w*(slagerij|bakkerij|boulangerie|bäckerei|metzgerei|groenteboer)\b/i,
    "Groceries",
  ],
  [
    /\b(pizza|burgers?|burrito|lunch|dinner|diner|breakfast|ontbijt|brunch|food|eten|drinks?|coffee|koffie|caff?[eè]|café|cafenea|espresso|restaurante?|ristorante|trattoria|osteria|bistro|brasserie|pizzeria|sushi|gelato|gelateria|ijssalon|ramen|tapas|kebab|snackbar|borrel|pub|bar)\b|\w*(restaurant|eetcafe|eetcafé|pizzeria)\b/i,
    "Drinks & Dining",
  ],
  [/\b(gemeente|taxes|belasting\w*|municipality|finanzamt)\b/i, "Taxes"],
  [
    /\b(flights?|hotels?|novotel|hostel|airport|airlines?|camping|trip|vacation|vakantie)\b/i,
    "Travel",
  ],
  [
    /\b(parking|parkeren|parkhaus|charging|laden|benzine|fuel|tankstation|tankstelle|taxi|train|trein|carwash)\b|\bfietsen?(winkel|maker)\w*\b/i,
    "Transport",
  ],
  [
    /\b(movies?|cinema|bioscoop|kino|concert|festival|tickets?|theater|theatre|museum|musée|museo)\b/i,
    "Entertainment",
  ],
  [/\b(insurance|\w*verzekering(en)?|versicherung|assurances?|asigurari)\b/i, "Insurance"],
  [/\b(gift|cadeau|donatie|donation)\b/i, "Gifts & Donations"],
  [
    /\b(kapper|kapsalon|barber(shop)?|hairdresser|coiffeur|friseur|salon|nails)\b/i,
    "Personal Care",
  ],
  [
    /\b(apothee?ke?|pharmac(y|ie)|farmaci[ae]|tandarts\w*|dentist|dental|huisarts\w*|hospital|ziekenhuis|fysio\w*)\b/i,
    "Healthcare",
  ],
  [/\b(gym|sportschool|fitness|yoga|pilates|padel|zwembad)\b/i, "Fitness"],
  [
    /\b(kinderopvang|kinderdagverblijf|universiteit|university|hogeschool|rijschool)\b/i,
    "Childcare & Education",
  ],
  [/\b(skate\w*|bouldering|boulder\w*|boekhandel|bookshop|bookstore)\b/i, "Hobbies"],
  [/\b(bouwmarkt|tuincentrum|meubelen|bloemist)\b/i, "Household"],
];

export function findKnownMerchant(text: string): KnownMerchant | null {
  return KNOWN_MERCHANTS.find((item) => item.match.test(text)) ?? null;
}

export function categoryFromKeywords(text: string): string | null {
  return CATEGORY_KEYWORDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}
