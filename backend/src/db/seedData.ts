/**
 * Seed data for FruitBasket.
 *  - Reference data (roles, permissions) is upserted every time.
 *  - Demo business data is created only when the database has no products yet, and is built through
 *    the real services so stock batches, ledgers, payments and order histories are all consistent.
 */
import type { Request } from 'express';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { PERMISSION_DESCRIPTIONS, ROLE_DEFINITIONS, type RoleCode } from '../config/rbac.js';
import { cartRepository } from '../repositories/cartRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { authService } from '../services/authService.js';
import { inventoryService } from '../services/inventoryService.js';
import { orderService } from '../services/orderService.js';
import { procurementService } from '../services/procurementService.js';
import { productService } from '../services/productService.js';
import type { AuthContext } from '../types/auth.js';
import { slugify } from '../utils/helpers.js';
import { execute, pool, queryOne, queryRows, withTransaction } from './pool.js';

// ----------------------------------------------------------------------------- reference data
export async function seedReferenceData() {
  await withTransaction(async (conn) => {
    for (const [code, description] of Object.entries(PERMISSION_DESCRIPTIONS)) {
      await execute(conn, 'INSERT INTO permissions (code, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description)', [
        code,
        description,
      ]);
    }
    for (const [code, def] of Object.entries(ROLE_DEFINITIONS)) {
      await execute(
        conn,
        `INSERT INTO roles (code, name, description, is_staff) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), is_staff = VALUES(is_staff)`,
        [code, def.name, def.description, def.isStaff ? 1 : 0],
      );
      const role = await queryOne<{ id: number }>(conn, 'SELECT id FROM roles WHERE code = ?', [code]);
      await execute(conn, 'DELETE FROM role_permissions WHERE role_id = ?', [role!.id]);
      if (def.permissions.length) {
        await execute(
          conn,
          'INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE code IN (?)',
          [role!.id, def.permissions],
        );
      }
    }
  });
}

// ----------------------------------------------------------------------------- demo data
const STAFF: { email: string; name: string; phone: string; roles: RoleCode[] }[] = [
  { email: 'superadmin@fruitbasket.test', name: 'Aarav Mehta', phone: '9810000001', roles: ['super_admin'] },
  { email: 'admin@fruitbasket.test', name: 'Neha Kapoor', phone: '9810000002', roles: ['admin'] },
  { email: 'orchard@fruitbasket.test', name: 'Harish Thakur', phone: '9810000003', roles: ['orchard_manager'] },
  { email: 'inventory@fruitbasket.test', name: 'Sunita Rawat', phone: '9810000004', roles: ['inventory_manager'] },
  { email: 'procurement@fruitbasket.test', name: 'Vikram Singh', phone: '9810000005', roles: ['procurement_manager'] },
  { email: 'wholesale.manager@fruitbasket.test', name: 'Kavita Joshi', phone: '9810000006', roles: ['wholesale_manager'] },
  { email: 'staff@fruitbasket.test', name: 'Rohit Verma', phone: '9810000007', roles: ['retail_staff'] },
  { email: 'delivery@fruitbasket.test', name: 'Manoj Kumar', phone: '9810000008', roles: ['delivery_staff'] },
  { email: 'delivery2@fruitbasket.test', name: 'Suresh Yadav', phone: '9810000009', roles: ['delivery_staff'] },
  { email: 'accounts@fruitbasket.test', name: 'Pooja Iyer', phone: '9810000010', roles: ['accountant'] },
];

const RETAIL_CUSTOMERS = [
  { email: 'customer@example.com', name: 'Priya Sharma', phone: '9876543210', city: 'New Delhi', state: 'Delhi', pincode: '110017', line1: 'B-42, Saket' },
  { email: 'arjun.nair@example.com', name: 'Arjun Nair', phone: '9876500011', city: 'Gurugram', state: 'Haryana', pincode: '122002', line1: 'Tower 5, DLF Phase 2' },
  { email: 'meera.das@example.com', name: 'Meera Das', phone: '9876500012', city: 'Noida', state: 'Uttar Pradesh', pincode: '201301', line1: 'C-118, Sector 50' },
  { email: 'kabir.malhotra@example.com', name: 'Kabir Malhotra', phone: '9876500013', city: 'New Delhi', state: 'Delhi', pincode: '110024', line1: '17, Lajpat Nagar II' },
  { email: 'ananya.reddy@example.com', name: 'Ananya Reddy', phone: '9876500014', city: 'Faridabad', state: 'Haryana', pincode: '121001', line1: 'House 9, Sector 15' },
  { email: 'farhan.ali@example.com', name: 'Farhan Ali', phone: '9876500015', city: 'New Delhi', state: 'Delhi', pincode: '110025', line1: 'Flat 3B, Jamia Nagar' },
];

const CATEGORIES = [
  { name: 'Apples', description: 'Crisp, hand-picked apples from our own orchard in the Shimla hills.', image: '/images/products/apple-red.svg' },
  { name: 'Citrus', description: 'Juicy oranges, kinnows and sweet limes packed with vitamin C.', image: '/images/products/orange.svg' },
  { name: 'Melons', description: 'Refreshing watermelons and musk melons for hot days.', image: '/images/products/watermelon.svg' },
  { name: 'Bananas', description: 'Naturally ripened bananas, sold by the dozen.', image: '/images/products/banana.svg' },
  { name: 'Grapes', description: 'Seedless green and black grapes from Nashik vineyards.', image: '/images/products/grapes-green.svg' },
  { name: 'Mangoes', description: 'The king of fruits — Alphonso and Kesar in season.', image: '/images/products/mango-alphonso.svg' },
  { name: 'Tropical Fruits', description: 'Pomegranates, papayas, pineapples and guavas.', image: '/images/products/pomegranate.svg' },
  { name: 'Exotic Fruits', description: 'Kiwis, dragon fruit and other speciality picks.', image: '/images/products/kiwi.svg' },
];

const ORCHARD_ORIGIN = 'FruitBasket Orchard, Kotkhai, Shimla (HP)';

interface SeedProduct {
  key: string; category: string; sku: string; name: string; short: string; description: string; source: 'orchard' | 'procured';
  origin: string; grade: string; quality: string; unit: 'kg' | 'piece' | 'dozen' | 'box'; unitLabel?: string; price: number;
  compareAt?: number; min?: number; step?: number; max?: number; featured?: boolean; seasonal?: boolean; threshold: number;
  tiers?: [number, number][];
}

const PRODUCTS: SeedProduct[] = [
  { key: 'apple-red', category: 'Apples', sku: 'APL-RD-KG', name: 'Royal Delicious Apple', short: 'Deep red, sweet and crunchy — our signature orchard apple.',
    description: 'Grown on the high-altitude slopes of our Kotkhai orchard, Royal Delicious apples are picked at peak ripeness and cold-stored within hours. Expect a deep red skin, dense white flesh and a balanced sweetness that kids love.\n\nPerfect for snacking, salads and lunchboxes.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Grade A (70–80 mm)', quality: 'Hand-picked, wax-free, cold-chain stored', unit: 'kg', price: 189, compareAt: 220, min: 0.5, step: 0.5, max: 20, featured: true, threshold: 50, tiers: [[20, 155], [50, 145], [100, 135]] },
  { key: 'apple-golden', category: 'Apples', sku: 'APL-GD-KG', name: 'Golden Delicious Apple', short: 'Honey-sweet yellow apples with a tender bite.',
    description: 'Golden Delicious apples from our own trees have a fragrant, honeyed sweetness and thin skin. They are wonderful for baking, stewing and fresh juice.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Grade A (65–75 mm)', quality: 'Naturally ripened, wax-free', unit: 'kg', price: 210, min: 0.5, step: 0.5, max: 20, featured: true, threshold: 40, tiers: [[20, 175], [50, 165]] },
  { key: 'apple-gala', category: 'Apples', sku: 'APL-GL-KG', name: 'Red Gala Apple', short: 'Striped, aromatic and extra crisp.',
    description: 'Our Red Gala trees produce small-to-medium apples with red-orange stripes and a crisp, aromatic crunch. A favourite for fresh eating.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Grade A (60–70 mm)', quality: 'Hand-sorted for colour and firmness', unit: 'kg', price: 239, compareAt: 260, min: 0.5, step: 0.5, max: 15, threshold: 30, tiers: [[20, 199], [50, 189]] },
  { key: 'apple-green', category: 'Apples', sku: 'APL-GS-KG', name: 'Granny Smith Green Apple', short: 'Tart, juicy and perfect for salads.',
    description: 'Bright green and refreshingly tart, our Granny Smith apples hold their shape when cooked and add zing to salads and smoothies.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Grade A', quality: 'Firm, blemish-free selection', unit: 'kg', price: 279, min: 0.5, step: 0.5, max: 10, threshold: 20, tiers: [[20, 235]] },
  { key: 'apple-box', category: 'Apples', sku: 'APL-RD-BX10', name: 'Kinnaur Premium Apple Box (10 kg)', short: 'Our best orchard apples, packed in a 10 kg crate.',
    description: 'A full 10 kg crate of hand-graded Royal Delicious apples — ideal for families, offices and festive gifting. Packed in ventilated corrugated boxes with tissue wraps.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Premium (75 mm+)', quality: 'Tissue-wrapped, crate-packed at the orchard', unit: 'box', unitLabel: '10 kg box', price: 1799, compareAt: 2100, featured: true, threshold: 10, tiers: [[5, 1550], [20, 1450]] },
  { key: 'apple-gift', category: 'Apples', sku: 'APL-GIFT-3', name: 'Orchard Apple Gift Box (3 kg)', short: 'A curated mix of red, golden and green apples.',
    description: 'A beautiful gift box with a mix of Royal Delicious, Golden Delicious and Granny Smith apples from our orchard, finished with a handwritten card.',
    source: 'orchard', origin: ORCHARD_ORIGIN, grade: 'Premium', quality: 'Hand-picked mix, gift-ready packaging', unit: 'box', unitLabel: '3 kg gift box', price: 749, compareAt: 849, max: 10, threshold: 8 },

  { key: 'orange', category: 'Citrus', sku: 'CIT-NAG-KG', name: 'Nagpur Orange', short: 'Sweet, easy-peel oranges from Vidarbha.',
    description: 'Famous for their sweet-tangy juice and loose skin, Nagpur oranges are perfect for fresh juice and snacking.', source: 'procured', origin: 'Nagpur, Maharashtra', grade: 'Grade A', quality: 'Sorted for size and juiciness', unit: 'kg', price: 129, compareAt: 149, min: 1, step: 0.5, max: 15, seasonal: true, featured: true, threshold: 30 },
  { key: 'kinnow', category: 'Citrus', sku: 'CIT-KIN-KG', name: 'Kinnow Mandarin', short: 'Juicy Punjab kinnows, a winter classic.',
    description: 'Kinnows from Abohar, Punjab are bursting with juice. Great for fresh juice, with a lively sweet-sour balance.', source: 'procured', origin: 'Abohar, Punjab', grade: 'Grade A', quality: 'Fresh from the mandi, washed', unit: 'kg', price: 89, min: 1, step: 1, max: 20, seasonal: true, threshold: 40 },
  { key: 'mosambi', category: 'Citrus', sku: 'CIT-MOS-KG', name: 'Sweet Lime (Mosambi)', short: 'Mild, refreshing and great for juice.',
    description: 'Mosambi has a mild sweetness and is a staple for fresh juice. Rich in vitamin C and gentle on the stomach.', source: 'procured', origin: 'Jalna, Maharashtra', grade: 'Grade A', quality: 'Juicy, thin-skinned selection', unit: 'kg', price: 85, min: 1, step: 1, max: 20, threshold: 30 },

  { key: 'watermelon', category: 'Melons', sku: 'MEL-WTR-PC', name: 'Kiran Watermelon', short: 'Crunchy, sweet and seedless-style. Approx. 2.5–3.5 kg each.',
    description: 'Dark-green Kiran watermelons with deep red, crunchy flesh. Each melon is tapped and checked for ripeness before dispatch.', source: 'procured', origin: 'Anantapur, Andhra Pradesh', grade: 'Grade A', quality: 'Ripeness-checked, 2.5–3.5 kg', unit: 'piece', unitLabel: '1 pc (~3 kg)', price: 79, compareAt: 99, max: 6, seasonal: true, featured: true, threshold: 15 },
  { key: 'muskmelon', category: 'Melons', sku: 'MEL-MSK-PC', name: 'Musk Melon', short: 'Fragrant orange flesh, naturally sweet.',
    description: 'Musk melons with an intense aroma and soft, sweet orange flesh. Approx. 1–1.5 kg each.', source: 'procured', origin: 'Lucknow, Uttar Pradesh', grade: 'Grade A', quality: 'Aroma-checked, 1–1.5 kg', unit: 'piece', unitLabel: '1 pc (~1.2 kg)', price: 69, max: 6, seasonal: true, threshold: 15 },

  { key: 'banana', category: 'Bananas', sku: 'BAN-ROB-DZ', name: 'Robusta Banana', short: 'Naturally ripened, carbide-free bananas.',
    description: 'Robusta bananas ripened naturally in ethylene chambers — never with carbide. Creamy, sweet and full of energy.', source: 'procured', origin: 'Jalgaon, Maharashtra', grade: 'Grade A', quality: 'Carbide-free ripening', unit: 'dozen', price: 65, max: 10, featured: true, threshold: 20 },
  { key: 'banana-yelakki', category: 'Bananas', sku: 'BAN-YEL-DZ', name: 'Yelakki Banana', short: 'Small, fragrant and extra sweet.',
    description: 'Yelakki bananas from Karnataka are small, thin-skinned and wonderfully fragrant — a favourite for kids.', source: 'procured', origin: 'Bengaluru Rural, Karnataka', grade: 'Grade A', quality: 'Naturally ripened', unit: 'dozen', price: 89, max: 8, threshold: 15 },

  { key: 'grapes-green', category: 'Grapes', sku: 'GRP-GRN-KG', name: 'Green Seedless Grapes', short: 'Crisp Thompson seedless grapes from Nashik.',
    description: 'Plump, crunchy and seedless — Thompson grapes from Nashik vineyards, washed and packed in breathable punnets.', source: 'procured', origin: 'Nashik, Maharashtra', grade: 'Export quality', quality: 'Residue-tested, punnet-packed', unit: 'kg', price: 119, compareAt: 140, min: 0.5, step: 0.5, max: 10, seasonal: true, threshold: 20 },
  { key: 'grapes-black', category: 'Grapes', sku: 'GRP-BLK-KG', name: 'Black Seedless Grapes', short: 'Rich, sweet Sharad seedless grapes.',
    description: 'Sharad seedless black grapes with a rich, wine-like sweetness and a natural bloom. Packed with antioxidants.', source: 'procured', origin: 'Nashik, Maharashtra', grade: 'Export quality', quality: 'Residue-tested', unit: 'kg', price: 149, min: 0.5, step: 0.5, max: 10, threshold: 15 },

  { key: 'mango-alphonso', category: 'Mangoes', sku: 'MNG-ALP-DZ', name: 'Alphonso Mango (Hapus)', short: 'GI-tagged Ratnagiri Alphonso, naturally ripened.',
    description: 'The legendary Hapus from Ratnagiri — saffron flesh, intense aroma and silky texture. Ripened naturally in hay.', source: 'procured', origin: 'Ratnagiri, Maharashtra', grade: 'Premium (220 g+)', quality: 'GI-tagged, naturally ripened', unit: 'dozen', price: 1199, compareAt: 1399, max: 5, seasonal: true, featured: true, threshold: 5 },
  { key: 'mango-kesar', category: 'Mangoes', sku: 'MNG-KES-KG', name: 'Kesar Mango', short: 'Saffron-sweet mangoes from Gir, Gujarat.',
    description: 'Kesar mangoes from the foothills of Girnar are known for their saffron colour and sweet, fragrant pulp.', source: 'procured', origin: 'Junagadh, Gujarat', grade: 'Grade A', quality: 'Naturally ripened', unit: 'kg', price: 249, min: 1, step: 1, max: 10, seasonal: true, threshold: 10 },

  { key: 'pomegranate', category: 'Tropical Fruits', sku: 'TRP-POM-KG', name: 'Bhagwa Pomegranate', short: 'Ruby-red arils, sweet and juicy.',
    description: 'Bhagwa pomegranates from Solapur with glossy saffron-red skin and deep ruby arils.', source: 'procured', origin: 'Solapur, Maharashtra', grade: 'Grade A (250 g+)', quality: 'Sorted for size and colour', unit: 'kg', price: 199, compareAt: 229, min: 0.5, step: 0.5, max: 10, featured: true, threshold: 20 },
  { key: 'papaya', category: 'Tropical Fruits', sku: 'TRP-PAP-PC', name: 'Red Lady Papaya', short: 'Sweet orange flesh, approx. 1–1.5 kg.',
    description: 'Red Lady papayas with thick, sweet orange flesh — great for breakfast and digestion.', source: 'procured', origin: 'Anand, Gujarat', grade: 'Grade A', quality: 'Ripeness-checked', unit: 'piece', unitLabel: '1 pc (~1.2 kg)', price: 59, max: 6, threshold: 12 },
  { key: 'pineapple', category: 'Tropical Fruits', sku: 'TRP-PIN-PC', name: 'Queen Pineapple', short: 'Golden, tangy-sweet pineapples from the North-East.',
    description: 'Queen pineapples from Tripura are smaller, golden and remarkably sweet with a fragrant tang.', source: 'procured', origin: 'Tripura', grade: 'Grade A', quality: 'Field-ripened', unit: 'piece', price: 75, max: 6, seasonal: true, threshold: 10 },
  { key: 'guava', category: 'Tropical Fruits', sku: 'TRP-GUA-KG', name: 'Allahabad Safeda Guava', short: 'Crunchy, fragrant white guavas.',
    description: 'Allahabad Safeda guavas — crunchy, mildly sweet and loaded with vitamin C.', source: 'procured', origin: 'Prayagraj, Uttar Pradesh', grade: 'Grade A', quality: 'Firm and fresh', unit: 'kg', price: 95, min: 0.5, step: 0.5, max: 10, seasonal: true, threshold: 15 },

  { key: 'kiwi', category: 'Exotic Fruits', sku: 'EXO-KIW-BX', name: 'Green Kiwi (Pack of 3)', short: 'Tangy, vitamin-rich kiwis.',
    description: 'Juicy green kiwis with a bright tang. Sold in packs of three.', source: 'procured', origin: 'Arunachal Pradesh', grade: 'Grade A', quality: 'Firm-ripe', unit: 'box', unitLabel: 'Pack of 3', price: 99, max: 10, threshold: 10 },
  { key: 'dragonfruit', category: 'Exotic Fruits', sku: 'EXO-DRG-PC', name: 'Dragon Fruit (Red Flesh)', short: 'Vibrant pink skin with ruby-red flesh.',
    description: 'Red-fleshed dragon fruit grown in Gujarat — mildly sweet, beautifully coloured and rich in fibre.', source: 'procured', origin: 'Kutch, Gujarat', grade: 'Grade A (350 g+)', quality: 'Hand-selected', unit: 'piece', price: 119, compareAt: 139, max: 6, threshold: 8 },
];

const SUPPLIERS = [
  { name: 'Vidarbha Citrus Growers Co-op', contact: 'Ramesh Deshmukh', phone: '9822001100', city: 'Nagpur', state: 'Maharashtra', fruits: 'Oranges, Sweet lime', terms: 'Net 15' },
  { name: 'Nashik Valley Vineyards', contact: 'Sachin Patil', phone: '9822001101', city: 'Nashik', state: 'Maharashtra', fruits: 'Grapes, Pomegranates', terms: 'Net 15' },
  { name: 'Konkan Mango Traders', contact: 'Anil Sawant', phone: '9822001102', city: 'Ratnagiri', state: 'Maharashtra', fruits: 'Alphonso & Kesar mangoes', terms: 'Advance 50%' },
  { name: 'Azadpur Fresh Fruits Agency', contact: 'Imran Qureshi', phone: '9811001103', city: 'New Delhi', state: 'Delhi', fruits: 'Bananas, Melons, Papaya, Kinnow, Guava, Pineapple', terms: 'Net 7' },
  { name: 'North-East Exotics', contact: 'Lalremruata Sailo', phone: '9436001104', city: 'Guwahati', state: 'Assam', fruits: 'Kiwi, Pineapple, Dragon fruit', terms: 'Net 30' },
];

const TESTIMONIALS = [
  ['Ritika Bansal', 'Gurugram', 5, 'The Royal Delicious apples taste exactly like the ones we used to eat in Shimla. Crisp, sweet and delivered the same evening!'],
  ['Sanjay Arora', 'New Delhi', 5, 'Cash on delivery made it so easy to try FruitBasket. The quality has been consistent for three months now.'],
  ['Hotel Mountview (Chef Dinesh)', 'Noida', 5, 'Our wholesale apple supply has been reliable and the grading is spot on. Great value for bulk orders.'],
  ['Aditi Krishnan', 'Faridabad', 4, 'Loved the gift box — beautifully packed. The Alphonso mangoes were the best we had this season.'],
  ['Mohit Saxena', 'Noida', 5, 'No more carbide-ripened bananas for my kids. Fresh, honest fruit with transparent pricing.'],
  ['Nandini Ghosh', 'Gurugram', 5, 'The delivery staff were polite and the order arrived exactly as described. Highly recommended.'],
] as const;

const EXPENSES: [number, 'orchard' | 'transport' | 'packaging' | 'salaries' | 'utilities' | 'marketing' | 'maintenance' | 'other', number, string][] = [
  [28, 'orchard', 18500, 'Orchard labour — harvesting crew (Block A & B)'],
  [25, 'transport', 12400, 'Refrigerated truck Shimla → Delhi (2 trips)'],
  [22, 'packaging', 6800, 'Corrugated apple crates and tissue wraps'],
  [20, 'utilities', 4200, 'Cold storage electricity bill'],
  [15, 'salaries', 96000, 'Monthly salaries — store & delivery team'],
  [12, 'marketing', 7500, 'Social media campaign — winter apples'],
  [9, 'maintenance', 3200, 'Delivery scooter servicing'],
  [5, 'transport', 6100, 'Mandi pickup — Azadpur (weekly)'],
  [3, 'orchard', 9400, 'Organic manure and orchard spraying'],
  [1, 'packaging', 2900, 'Gift box printing'],
];

const daysAgo = (d: number, hour = 11) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hour, (d * 7) % 60, 0, 0);
  return t;
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Deterministic pseudo-random generator so the seed produces the same data every time. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

async function fakeRequest(userId: number): Promise<Request> {
  const auth = await authService.buildAuthContext(userId, 'seed');
  return { auth, ip: '127.0.0.1', get: () => 'seed-script' } as unknown as Request;
}

export async function seedDemoData() {
  const existing = await queryOne<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM products');
  if (existing && existing.n > 0) {
    console.log('Demo data already present — skipping (run "npm run db:reset" for a fresh database).');
    return;
  }
  const passwordHash = await bcrypt.hash(env.SEED_DEFAULT_PASSWORD, 10);
  const userIds: Record<string, number> = {};

  // --- users
  await withTransaction(async (conn) => {
    for (const s of STAFF) {
      const id = await userRepository.create(conn, { email: s.email, passwordHash, fullName: s.name, phone: s.phone });
      await userRepository.assignRoles(conn, id, s.roles);
      userIds[s.email] = id;
    }
    for (const c of RETAIL_CUSTOMERS) {
      const id = await userRepository.create(conn, { email: c.email, passwordHash, fullName: c.name, phone: c.phone });
      await userRepository.assignRoles(conn, id, ['retail_customer']);
      await userRepository.createCustomerProfile(conn, id);
      await userRepository.createAddress(conn, id, {
        label: 'Home', fullName: c.name, phone: c.phone, line1: c.line1, line2: null, landmark: null, city: c.city, state: c.state,
        pincode: c.pincode, isDefault: true,
      });
      userIds[c.email] = id;
    }
    await userRepository.createAddress(conn, userIds['customer@example.com'], {
      label: 'Office', fullName: 'Priya Sharma', phone: '9876543210', line1: '5th Floor, Ambience Corporate Tower', line2: 'Nelson Mandela Marg',
      landmark: 'Near Vasant Kunj Mall', city: 'New Delhi', state: 'Delhi', pincode: '110070', isDefault: false,
    });

    const wholesalers = [
      { email: 'wholesale@example.com', name: 'Rajesh Gupta', phone: '9899001122', business: 'Gupta Fresh Mart', type: 'retailer', gst: '07AABCG1234F1Z5', status: 'approved', city: 'New Delhi', pincode: '110034' },
      { email: 'hotel.mountview@example.com', name: 'Dinesh Rawat', phone: '9899001123', business: 'Hotel Mountview', type: 'hotel_restaurant', gst: '09AAFHM5678K1Z2', status: 'approved', city: 'Noida', pincode: '201301' },
      { email: 'wholesale.pending@example.com', name: 'Sameer Khan', phone: '9899001124', business: 'Khan Juice Centre', type: 'juice_bar', gst: null, status: 'pending', city: 'Ghaziabad', pincode: '201001' },
    ];
    for (const w of wholesalers) {
      const id = await userRepository.create(conn, { email: w.email, passwordHash, fullName: w.name, phone: w.phone });
      await userRepository.assignRoles(conn, id, ['retail_customer', 'wholesale_customer']);
      await userRepository.createCustomerProfile(conn, id);
      await execute(
        conn,
        `INSERT INTO wholesale_profiles (user_id, business_name, business_type, gst_number, business_address, city, state, pincode,
                                         expected_monthly_volume_kg, status, reviewed_by, reviewed_at, review_notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, w.business, w.type, w.gst, `Shop 12, Main Market, ${w.city}`, w.city, w.city === 'New Delhi' ? 'Delhi' : 'Uttar Pradesh', w.pincode, 400,
          w.status, w.status === 'approved' ? userIds['wholesale.manager@fruitbasket.test'] : null, w.status === 'approved' ? daysAgo(40) : null,
          w.status === 'approved' ? 'GST and shop verified' : null],
      );
      await userRepository.createAddress(conn, id, {
        label: 'Shop', fullName: w.name, phone: w.phone, line1: `Shop 12, Main Market`, line2: w.business, landmark: null, city: w.city,
        state: w.city === 'New Delhi' ? 'Delhi' : 'Uttar Pradesh', pincode: w.pincode, isDefault: true,
      });
      userIds[w.email] = id;
    }
  });
  console.log(`  ✓ ${Object.keys(userIds).length} users`);

  // --- catalogue
  const admin = await fakeRequest(userIds['admin@fruitbasket.test']);
  const categoryIds: Record<string, number> = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const created = await productService.createCategory({ name: c.name, description: c.description, imageUrl: c.image, sortOrder: i, isActive: true }, admin);
    categoryIds[c.name] = created.id;
  }

  const productIds: Record<string, number> = {};
  for (const p of PRODUCTS) {
    const product = await productService.create(
      {
        categoryId: categoryIds[p.category], sku: p.sku, name: p.name, slug: slugify(p.name), shortDescription: p.short, description: p.description,
        sourceType: p.source, origin: p.origin, grade: p.grade, qualityNotes: p.quality, unit: p.unit, unitLabel: p.unitLabel ?? null,
        price: p.price, compareAtPrice: p.compareAt ?? null, minOrderQty: p.min ?? 1, qtyStep: p.step ?? 1, maxOrderQty: p.max ?? null,
        isActive: true, isFeatured: !!p.featured, isSeasonal: !!p.seasonal, lowStockThreshold: p.threshold,
      },
      admin,
    );
    productIds[p.key] = product.id;
    await execute(pool, 'INSERT INTO product_images (product_id, url, alt_text, sort_order, is_primary) VALUES (?, ?, ?, 0, 1), (?, ?, ?, 1, 0)', [
      product.id, `/images/products/${p.key}.svg`, p.name, product.id, `/images/products/${p.key}-detail.svg`, `${p.name} — close-up`,
    ]);
    if (p.tiers) {
      await productService.setWholesalePricing(product.id, { tiers: p.tiers.map(([minQuantity, pricePerUnit]) => ({ minQuantity, pricePerUnit })) }, admin);
    }
  }
  console.log(`  ✓ ${CATEGORIES.length} categories, ${PRODUCTS.length} products`);

  // --- orchard harvests (apples)
  const orchard = await fakeRequest(userIds['orchard@fruitbasket.test']);
  const harvestPlan: [string, string, number, number, string, number][] = [
    ['apple-red', 'Block A — Upper Terrace', 45, 900, 'Grade A', 13.5],
    ['apple-golden', 'Block B — East Slope', 42, 520, 'Grade A', 14.2],
    ['apple-gala', 'Block C — Nursery Row', 38, 300, 'Grade A', 13.8],
    ['apple-green', 'Block B — West Slope', 35, 180, 'Grade A', 11.9],
    ['apple-red', 'Block A — Lower Terrace', 20, 700, 'Grade A', 13.9],
    ['apple-box', 'Block A — Premium Picks', 18, 60, 'Premium', 14.6],
    ['apple-gift', 'Mixed Blocks — Gift Selection', 15, 40, 'Premium', 14.0],
    ['apple-golden', 'Block B — East Slope', 8, 260, 'Grade B', 13.1],
  ];
  for (const [key, block, ago, qty, grade, brix] of harvestPlan) {
    await procurementService.recordHarvest(
      { productId: productIds[key], orchardBlock: block, harvestDate: ymd(daysAgo(ago)), quantity: qty, grade, qualityNotes: 'Firm, good colour; sorted at pack house', brixLevel: brix, productionCost: Math.round(qty * 62) },
      orchard,
    );
  }
  console.log(`  ✓ ${harvestPlan.length} orchard harvest batches`);

  // --- suppliers & procurement
  const procurement = await fakeRequest(userIds['procurement@fruitbasket.test']);
  const supplierIds: number[] = [];
  for (const s of SUPPLIERS) {
    const created = await procurementService.createSupplier(
      { name: s.name, contactPerson: s.contact, phone: s.phone, email: null, gstNumber: null, address: `${s.city} wholesale market`, city: s.city, state: s.state,
        fruitsSupplied: s.fruits, paymentTerms: s.terms, isActive: true },
      procurement,
    );
    supplierIds.push(created.id);
  }
  const pos: [number, number, [string, number, number][], boolean, number][] = [
    // supplier index, days ago, items [key, qty, unit cost], receive?, amount paid fraction
    [0, 30, [['orange', 300, 78], ['mosambi', 200, 48]], true, 1],
    [1, 28, [['grapes-green', 150, 72], ['grapes-black', 100, 95], ['pomegranate', 150, 128]], true, 1],
    [2, 26, [['mango-alphonso', 30, 780], ['mango-kesar', 60, 160]], true, 0.5],
    [3, 21, [['banana', 120, 38], ['banana-yelakki', 60, 55], ['watermelon', 80, 42], ['muskmelon', 60, 36], ['papaya', 60, 30]], true, 1],
    [3, 14, [['kinnow', 250, 52], ['guava', 120, 55], ['pineapple', 50, 40]], true, 0.4],
    [4, 12, [['kiwi', 80, 58], ['dragonfruit', 50, 70]], true, 0],
    [3, 5, [['banana', 100, 39], ['watermelon', 60, 44]], true, 0],
    [0, 1, [['orange', 200, 80]], false, 0],
  ];
  const accountant = await fakeRequest(userIds['accounts@fruitbasket.test']);
  for (const [si, ago, items, receive, paidFraction] of pos) {
    const po = await procurementService.createOrder(
      { supplierId: supplierIds[si], orderDate: ymd(daysAgo(ago)), expectedDate: ymd(daysAgo(Math.max(0, ago - 2))), notes: null,
        items: items.map(([key, quantity, unitCost]) => ({ productId: productIds[key], quantity, unitCost, grade: 'Grade A', qualityNotes: null, expiryDate: ymd(daysAgo(ago - 40)) })) },
      procurement,
    );
    if (receive) await procurementService.receiveOrder(po.id, procurement);
    if (paidFraction > 0) {
      await procurementService.recordPayment(
        po.id,
        { amount: Math.round(po.totalCost * paidFraction * 100) / 100, paidOn: ymd(daysAgo(Math.max(0, ago - 3))), method: 'bank_transfer', reference: `UTR${100000 + po.id}`, notes: null },
        accountant,
      );
    }
    await execute(pool, 'UPDATE procurement_orders SET received_at = ? WHERE id = ? AND received_at IS NOT NULL', [daysAgo(Math.max(0, ago - 1), 9), po.id]);
    await execute(pool, 'UPDATE product_batches b JOIN procurement_items pi ON pi.id = b.procurement_item_id SET b.received_at = ? WHERE pi.procurement_order_id = ?', [daysAgo(Math.max(0, ago - 1), 9), po.id]);
  }
  console.log(`  ✓ ${SUPPLIERS.length} suppliers, ${pos.length} purchase orders`);

  // A spoilage write-off for realism.
  const inventory = await fakeRequest(userIds['inventory@fruitbasket.test']);
  await inventoryService.adjust({ productId: productIds['papaya'], type: 'spoilage', quantityChange: -4, reason: 'Over-ripe after transit', grade: null }, inventory);

  // --- historical orders spread over the last 45 days
  const rand = rng(42);
  const staffReq = await fakeRequest(userIds['staff@fruitbasket.test']);
  const deliveryUsers = [userIds['delivery@fruitbasket.test'], userIds['delivery2@fruitbasket.test']];
  const retailKeys = ['apple-red', 'apple-golden', 'apple-gala', 'orange', 'kinnow', 'banana', 'grapes-green', 'pomegranate', 'watermelon', 'papaya', 'guava', 'apple-gift', 'mango-kesar', 'kiwi', 'banana-yelakki', 'mosambi'];
  const qtyFor = (key: string) => {
    const p = PRODUCTS.find((x) => x.key === key)!;
    const step = p.step ?? 1;
    const min = p.min ?? 1;
    return Math.round((min + step * Math.floor(rand() * 4)) * 1000) / 1000;
  };
  const customerEmails = RETAIL_CUSTOMERS.map((c) => c.email);
  let orderCount = 0;

  for (let i = 0; i < 46; i++) {
    const ago = Math.floor((45 * (46 - i)) / 46);
    const wholesale = i % 9 === 4;
    const email = wholesale ? (i % 2 ? 'wholesale@example.com' : 'hotel.mountview@example.com') : customerEmails[Math.floor(rand() * customerEmails.length)];
    const userId = userIds[email];
    const auth: AuthContext = await authService.buildAuthContext(userId, 'seed');
    const cartId = await cartRepository.ensureCart(userId);
    if (wholesale) {
      await cartRepository.upsertItem(cartId, productIds['apple-red'], 20 + 10 * Math.floor(rand() * 4));
      if (rand() > 0.5) await cartRepository.upsertItem(cartId, productIds['apple-box'], 5);
    } else {
      const lines = 1 + Math.floor(rand() * 3);
      const picked = new Set<string>();
      while (picked.size < lines) picked.add(retailKeys[Math.floor(rand() * retailKeys.length)]);
      for (const key of picked) await cartRepository.upsertItem(cartId, productIds[key], qtyFor(key));
      // Ensure the minimum order value.
      await cartRepository.upsertItem(cartId, productIds['apple-red'], 1);
    }
    const address = (await userRepository.listAddresses(userId))[0];
    const u = await userRepository.findById(userId);
    let placed;
    try {
      placed = await orderService.placeOrder(
        auth,
        { contact: { fullName: u!.full_name, email: u!.email, phone: u!.phone! }, addressId: address.id, deliveryInstructions: i % 5 === 0 ? 'Please call before arriving.' : null, paymentMethod: 'cod' },
        `seed-order-${i}`,
      );
    } catch (error) {
      await cartRepository.clear(cartId);
      console.warn(`  ! skipped seed order ${i}: ${(error as Error).message}`);
      continue;
    }
    orderCount++;
    const orderId = placed.order.id;
    const placedAt = daysAgo(ago, 9 + (i % 10));

    // Progress the order through its lifecycle.
    const fate = ago > 2 ? (i % 11 === 7 ? 'cancelled' : i % 13 === 5 ? 'returned' : i % 17 === 3 ? 'not_collected' : 'delivered') : ['pending', 'confirmed', 'packed'][i % 3];
    if (fate === 'cancelled') {
      await orderService.updateStatus(orderId, 'cancelled', 'Customer requested cancellation by phone', staffReq);
    } else if (fate !== 'pending') {
      await orderService.updateStatus(orderId, 'confirmed', null, staffReq);
      if (fate !== 'confirmed') {
        await orderService.updateStatus(orderId, 'processing', null, staffReq);
        await orderService.updateStatus(orderId, 'packed', null, staffReq);
        const deliveryUser = deliveryUsers[i % 2];
        await orderService.assignDelivery(orderId, deliveryUser, null, staffReq);
        if (fate !== 'packed') {
          const dReq = await fakeRequest(deliveryUser);
          const assignment = (await orderService.myAssignments(dReq.auth!, 'active')).find((a) => a.order.id === orderId)!;
          await orderService.startDelivery(assignment.assignmentId, dReq);
          await orderService.completeDelivery(
            assignment.assignmentId,
            { delivered: true, cashCollected: fate !== 'not_collected', notes: fate === 'not_collected' ? 'Customer promised to pay at store' : null },
            dReq,
          );
          if (fate === 'returned') {
            await orderService.requestReturn(orderId, 'Some fruits were bruised on arrival', await fakeRequest(userId));
            const ret = await queryOne<{ id: number }>(pool, 'SELECT id FROM returns WHERE order_id = ?', [orderId]);
            await orderService.processReturn(ret!.id, { status: 'completed', restock: false, resolutionNote: 'Full refund issued in cash', refundAmount: undefined }, staffReq);
          }
        }
      }
    }

    // Backdate timestamps so reports and charts show a realistic history.
    await execute(pool, 'UPDATE orders SET placed_at = ?, created_at = ? WHERE id = ?', [placedAt, placedAt, orderId]);
    await execute(pool, `UPDATE orders SET delivered_at = DATE_ADD(?, INTERVAL 6 HOUR) WHERE id = ? AND delivered_at IS NOT NULL`, [placedAt, orderId]);
    await execute(pool, `UPDATE orders SET cancelled_at = DATE_ADD(?, INTERVAL 1 HOUR) WHERE id = ? AND cancelled_at IS NOT NULL`, [placedAt, orderId]);
    await execute(
      pool,
      `UPDATE order_status_history h JOIN (SELECT MIN(id) AS min_id FROM order_status_history WHERE order_id = ?) m
          SET h.created_at = DATE_ADD(?, INTERVAL (h.id - m.min_id) * 70 MINUTE) WHERE h.order_id = ?`,
      [orderId, placedAt, orderId],
    );
    await execute(pool, 'UPDATE payments SET collected_at = DATE_ADD(?, INTERVAL 6 HOUR) WHERE order_id = ? AND collected_at IS NOT NULL', [placedAt, orderId]);
    await execute(pool, 'UPDATE payments SET refunded_at = DATE_ADD(?, INTERVAL 30 HOUR) WHERE order_id = ? AND refunded_at IS NOT NULL', [placedAt, orderId]);
    await execute(
      pool,
      `UPDATE delivery_assignments SET assigned_at = DATE_ADD(?, INTERVAL 3 HOUR),
              started_at = IF(started_at IS NULL, NULL, DATE_ADD(?, INTERVAL 4 HOUR)),
              completed_at = IF(completed_at IS NULL, NULL, DATE_ADD(?, INTERVAL 6 HOUR)) WHERE order_id = ?`,
      [placedAt, placedAt, placedAt, orderId],
    );
    await execute(pool, `UPDATE returns SET created_at = DATE_ADD(?, INTERVAL 20 HOUR), processed_at = DATE_ADD(?, INTERVAL 30 HOUR) WHERE order_id = ?`, [placedAt, placedAt, orderId]);
    await execute(pool, `UPDATE inventory_transactions SET created_at = ? WHERE reference_type = 'order' AND reference_id = ? AND type = 'sale'`, [placedAt, orderId]);
  }
  console.log(`  ✓ ${orderCount} historical orders`);

  // Leave something in Priya's cart so the cart page has content on first login.
  const priyaCart = await cartRepository.ensureCart(userIds['customer@example.com']);
  await cartRepository.upsertItem(priyaCart, productIds['apple-red'], 2);
  await cartRepository.upsertItem(priyaCart, productIds['banana'], 1);

  // --- testimonials, expenses, newsletter
  for (const [name, location, rating, message] of TESTIMONIALS) {
    await execute(pool, 'INSERT INTO testimonials (customer_name, location, rating, message) VALUES (?, ?, ?, ?)', [name, location, rating, message]);
  }
  for (const [ago, category, amount, description] of EXPENSES) {
    await execute(pool, 'INSERT INTO expenses (expense_date, category, amount, description, recorded_by) VALUES (?, ?, ?, ?, ?)', [
      ymd(daysAgo(ago)), category, amount, description, userIds['accounts@fruitbasket.test'],
    ]);
  }
  console.log('  ✓ testimonials and expenses');
}

// ----------------------------------------------------------------------------- demo reviews
const REVIEW_TEXTS: { rating: number; title: string; body: string | null }[] = [
  { rating: 5, title: 'Fresh and crisp', body: 'Really fresh, crisp and sweet. Packed carefully and it arrived exactly when promised.' },
  { rating: 5, title: 'Better than the market', body: 'Noticeably better than what I get at the local market. Will order again next week.' },
  { rating: 5, title: 'Great quality', body: 'Every piece was in good condition and the size was consistent. Very happy.' },
  { rating: 4, title: 'Good, would buy again', body: 'Good quality and fair price. One or two pieces were slightly soft but the rest were perfect.' },
  { rating: 4, title: 'Tasty', body: 'Tasty and juicy. Delivery was quick and the rider was polite.' },
  { rating: 5, title: 'Family favourite', body: null },
  { rating: 4, title: 'Nice and sweet', body: 'Sweet and well ripened. A little pricey but you can taste the quality.' },
  { rating: 3, title: 'Decent', body: 'Decent fruit, but a few pieces were smaller than I expected for the price.' },
  { rating: 5, title: 'Worth it', body: 'Worth every rupee. Fresh, clean and nicely packed in a sturdy box.' },
  { rating: 2, title: 'Delivery was late', body: 'The fruit itself was fine but the delivery was almost two hours later than the slot I was told.' },
];

/**
 * Adds realistic sample reviews, but only for customers who really received the product in a delivered
 * (seeded) order, and only when no reviews exist yet. Remove demo data before going live.
 */
export async function seedDemoReviews() {
  const existing = await queryOne<{ n: number }>(pool, 'SELECT COUNT(*) AS n FROM product_reviews');
  if ((existing?.n ?? 0) > 0) return;
  const rows = await queryRows<{ user_id: number; product_id: number; order_id: number; delivered_at: Date | null }>(
    pool,
    `SELECT o.user_id, oi.product_id, MAX(o.id) AS order_id, MAX(o.delivered_at) AS delivered_at
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.status = 'delivered' AND oi.product_id IS NOT NULL
      GROUP BY o.user_id, oi.product_id ORDER BY o.user_id, oi.product_id`,
  );
  const staff = await queryOne<{ id: number }>(pool, "SELECT id FROM users WHERE email = 'admin@fruitbasket.test'");
  let made = 0;
  for (let i = 0; i < rows.length && made < 24; i += 2) {
    const r = rows[i]!;
    const t = REVIEW_TEXTS[made % REVIEW_TEXTS.length]!;
    const when = new Date((r.delivered_at ?? new Date()).getTime() + (1 + (made % 4)) * 86400_000);
    const created = when > new Date() ? new Date() : when;
    const pending = made === 3 || made === 11; // a couple are left for the moderation queue
    const replied = !pending && (t.rating <= 3 || made === 0);
    await execute(
      pool,
      `INSERT INTO product_reviews (product_id, user_id, order_id, rating, title, body, status, moderated_by, moderated_at,
                                    reply_text, replied_by, replied_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.product_id, r.user_id, r.order_id, t.rating, t.title, t.body, pending ? 'pending' : 'approved',
        pending ? null : staff?.id ?? null, pending ? null : created,
        replied ? (t.rating <= 3 ? 'Thank you for telling us. We have shared this with our delivery and packing team and will do better.' : 'Thank you for the kind words. We pick and pack every order the same day.') : null,
        replied ? staff?.id ?? null : null, replied ? created : null, created,
      ],
    );
    made++;
  }
  await execute(
    pool,
    `UPDATE products p SET
       rating_average = COALESCE((SELECT ROUND(AVG(r.rating), 2) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'approved'), 0),
       rating_count = (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'approved')`,
  );
  console.log(`  ✓ ${made} demo reviews`);
}

export async function seedDatabase() {
  if (env.isProduction) {
    throw new Error('Refusing to seed demo accounts in production. Apply migrations only.');
  }

  console.log(`Seeding database "${env.DB_NAME}" ...`);
  await seedReferenceData();
  console.log('  ✓ roles and permissions');
  await seedDemoData();
  await seedDemoReviews();
  console.log('Seed complete. Demo account passwords come from SEED_DEFAULT_PASSWORD.');
}
