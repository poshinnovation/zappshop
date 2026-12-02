/**
 * Sample dish photos (public/dishes, Unsplash License — see CREDITS.md).
 * Items without their own photo show one of these, matched from the name.
 * Order matters: specific dishes first, general ones last.
 */
const RULES: [RegExp, string][] = [
  [/thali/i, "thali"],
  [/pizza/i, "pizza"],
  [/pasta|spaghetti|penne|macaroni/i, "pasta"],
  [/burger/i, "burger"],
  [/sandwich/i, "sandwich"],
  [/garlic bread/i, "garlic-bread"],
  [/fries|chilli potato|chili potato/i, "fries"],
  [/pakora|pakoda|parcel|cutlet|kabab|kebab|samosa/i, "pakora"],
  [/soup/i, "soup"],
  [/cold coffee|iced coffee|frappe/i, "cold-coffee"],
  [/(chocolate|oreo|kitkat|butter ?scotch|coffee|brownie|black ?current|black ?currant).*shake/i, "shake-choc"],
  [/shake/i, "shake"],
  [/mojito|mint|lagoon/i, "mojito"],
  [/lime soda|lemon soda|nimbu|lemonade/i, "lime-soda"],
  [/noodle|chop ?suey|chowmein|chow mein/i, "noodles"],
  [/fried rice|pulao|pulav|biryani|briyani/i, "fried-rice"],
  [/rice/i, "rice"],
  [/naan|kulcha/i, "naan"],
  [/roti|paratha|parantha|chapati|phulka/i, "roti"],
  [/\bdal\b|\bdaal\b|dal makhni|dal makhani|dal tadka/i, "dal"],
  [/channa|chana|chole|chickpea/i, "chana"],
  [/gulab jamun/i, "gulab-jamun"],
  [/ice ?cream|scoop|kulfi|sundae/i, "ice-cream"],
  [/salad|kachumber/i, "salad"],
  [/tikka(?!.*masala)|paneer finger|malai champ|tandoori champ|tikka achari/i, "paneer-tikka"],
  [/paneer|kofta|korma|mushroom|butter masala|mix veg|mixed veg|palak|mutter|matar|champ|curry|sabzi/i, "paneer-curry"],
];

export function dishPhoto(name: string): string | null {
  const hit = RULES.find(([re]) => re.test(name));
  return hit ? `/dishes/${hit[1]}.jpg` : null;
}

/** The item's own photo, or a matching sample photo, or null (show an emoji). */
export function itemPhoto(it: { name: string; image_url?: string | null }): string | null {
  return it.image_url || dishPhoto(it.name);
}
