const MAP: [RegExp, string][] = [
  [/chai|tea/i, "🍵"],
  [/coffee|latte|cappuccino|espresso/i, "☕"],
  [/chocolate|brownie|cocoa/i, "🍫"],
  [/lassi|shake|smoothie/i, "🥤"],
  [/lime|lemon|soda|mojito/i, "🍋"],
  [/juice|mango/i, "🥭"],
  [/samosa|pakora|kachori/i, "🥟"],
  [/sandwich|club/i, "🥪"],
  [/roll|wrap|kathi/i, "🌯"],
  [/burger/i, "🍔"],
  [/pizza/i, "🍕"],
  [/fries/i, "🍟"],
  [/noodle|ramen|chowmein/i, "🍜"],
  [/rice|biryani|pulao/i, "🍛"],
  [/dosa|idli|uttapam/i, "🥞"],
  [/paneer|cheese/i, "🧀"],
  [/chicken|tikka|kebab/i, "🍗"],
  [/salad/i, "🥗"],
  [/cake|pastry/i, "🍰"],
  [/ice ?cream|sundae|kulfi/i, "🍨"],
  [/jamun|sweet|mithai|rasgulla/i, "🍮"],
  [/shirt|tee|top|kurta/i, "👕"],
  [/jeans|pant|trouser/i, "👖"],
  [/dress|saree/i, "👗"],
  [/shoe|sneaker/i, "👟"],
  [/hair|cut|styling/i, "💇"],
  [/spa|massage|facial/i, "💆"],
  [/nail|mani|pedi/i, "💅"],
  [/room|stay|suite/i, "🛏️"],
  [/medicine|tablet|syrup/i, "💊"],
];

export function itemEmoji(name: string) {
  for (const [re, e] of MAP) if (re.test(name)) return e;
  return "✨";
}
