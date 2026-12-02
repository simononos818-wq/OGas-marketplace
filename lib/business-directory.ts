export type GasBusinessCategory =
  | 'LPG refill plant'
  | 'LPG depot / terminal'
  | 'LPG processing / production'
  | 'LPG supplier / distributor';

export type DirectoryBusiness = {
  slug: string;
  name: string;
  address: string;
  town: string;
  category: GasBusinessCategory;
  description: string;
  listingStatus: 'unclaimed';
  orderStatus: 'not_accepting_orders';
};

export const DELTA_GAS_BUSINESSES: DirectoryBusiness[] = [
  { slug: 'bina-e-cooking-gas', name: 'Bina E - Cooking Gas and Oil Ltd', address: '74 Junction, Old Anwai Road, GRA Phase I, Asaba, Delta State, Nigeria', town: 'Asaba', category: 'LPG refill plant', description: 'Publicly listed LPG refill business lead. Current operations and facility authorisation require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'aa-rano-lpg-asaba', name: 'AA Rano LPG — Asaba', address: 'Okwe, Asaba, Delta State, Nigeria', town: 'Asaba', category: 'LPG refill plant', description: 'Public directory lead for an LPG business in the Asaba area. Exact facility address and current operations require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'egbaoma-gas-plant', name: 'Egbaoma Gas Plant', address: 'Agbor-Eku Road, Ebedei, Delta State, Nigeria', town: 'Ebedei', category: 'LPG processing / production', description: 'Industrial gas-processing lead; not presented as a household refill outlet. Confirm LPG supply role and operating status.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'matrix-energy-tank-farm-warri', name: 'Matrix Energy Tank Farm — Warri', address: 'Warri, Delta State, Nigeria', town: 'Warri', category: 'LPG depot / terminal', description: 'Storage and distribution lead. Bulk or trade enquiries only after the business claims its profile and confirms its LPG services.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'ogbeani-lpg-ipp', name: 'LPG / IPP Ogbeani', address: 'Utagba / Ogbeani, Kwale area, Delta State, Nigeria', town: 'Kwale', category: 'LPG processing / production', description: 'Publicly reported LPG project lead. Project status and operational readiness must be confirmed before any supply enquiry.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'mcmerg-company', name: 'Mcmerg Company Limited', address: 'Umuonaje, Asaba, Delta State, Nigeria', town: 'Asaba', category: 'LPG refill plant', description: 'Public directory lead for LPG refilling. Exact address, current operations and facility authorisation require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'benelta-cooking-gas', name: 'Benelta Cooking Gas Refilling Plant', address: 'Tori, Warri, Delta State, Nigeria', town: 'Warri', category: 'LPG refill plant', description: 'Public directory lead for a cooking-gas refilling business. Current operating status and authorisation require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'tonvi-gas-plant', name: 'Tonvi Gas Plant', address: 'Isiokwe Quarters, Ubulu-Uno Road, Ogwashi-Ukwu, Delta State, Nigeria', town: 'Ogwashi-Ukwu', category: 'LPG refill plant', description: 'Public business listing lead. Confirm exact facility, current LPG services and authorisation with the operator.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'sapele-gas-plant', name: 'Sapele Gas Plant', address: 'Sapele, Delta State, Nigeria', town: 'Sapele', category: 'LPG processing / production', description: 'Industrial gas-processing / LPG recovery lead, not a consumer refill outlet. Confirm current operator and commercial supply route.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'granuel-cooking-gas', name: 'Granuel Cooking Gas Plant', address: 'Okpanam, Delta State, Nigeria', town: 'Okpanam', category: 'LPG refill plant', description: 'Public directory lead for LPG refilling and supply. Current operation and facility authorisation require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'optima-energy-resources', name: 'Optima Energy Resources Ltd', address: '51 Atuwatse II Way, Koko, Delta State, Nigeria', town: 'Koko', category: 'LPG supplier / distributor', description: 'Energy-sector office / depot lead. Confirm whether LPG is currently supplied from this location before displaying supply options.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'prudent-energy-tank-farm', name: 'Prudent Energy Tank Farm', address: 'Arakpa Road, off Ajagbodudu Road, Oghara, Delta State, Nigeria', town: 'Oghara', category: 'LPG depot / terminal', description: 'Terminal / storage lead. Commercial LPG role, operating status and facility authorisation require confirmation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'weneo-nigeria', name: 'WENEO Nigeria Limited', address: 'Refinery Road, Effurun, Warri, Delta State, Nigeria', town: 'Effurun', category: 'LPG refill plant', description: 'Public directory lead for an LPG facility. Confirm exact facility identity, operating status and authorisation.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'matrix-lpg-depot', name: 'Matrix LPG Depot', address: 'Km 3 Road, Ifi, Ode-Itsekiri, Delta State, Nigeria', town: 'Warri', category: 'LPG depot / terminal', description: 'LPG storage / distribution lead. Bulk enquiries only after profile claim and confirmation of the operator and services.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'matrix-gas-ifiekporo', name: 'Matrix Gas — Ifiekporo', address: 'Km 5, New Road, Ifiekporo, Delta State, Nigeria', town: 'Warri', category: 'LPG depot / terminal', description: 'Industrial LPG facility lead. Confirm exact site, operator, current operations and approved commercial role.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
  { slug: 'mitan-energy-company', name: 'Mitan Energy Company Limited', address: '7 Evivie Close, Airport Road, Warri, Delta State, Nigeria', town: 'Warri', category: 'LPG supplier / distributor', description: 'Energy sourcing / wholesale distribution lead; this address may be an office rather than a filling plant. Confirm LPG services.', listingStatus: 'unclaimed', orderStatus: 'not_accepting_orders' },
];

export function getDirectoryBusiness(slug: string): DirectoryBusiness | undefined {
  return DELTA_GAS_BUSINESSES.find((business) => business.slug === slug);
}
