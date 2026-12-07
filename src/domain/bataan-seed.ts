import type { Place } from './types';

const SEED_TIMESTAMP_MS = Date.UTC(2026, 0, 1);

function seedPlace(
  id: string,
  name: string,
  municipality: Place['municipality'],
  category: Place['category'],
  address: string,
  typicalHours: string,
  typicalPeak: string,
  notes?: string
): Place {
  return {
    id,
    slug: id,
    name,
    municipality,
    category,
    address,
    typicalHours,
    typicalPeak,
    notes,
    source: 'seeded',
    createdAtMs: SEED_TIMESTAMP_MS,
  };
}

export const BATAAN_SEED_PLACES: Place[] = [
  seedPlace(
    'bghmc-opd-abtc',
    'Bataan General Hospital (BGHMC) OPD & Animal Bite Center',
    'Balanga City',
    'health',
    'Manahan St., Tenejero, Balanga City',
    'Mon–Fri 7:00 AM – 4:00 PM (ABTC morning cutoff)',
    '6:30 AM – 10:30 AM',
    'Bring PhilHealth ID, referral slip, or vaccination card for follow-up doses.'
  ),
  seedPlace(
    'balanga-cho-abtc',
    'Balanga City Health Office & Animal Bite Clinic',
    'Balanga City',
    'health',
    'Poblacion, Balanga City',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:00 AM',
    'Anti-rabies vaccine slots can hit daily cutoff early.'
  ),
  seedPlace(
    'limay-rhu-abtc',
    'Limay Rural Health Unit (RHU) & Animal Bite Clinic',
    'Limay',
    'health',
    'Poblacion, Limay, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 10:30 AM',
    'Check stock availability for anti-rabies or tetanus toxoid before lining up.'
  ),
  seedPlace(
    'mariveles-district-hospital',
    'Mariveles District Hospital OPD',
    'Mariveles',
    'health',
    'Roman Superhighway, Mariveles',
    'Mon–Fri 8:00 AM – 4:00 PM',
    '7:30 AM – 11:00 AM'
  ),
  seedPlace(
    'orani-district-hospital',
    'Orani District Hospital OPD & Bite Center',
    'Orani',
    'health',
    'Tala / Mulawin, Orani, Bataan',
    'Mon–Fri 8:00 AM – 4:00 PM',
    '7:30 AM – 10:30 AM'
  ),
  seedPlace(
    'dinalupihan-payumo-hospital',
    'Jose C. Payumo Jr. Memorial Hospital OPD',
    'Dinalupihan',
    'health',
    'San Ramon, Dinalupihan, Bataan',
    'Mon–Fri 8:00 AM – 4:00 PM',
    '7:30 AM – 11:00 AM'
  ),
  seedPlace(
    'orion-rhu',
    'Orion Rural Health Unit (RHU)',
    'Orion',
    'health',
    'Arellano, Orion, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:00 AM'
  ),
  seedPlace(
    'pilar-rhu',
    'Pilar Rural Health Unit (RHU)',
    'Pilar',
    'health',
    'Poblacion, Pilar, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:00 AM'
  ),
  seedPlace(
    'bagac-community-hospital',
    'Bagac Community & Medicare Hospital',
    'Bagac',
    'health',
    'Bagumbayan, Bagac, Bataan',
    'Mon–Fri 8:00 AM – 4:00 PM',
    '8:00 AM – 11:00 AM'
  ),
  seedPlace(
    'the-bunker-bataeno-pass',
    'The Bunker — Bataan Capitol & Bataeño Pass Hub',
    'Balanga City',
    'city_municipal',
    'Capitol Compound, San Jose, Balanga City',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM',
    'Provincial government frontline services, Bataeño Pass assistance, and medical/educational aid.'
  ),
  seedPlace(
    'sss-balanga',
    'SSS Balanga Branch',
    'Balanga City',
    'gov_agency',
    'Don Manuel Banzon Ave., Balanga City',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:30 AM',
    'Number coding applies for selected transactions; bring 2 valid IDs.'
  ),
  seedPlace(
    'lto-balanga',
    'LTO Balanga District Office',
    'Balanga City',
    'gov_agency',
    'Roman Superhighway, Balanga City',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '7:30 AM – 11:00 AM',
    'License renewals, student permits, and vehicle registration.'
  ),
  seedPlace(
    'psa-bataan',
    'PSA CRS Outlet Bataan',
    'Balanga City',
    'gov_agency',
    'Balanga City, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:00 AM',
    'Birth/marriage/CENOMAR certificates and National ID (PhilSys) inquiries.'
  ),
  seedPlace(
    'philhealth-balanga',
    'PhilHealth Local Health Insurance Office Bataan',
    'Balanga City',
    'gov_agency',
    'Balanga City, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:30 AM – 11:30 AM'
  ),
  seedPlace(
    'pagibig-balanga',
    'Pag-IBIG Fund Balanga Branch',
    'Balanga City',
    'gov_agency',
    'Balanga City, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:30 AM – 11:30 AM'
  ),
  seedPlace(
    'nbi-bataan',
    'NBI Bataan Clearance Center',
    'Balanga City',
    'gov_agency',
    'Balanga City, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:00 AM – 11:00 AM',
    'Online appointment reference required prior to biometrics.'
  ),
  seedPlace(
    'bir-rdo20-balanga',
    'BIR RDO 20 Balanga',
    'Balanga City',
    'gov_agency',
    'Balanga City, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'balanga-city-hall',
    'Balanga City Hall',
    'Balanga City',
    'city_municipal',
    'Plaza Mayor de Ciudad de Balanga',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'limay-municipal-hall',
    'Limay Municipal Hall',
    'Limay',
    'city_municipal',
    'Townsite, Limay, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'mariveles-municipal-hall',
    'Mariveles Municipal Hall',
    'Mariveles',
    'city_municipal',
    'Poblacion, Mariveles, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'orani-municipal-hall',
    'Orani Municipal Hall',
    'Orani',
    'city_municipal',
    'Centro I, Orani, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'dinalupihan-municipal-hall',
    'Dinalupihan Municipal Hall',
    'Dinalupihan',
    'city_municipal',
    'San Ramon, Dinalupihan, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'orion-municipal-hall',
    'Orion Municipal Hall',
    'Orion',
    'city_municipal',
    'San Vicente, Orion, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'pilar-municipal-hall',
    'Pilar Municipal Hall',
    'Pilar',
    'city_municipal',
    'Poblacion, Pilar, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'abucay-municipal-hall',
    'Abucay Municipal Hall',
    'Abucay',
    'city_municipal',
    'Laon, Abucay, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'samal-municipal-hall',
    'Samal Municipal Hall',
    'Samal',
    'city_municipal',
    'East Calaguiman, Samal, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'hermosa-municipal-hall',
    'Hermosa Municipal Hall',
    'Hermosa',
    'city_municipal',
    'Poblacion, Hermosa, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'bagac-municipal-hall',
    'Bagac Municipal Hall',
    'Bagac',
    'city_municipal',
    'Pag-asa, Bagac, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'morong-municipal-hall',
    'Morong Municipal Hall',
    'Morong',
    'city_municipal',
    'Poblacion, Morong, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '9:00 AM – 11:30 AM'
  ),
  seedPlace(
    'brgy-townsite-limay',
    'Barangay Townsite Hall (Limay)',
    'Limay',
    'barangay',
    'Townsite, Limay, Bataan',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:30 AM – 11:00 AM',
    'Barangay clearance, indigency, and residency certificates.'
  ),
  seedPlace(
    'brgy-tenejero-balanga',
    'Barangay Tenejero Hall (Balanga)',
    'Balanga City',
    'barangay',
    'Tenejero, Balanga City',
    'Mon–Fri 8:00 AM – 5:00 PM',
    '8:30 AM – 11:00 AM'
  ),
  seedPlace(
    'popup-bataeno-pass-distribution',
    'Bataeño Pass School District & Community Release',
    'Balanga City',
    'popup',
    'Designated DepEd-Bataan / Barangay Covered Courts',
    'Scheduled release days 8:00 AM – 4:00 PM',
    '8:00 AM – 11:00 AM',
    'Add specific barangay pop-up food pack or cash ayuda releases via + Add a Place.'
  ),
];
