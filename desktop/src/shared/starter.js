// GENERATED from /shared/starter.js by scripts/sync-shared.js - edit the original.
/*
 * The starter list: common products of a Bangladeshi mudi dokan, bundled in the app (works offline).
 * Each line: category key | English name | Bangla name | size (with unit).
 * NO PRICES here on purpose: prices come from the shared FaceLedger catalog (what shops confirmed), or
 * the shopkeeper types them. Nothing is ever invented.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLStarter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // category key -> the category saved on the product (same words as FLProductScan.CATEGORIES)
  const CATS = {
    oil: { en: 'Oil & ghee', bn: 'তেল ও ঘি', chip: ['Oil', 'তেল'] },
    rice: { en: 'Rice', bn: 'চাল', chip: ['Rice', 'চাল'] },
    flour: { en: 'Flour & atta', bn: 'আটা ও ময়দা', chip: ['Atta', 'আটা'] },
    dal: { en: 'Lentils', bn: 'ডাল', chip: ['Dal', 'ডাল'] },
    sugar: { en: 'Sugar & salt', bn: 'চিনি ও লবণ', chip: ['Sugar & salt', 'চিনি-লবণ'] },
    spice: { en: 'Spices', bn: 'মসলা', chip: ['Spices', 'মসলা'] },
    tea: { en: 'Tea & coffee', bn: 'চা ও কফি', chip: ['Tea', 'চা'] },
    snack: { en: 'Biscuits & snacks', bn: 'বিস্কুট ও নাস্তা', chip: ['Snacks', 'নাস্তা'] },
    noodle: { en: 'Biscuits & snacks', bn: 'বিস্কুট ও নাস্তা', chip: ['Noodles', 'নুডলস'] },
    drink: { en: 'Drinks', bn: 'পানীয়', chip: ['Drinks', 'পানীয়'] },
    dairy: { en: 'Dairy', bn: 'দুধ ও দুগ্ধজাত', chip: ['Milk', 'দুধ'] },
    toilet: { en: 'Toiletries', bn: 'প্রসাধনী', chip: ['Toiletries', 'প্রসাধনী'] },
    clean: { en: 'Cleaning', bn: 'পরিষ্কারক', chip: ['Cleaning', 'পরিষ্কার'] },
    baby: { en: 'Baby care', bn: 'শিশুর যত্ন', chip: ['Baby', 'শিশু'] },
    fresh: { en: 'Vegetables & eggs', bn: 'সবজি ও ডিম', chip: ['Fresh', 'কাঁচাবাজার'] },
    other: { en: 'Household', bn: 'গৃহস্থালি', chip: ['Household', 'গৃহস্থালি'] },
  };
  const DATA = `
oil|Teer Soybean Oil|তীর সয়াবিন তেল|1 L
oil|Teer Soybean Oil|তীর সয়াবিন তেল|2 L
oil|Teer Soybean Oil|তীর সয়াবিন তেল|5 L
oil|Rupchanda Soybean Oil|রূপচাঁদা সয়াবিন তেল|1 L
oil|Rupchanda Soybean Oil|রূপচাঁদা সয়াবিন তেল|2 L
oil|Rupchanda Soybean Oil|রূপচাঁদা সয়াবিন তেল|5 L
oil|Fresh Soybean Oil|ফ্রেশ সয়াবিন তেল|1 L
oil|Fresh Soybean Oil|ফ্রেশ সয়াবিন তেল|5 L
oil|Pusti Soybean Oil|পুষ্টি সয়াবিন তেল|1 L
oil|Pusti Soybean Oil|পুষ্টি সয়াবিন তেল|5 L
oil|Bashundhara Soybean Oil|বসুন্ধরা সয়াবিন তেল|1 L
oil|Bashundhara Soybean Oil|বসুন্ধরা সয়াবিন তেল|5 L
oil|Soybean Oil (loose)|খোলা সয়াবিন তেল|1 L
oil|Palm Oil (loose)|খোলা পাম তেল|1 L
oil|Radhuni Mustard Oil|রাঁধুনী সরিষার তেল|500 ml
oil|Radhuni Mustard Oil|রাঁধুনী সরিষার তেল|1 L
oil|Teer Mustard Oil|তীর সরিষার তেল|1 L
oil|Mustard Oil (loose)|খোলা সরিষার তেল|1 L
oil|Pran Ghee|প্রাণ ঘি|200 g
oil|Aarong Dairy Ghee|আড়ং ডেইরি ঘি|200 g
oil|Dalda|ডালডা|500 g
oil|Parachute Coconut Oil|প্যারাসুট নারিকেল তেল|100 ml
oil|Parachute Coconut Oil|প্যারাসুট নারিকেল তেল|200 ml
oil|Jui Coconut Oil|জুঁই নারিকেল তেল|100 ml
rice|Miniket Rice|মিনিকেট চাল|1 kg
rice|Nazirshail Rice|নাজিরশাইল চাল|1 kg
rice|BR-28 Rice|বিআর-২৮ চাল|1 kg
rice|Paijam Rice|পাইজাম চাল|1 kg
rice|Coarse Rice (mota)|মোটা চাল|1 kg
rice|Chinigura Rice (loose)|চিনিগুঁড়া চাল (খোলা)|1 kg
rice|Pran Chinigura Rice|প্রাণ চিনিগুঁড়া চাল|1 kg
rice|Teer Chinigura Rice|তীর চিনিগুঁড়া চাল|1 kg
rice|Rupchanda Chinigura Rice|রূপচাঁদা চিনিগুঁড়া চাল|1 kg
rice|ACI Pure Chinigura Rice|এসিআই পিওর চিনিগুঁড়া চাল|1 kg
rice|Basmati Rice|বাসমতি চাল|1 kg
rice|Flattened Rice (chira)|চিড়া|1 kg
rice|Puffed Rice (muri)|মুড়ি|500 g
flour|Teer Atta|তীর আটা|1 kg
flour|Teer Atta|তীর আটা|2 kg
flour|Fresh Atta|ফ্রেশ আটা|1 kg
flour|Fresh Atta|ফ্রেশ আটা|2 kg
flour|Pran Atta|প্রাণ আটা|1 kg
flour|Bashundhara Atta|বসুন্ধরা আটা|1 kg
flour|ACI Pure Atta|এসিআই পিওর আটা|1 kg
flour|Atta (loose)|খোলা আটা|1 kg
flour|Teer Maida|তীর ময়দা|1 kg
flour|Fresh Maida|ফ্রেশ ময়দা|1 kg
flour|Maida (loose)|খোলা ময়দা|1 kg
flour|Teer Suji|তীর সুজি|500 g
flour|Fresh Suji|ফ্রেশ সুজি|500 g
flour|Suji (loose)|খোলা সুজি|500 g
flour|Besan (gram flour)|বেসন|500 g
flour|Rice Flour|চালের গুঁড়া|500 g
dal|Masoor Dal (fine)|মসুর ডাল (চিকন)|1 kg
dal|Masoor Dal (bold)|মসুর ডাল (মোটা)|1 kg
dal|Moog Dal|মুগ ডাল|1 kg
dal|Mashkalai Dal|মাষকলাই ডাল|1 kg
dal|Khesari Dal|খেসারি ডাল|1 kg
dal|Anchor Dal|অ্যাংকর ডাল|1 kg
dal|Chola Boot (chickpea)|ছোলা বুট|1 kg
dal|Motor Dal|মটর ডাল|1 kg
dal|Teer Masoor Dal|তীর মসুর ডাল|1 kg
dal|ACI Pure Masoor Dal|এসিআই পিওর মসুর ডাল|1 kg
dal|Pran Masoor Dal|প্রাণ মসুর ডাল|1 kg
sugar|Sugar (loose)|খোলা চিনি|1 kg
sugar|Teer Sugar|তীর চিনি|1 kg
sugar|Fresh Sugar|ফ্রেশ চিনি|1 kg
sugar|Deshbandhu Sugar|দেশবন্ধু চিনি|1 kg
sugar|Brown Sugar|লাল চিনি|500 g
sugar|Molasses (gur)|গুড়|500 g
sugar|ACI Pure Salt|এসিআই পিওর লবণ|1 kg
sugar|Molla Salt|মোল্লা লবণ|1 kg
sugar|Fresh Salt|ফ্রেশ লবণ|1 kg
sugar|Pran Salt|প্রাণ লবণ|1 kg
sugar|Confidence Salt|কনফিডেন্স লবণ|1 kg
sugar|Teer Salt|তীর লবণ|1 kg
sugar|Black Salt (bit lobon)|বিট লবণ|100 g
spice|Radhuni Turmeric Powder|রাঁধুনী হলুদ গুঁড়া|100 g
spice|Radhuni Turmeric Powder|রাঁধুনী হলুদ গুঁড়া|200 g
spice|Radhuni Chili Powder|রাঁধুনী মরিচ গুঁড়া|100 g
spice|Radhuni Chili Powder|রাঁধুনী মরিচ গুঁড়া|200 g
spice|Radhuni Coriander Powder|রাঁধুনী ধনিয়া গুঁড়া|100 g
spice|Radhuni Cumin Powder|রাঁধুনী জিরা গুঁড়া|50 g
spice|Radhuni Garam Masala|রাঁধুনী গরম মসলা|40 g
spice|Radhuni Meat Curry Masala|রাঁধুনী মাংসের মসলা|100 g
spice|Radhuni Fish Curry Masala|রাঁধুনী মাছের মসলা|100 g
spice|Radhuni Biryani Masala|রাঁধুনী বিরিয়ানি মসলা|40 g
spice|Radhuni Chotpoti Masala|রাঁধুনী চটপটি মসলা|50 g
spice|Pran Turmeric Powder|প্রাণ হলুদ গুঁড়া|200 g
spice|Pran Chili Powder|প্রাণ মরিচ গুঁড়া|200 g
spice|Pran Coriander Powder|প্রাণ ধনিয়া গুঁড়া|200 g
spice|ACI Pure Turmeric Powder|এসিআই পিওর হলুদ গুঁড়া|200 g
spice|ACI Pure Chili Powder|এসিআই পিওর মরিচ গুঁড়া|200 g
spice|BD Turmeric Powder|বিডি হলুদ গুঁড়া|200 g
spice|BD Chili Powder|বিডি মরিচ গুঁড়া|200 g
spice|Whole Cumin (jeera)|জিরা|100 g
spice|Whole Dry Chili|শুকনা মরিচ|100 g
spice|Cardamom (elach)|এলাচ|50 g
spice|Cinnamon (daruchini)|দারুচিনি|50 g
spice|Cloves (labongo)|লবঙ্গ|25 g
spice|Black Pepper (golmorich)|গোলমরিচ|50 g
spice|Bay Leaf (tejpata)|তেজপাতা|50 g
spice|Panch Phoron|পাঁচফোড়ন|100 g
spice|Mustard Seed (sorisha)|সরিষা|100 g
spice|Kalojira|কালোজিরা|100 g
tea|Ispahani Mirzapore Tea|ইস্পাহানি মির্জাপুর চা|200 g
tea|Ispahani Mirzapore Tea|ইস্পাহানি মির্জাপুর চা|400 g
tea|Ispahani Mirzapore Best Leaf|ইস্পাহানি মির্জাপুর বেস্ট লিফ|400 g
tea|Seylon Family Tea|সিলন ফ্যামিলি চা|400 g
tea|Seylon Gold Tea|সিলন গোল্ড চা|200 g
tea|Fresh Premium Tea|ফ্রেশ প্রিমিয়াম চা|400 g
tea|Kazi & Kazi Tea|কাজী অ্যান্ড কাজী চা|200 g
tea|Taaza Tea|তাজা চা|400 g
tea|Tea Leaves (loose)|খোলা চা পাতা|250 g
tea|Tea Bags|টি ব্যাগ|50 pcs
tea|Nescafe Classic Coffee|নেসক্যাফে ক্লাসিক কফি|50 g
tea|Nescafe Classic Coffee Sachet|নেসক্যাফে ক্লাসিক কফি স্যাশে|2 g
tea|Nescafe 3 in 1 Coffee|নেসক্যাফে থ্রি ইন ওয়ান কফি|1 pcs
tea|Horlicks|হরলিক্স|500 g
tea|Horlicks Jar|হরলিক্স জার|1 kg
snack|Olympic Energy Plus Biscuit|অলিম্পিক এনার্জি প্লাস বিস্কুট|1 packet
snack|Olympic Tip Biscuit|অলিম্পিক টিপ বিস্কুট|1 packet
snack|Olympic Nutty Biscuit|অলিম্পিক নাটি বিস্কুট|1 packet
snack|Olympic Lexus Biscuit|অলিম্পিক লেক্সাস বিস্কুট|1 packet
snack|Olympic Milk Plus Biscuit|অলিম্পিক মিল্ক প্লাস বিস্কুট|1 packet
snack|Danish Vegetable Biscuit|ডেনিশ ভেজিটেবল বিস্কুট|1 packet
snack|Danish Cookies|ডেনিশ কুকিজ|1 packet
snack|Pran Potata Biscuit|প্রাণ পটেটা বিস্কুট|1 packet
snack|Haque Mr. Cookie|হক মিস্টার কুকি|1 packet
snack|Haque Digestive Biscuit|হক ডাইজেস্টিভ বিস্কুট|1 packet
snack|Ifad Funny Biscuit|ইফাদ ফানি বিস্কুট|1 packet
snack|Romania Biscuit|রোমানিয়া বিস্কুট|1 packet
snack|Biscuit (loose)|খোলা বিস্কুট|1 kg
snack|Toast Biscuit|টোস্ট বিস্কুট|1 packet
snack|Cream Biscuit|ক্রিম বিস্কুট|1 packet
snack|Bombay Sweets Chanachur|বোম্বে সুইটস চানাচুর|150 g
snack|Bombay Sweets Potato Crackers|বোম্বে সুইটস পটেটো ক্র্যাকার্স|1 packet
snack|Bombay Sweets Ring Chips|বোম্বে সুইটস রিং চিপস|1 packet
snack|Pran Chanachur|প্রাণ চানাচুর|150 g
snack|Pran Potato Crackers|প্রাণ পটেটো ক্র্যাকার্স|1 packet
snack|Mr. Twist|মিস্টার টুইস্ট|1 packet
snack|Sun Chips|সান চিপস|1 packet
snack|Kurkure|কুরকুরে|1 packet
snack|Chanachur (loose)|খোলা চানাচুর|250 g
snack|Pran Cake|প্রাণ কেক|1 pcs
snack|Bakery Cake|বেকারি কেক|1 pcs
snack|Bread (pauruti)|পাউরুটি|1 pcs
snack|Bun|বনরুটি|1 pcs
snack|Dairy Milk Chocolate|ডেইরি মিল্ক চকলেট|1 pcs
snack|Lollipop|ললিপপ|1 pcs
snack|Chewing Gum|চুইংগাম|1 pcs
snack|Candy (lozenge)|লজেন্স|1 pcs
snack|Peanuts (badam)|বাদাম|250 g
snack|Lachcha Semai|লাচ্ছা সেমাই|200 g
snack|Vermicelli (semai)|সেমাই|200 g
snack|Jhal Muri Mix|ঝালমুড়ি মিক্স|1 packet
noodle|Maggi 2-Minute Noodles|ম্যাগি ২ মিনিট নুডলস|1 packet
noodle|Maggi Noodles Family Pack|ম্যাগি নুডলস ফ্যামিলি প্যাক|1 packet
noodle|Mr. Noodles|মিস্টার নুডলস|1 packet
noodle|Cocola Noodles|কোকোলা নুডলস|1 packet
noodle|Mr. Noodles Family Pack|মিস্টার নুডলস ফ্যামিলি প্যাক|1 packet
noodle|Ifad Egg Noodles|ইফাদ এগ নুডলস|1 packet
noodle|Chowmein Noodles|চাওমিন নুডলস|1 packet
noodle|Macaroni|ম্যাকারনি|1 packet
noodle|Pasta|পাস্তা|1 packet
noodle|Knorr Soup|নর স্যুপ|1 packet
drink|Coca-Cola|কোকা-কোলা|250 ml
drink|Coca-Cola|কোকা-কোলা|500 ml
drink|Coca-Cola|কোকা-কোলা|1 L
drink|Coca-Cola|কোকা-কোলা|2 L
drink|Sprite|স্প্রাইট|250 ml
drink|Sprite|স্প্রাইট|500 ml
drink|Sprite|স্প্রাইট|2 L
drink|Pepsi|পেপসি|250 ml
drink|Pepsi|পেপসি|500 ml
drink|7Up|সেভেন আপ|250 ml
drink|7Up|সেভেন আপ|500 ml
drink|Mojo|মোজো|250 ml
drink|Mojo|মোজো|500 ml
drink|Clemon|ক্লেমন|250 ml
drink|Clemon|ক্লেমন|500 ml
drink|Speed Energy Drink|স্পিড এনার্জি ড্রিংক|250 ml
drink|Tiger Energy Drink|টাইগার এনার্জি ড্রিংক|250 ml
drink|Mountain Dew|মাউন্টেন ডিউ|250 ml
drink|Fanta|ফান্টা|250 ml
drink|Pran Frooto Mango Juice|প্রাণ ফ্রুটো ম্যাঙ্গো জুস|250 ml
drink|Pran Mango Juice|প্রাণ ম্যাঙ্গো জুস|250 ml
drink|Pran Mango Juice|প্রাণ ম্যাঙ্গো জুস|1 L
drink|Shezan Mango Juice|শেজান ম্যাঙ্গো জুস|250 ml
drink|Pran Lichi Drink|প্রাণ লিচু ড্রিংক|250 ml
drink|Pran Lassi|প্রাণ লাচ্ছি|250 ml
drink|Mum Drinking Water|মাম পানি|500 ml
drink|Mum Drinking Water|মাম পানি|1.5 L
drink|Kinley Drinking Water|কিনলে পানি|500 ml
drink|Fresh Drinking Water|ফ্রেশ পানি|500 ml
drink|Aquafina Drinking Water|অ্যাকুয়াফিনা পানি|500 ml
drink|Pran Drinking Water|প্রাণ পানি|500 ml
drink|Tang Orange|ট্যাং অরেঞ্জ|500 g
drink|Glucose (Glucose-D)|গ্লুকোজ ডি|400 g
drink|Orsaline-N|ওরস্যালাইন-এন|1 pcs
dairy|Dano Milk Powder|ডানো গুঁড়া দুধ|500 g
dairy|Dano Milk Powder|ডানো গুঁড়া দুধ|1 kg
dairy|Diploma Milk Powder|ডিপ্লোমা গুঁড়া দুধ|500 g
dairy|Diploma Milk Powder|ডিপ্লোমা গুঁড়া দুধ|1 kg
dairy|Marks Milk Powder|মার্কস গুঁড়া দুধ|500 g
dairy|Marks Milk Powder|মার্কস গুঁড়া দুধ|1 kg
dairy|Fresh Milk Powder|ফ্রেশ গুঁড়া দুধ|500 g
dairy|Fresh Milk Powder|ফ্রেশ গুঁড়া দুধ|1 kg
dairy|Red Cow Milk Powder|রেড কাউ গুঁড়া দুধ|500 g
dairy|Starship Milk Powder|স্টারশিপ গুঁড়া দুধ|500 g
dairy|Nido Milk Powder|নিডো গুঁড়া দুধ|350 g
dairy|Milk Powder Sachet|গুঁড়া দুধ মিনি প্যাক|25 g
dairy|Milk Vita Liquid Milk|মিল্ক ভিটা তরল দুধ|500 ml
dairy|Milk Vita Liquid Milk|মিল্ক ভিটা তরল দুধ|1 L
dairy|Pran Liquid Milk|প্রাণ তরল দুধ|500 ml
dairy|Aarong Liquid Milk|আড়ং তরল দুধ|500 ml
dairy|Farm Fresh Liquid Milk|ফার্ম ফ্রেশ তরল দুধ|500 ml
dairy|Condensed Milk|কনডেন্সড মিল্ক|397 g
dairy|Sweet Yogurt (doi)|মিষ্টি দই|500 g
dairy|Butter|মাখন|100 g
dairy|Cheese Slice|চিজ স্লাইস|1 packet
toilet|Lux Soap|লাক্স সাবান|100 g
toilet|Lux Soap|লাক্স সাবান|150 g
toilet|Lifebuoy Soap|লাইফবয় সাবান|100 g
toilet|Lifebuoy Soap|লাইফবয় সাবান|150 g
toilet|Sandalina Soap|স্যান্ডেলিনা সাবান|100 g
toilet|Meril Milk Soap|মেরিল মিল্ক সাবান|100 g
toilet|Keya Soap|কেয়া সাবান|100 g
toilet|Tibet Soap|তিব্বত সাবান|100 g
toilet|Savlon Soap|স্যাভলন সাবান|100 g
toilet|Dettol Soap|ডেটল সাবান|100 g
toilet|Aromatic Soap|অ্যারোমেটিক সাবান|100 g
toilet|Sunsilk Shampoo|সানসিল্ক শ্যাম্পু|180 ml
toilet|Sunsilk Shampoo Sachet|সানসিল্ক শ্যাম্পু মিনি প্যাক|1 pcs
toilet|Clear Shampoo|ক্লিয়ার শ্যাম্পু|180 ml
toilet|Clinic Plus Shampoo|ক্লিনিক প্লাস শ্যাম্পু|175 ml
toilet|Clinic Plus Shampoo Sachet|ক্লিনিক প্লাস শ্যাম্পু মিনি প্যাক|1 pcs
toilet|Head & Shoulders Shampoo|হেড অ্যান্ড শোল্ডার্স শ্যাম্পু|180 ml
toilet|Meril Baby Shampoo|মেরিল বেবি শ্যাম্পু|110 ml
toilet|Pepsodent Toothpaste|পেপসোডেন্ট টুথপেস্ট|100 g
toilet|Pepsodent Toothpaste|পেপসোডেন্ট টুথপেস্ট|200 g
toilet|Closeup Toothpaste|ক্লোজআপ টুথপেস্ট|100 g
toilet|Colgate Toothpaste|কোলগেট টুথপেস্ট|100 g
toilet|Mediplus Toothpaste|মেডিপ্লাস টুথপেস্ট|100 g
toilet|Toothbrush|টুথব্রাশ|1 pcs
toilet|Glow & Lovely Cream|গ্লো অ্যান্ড লাভলি ক্রিম|50 g
toilet|Fair Look Cream|ফেয়ার লুক ক্রিম|50 g
toilet|Tibet Snow|তিব্বত স্নো|1 pcs
toilet|Meril Petroleum Jelly|মেরিল পেট্রোলিয়াম জেলি|100 ml
toilet|Vaseline|ভ্যাসলিন|100 ml
toilet|Meril Olive Oil|মেরিল অলিভ অয়েল|100 ml
toilet|Hair Oil (Kumarika)|কুমারিকা হেয়ার অয়েল|100 ml
toilet|Tibet Ball Powder|তিব্বত বল পাউডার|1 pcs
toilet|Talcum Powder|ট্যালকম পাউডার|100 g
toilet|Shaving Blade|শেভিং ব্লেড|1 pcs
toilet|Shaving Cream|শেভিং ক্রিম|1 pcs
toilet|Sanitary Napkin (Senora)|সেনোরা স্যানিটারি ন্যাপকিন|1 packet
toilet|Savlon Antiseptic Liquid|স্যাভলন অ্যান্টিসেপটিক লিকুইড|100 ml
toilet|Dettol Antiseptic Liquid|ডেটল অ্যান্টিসেপটিক লিকুইড|100 ml
toilet|Lifebuoy Handwash|লাইফবয় হ্যান্ডওয়াশ|200 ml
toilet|Savlon Handwash|স্যাভলন হ্যান্ডওয়াশ|200 ml
clean|Wheel Washing Powder|হুইল ওয়াশিং পাউডার|500 g
clean|Wheel Washing Powder|হুইল ওয়াশিং পাউডার|1 kg
clean|Rin Washing Powder|রিন ওয়াশিং পাউডার|500 g
clean|Rin Washing Powder|রিন ওয়াশিং পাউডার|1 kg
clean|Surf Excel|সার্ফ এক্সেল|500 g
clean|Surf Excel|সার্ফ এক্সেল|1 kg
clean|Jet Detergent Powder|জেট ডিটারজেন্ট পাউডার|500 g
clean|Keya Detergent Powder|কেয়া ডিটারজেন্ট পাউডার|500 g
clean|Chaka Detergent Powder|চাকা ডিটারজেন্ট পাউডার|500 g
clean|Wheel Laundry Soap|হুইল লন্ড্রি সাবান|1 pcs
clean|Rin Laundry Bar|রিন বার সাবান|1 pcs
clean|Keya Laundry Soap|কেয়া কাপড় কাচা সাবান|1 pcs
clean|Chaka Bar Soap|চাকা বার সাবান|1 pcs
clean|Vim Dishwash Bar|ভিম ডিশওয়াশ বার|1 pcs
clean|Vim Dishwash Liquid|ভিম ডিশওয়াশ লিকুইড|500 ml
clean|Trust Dishwash Bar|ট্রাস্ট ডিশওয়াশ বার|1 pcs
clean|Harpic Toilet Cleaner|হারপিক টয়লেট ক্লিনার|500 ml
clean|Lizol Floor Cleaner|লাইজল ফ্লোর ক্লিনার|500 ml
clean|ACI Aerosol|এসিআই অ্যারোসল|1 pcs
clean|Mortein Coil|মর্টিন কয়েল|1 packet
clean|ACI Mosquito Coil|এসিআই মশার কয়েল|1 packet
clean|Good Knight Mosquito Coil|গুডনাইট মশার কয়েল|1 packet
clean|Bleaching Powder|ব্লিচিং পাউডার|500 g
clean|Phenyl|ফিনাইল|500 ml
clean|Steel Scrubber|স্টিলের জালি|1 pcs
clean|Broom (jharu)|ঝাড়ু|1 pcs
baby|Cerelac (wheat)|সেরেলাক|350 g
baby|Lactogen 1|ল্যাকটোজেন ১|400 g
baby|Lactogen 2|ল্যাকটোজেন ২|400 g
baby|Huggies Diaper|হাগিস ডায়াপার|1 packet
baby|SMC Supermom Diaper|সুপারমম ডায়াপার|1 packet
baby|Molfix Diaper|মলফিক্স ডায়াপার|1 packet
baby|Baby Wipes|বেবি ওয়াইপস|1 packet
baby|Feeder Bottle|ফিডার|1 pcs
baby|Johnson's Baby Powder|জনসন বেবি পাউডার|100 g
baby|Johnson's Baby Oil|জনসন বেবি অয়েল|100 ml
fresh|Potato|আলু|1 kg
fresh|Onion (local)|দেশি পেঁয়াজ|1 kg
fresh|Onion (imported)|আমদানি পেঁয়াজ|1 kg
fresh|Garlic (local)|দেশি রসুন|1 kg
fresh|Garlic (imported)|আমদানি রসুন|1 kg
fresh|Ginger|আদা|1 kg
fresh|Green Chili|কাঁচা মরিচ|250 g
fresh|Egg (farm)|ফার্মের ডিম|1 pcs
fresh|Egg (farm)|ফার্মের ডিম|12 pcs
fresh|Egg (desi)|দেশি ডিম|1 pcs
fresh|Duck Egg|হাঁসের ডিম|1 pcs
fresh|Lemon|লেবু|1 pcs
fresh|Banana|কলা|1 dozen
fresh|Tomato|টমেটো|1 kg
other|Matchbox|ম্যাচ|1 pcs
other|Candle|মোমবাতি|1 pcs
other|AA Battery|পেন্সিল ব্যাটারি|1 pcs
other|Torch Battery|টর্চ ব্যাটারি|1 pcs
other|LED Bulb|এলইডি বাল্ব|1 pcs
other|Polythene Bag|পলিথিন ব্যাগ|1 packet
other|Tissue Paper|টিস্যু পেপার|1 packet
other|Napkin Tissue (Bashundhara)|বসুন্ধরা ন্যাপকিন টিস্যু|1 packet
other|Toilet Tissue|টয়লেট টিস্যু|1 pcs
other|Mobile Recharge Card|মোবাইল রিচার্জ কার্ড|1 pcs
other|Exercise Book|খাতা|1 pcs
other|Ball Pen|বলপেন|1 pcs
other|Pencil|পেন্সিল|1 pcs
other|Rubber Band|রাবার ব্যান্ড|1 packet
other|Thread|সুতা|1 pcs
other|Safety Pin|সেফটিপিন|1 packet
other|Agarbati (incense)|আগরবাতি|1 packet
other|Shoe Polish|জুতার কালি|1 pcs
other|Super Glue|সুপার গ্লু|1 pcs
other|Paper Plate|কাগজের প্লেট|1 packet
other|Plastic Glass|প্লাস্টিকের গ্লাস|1 packet
other|Kerosene|কেরোসিন|1 L
other|Gas Lighter|গ্যাস লাইটার|1 pcs
other|Biri|বিড়ি|1 packet
other|Cigarette|সিগারেট|1 pcs
other|Pan (betel leaf)|পান|1 pcs
other|Supari (betel nut)|সুপারি|100 g
other|Zarda|জর্দা|1 pcs
`;
  const BN_DIG = '০১২৩৪৫৬৭৮৯';
  const BN_UNIT = { L: 'লিটার', ml: 'মিলি', g: 'গ্রাম', kg: 'কেজি', pcs: 'টি', packet: 'প্যাকেট', dozen: 'ডজন' };
  const bnSize = (size) => size.replace(/\d/g, (d) => BN_DIG[d]).replace(/[a-zA-Z]+$/, (u) => BN_UNIT[u] || u).replace(/^(\S+) টি$/, '$1টি');
  const BRANDS = /^(Teer|Rupchanda|Fresh|Pusti|Bashundhara|Radhuni|Pran|ACI|Molla|Confidence|Deshbandhu)\b/;
  /**
   * One product per line. A pack's size is part of its name (Teer Soybean Oil 1 L and 2 L are two products);
   * loose goods (rice, dal, sugar, vegetables... sold by kg / L) get no size in the name, the unit is the
   * kg / L they are priced by, and they are "sold loose" (sell by taka).
   */
  const LIST = DATA.trim().split('\n').map((line, i) => {
    const [cat, en, bn, size] = line.split('|');
    const unit = (size.match(/[a-zA-Z]+$/) || ['pcs'])[0];
    const loose = /\(loose\)/i.test(en) || (['rice', 'dal', 'fresh', 'sugar', 'flour'].includes(cat) && /^1 (kg|L)$/.test(size) && !BRANDS.test(en));
    const single = /^1 (pcs|packet)$/.test(size);
    return {
      id: 's' + i, cat, size, loose, base: en,
      en: loose || single ? en : `${en} ${size}`,
      bn: loose || single ? bn : `${bn} ${bnSize(size)}`,
      unit: loose ? unit : single ? unit : 'pcs',
    };
  });
  return { CATS, LIST };
});
