/** Application-wide constants — no business logic here */
// API
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

// Auth
export const ACCESS_TOKEN_KEY = 'obrix_access'
export const REFRESH_TOKEN_KEY = 'obrix_refresh'
export const USER_KEY = 'obrix_user'

// Analysis
export const BUSINESS_TYPES = [
  { value: 'pharmacy',   label: 'Pharmacy / Medical Store',  icon: '💊', image: '/pharmacy.png' },
  { value: 'stationery', label: 'Stationery / Book Store',  icon: '📚', image: '/stationery.png' },
  { value: 'cafe',       label: 'Cafe / Restaurant',        icon: '☕', image: '/cafe.png' },
  { value: 'grocery',    label: 'Grocery / Supermarket',    icon: '🛒', image: '/grocery.png' },
]

export const RADIUS_OPTIONS = [
  { value: 500,   label: '500m' },
  { value: 1000,  label: '1 km' },
  { value: 2000,  label: '2 km' },
  { value: 5000,  label: '5 km' },
  { value: 10000, label: '10 km' },
]

// Map defaults — centered on Ahmedabad
export const DEFAULT_MAP_CENTER = [23.0225, 72.5714]
export const DEFAULT_MAP_ZOOM = 13

// Factor display config. Keys match the score breakdown of the backend.
export const FACTOR_META = {
  accessibility: { label: 'Accessibility', icon: '🛣️' },
  population: { label: 'Population & Catchment', icon: '👥' },
  commercial: { label: 'Commercial Activity', icon: '🛍️' },
  competition: { label: 'Low Competition', icon: '🏪' },
  environment: { label: 'Green Space', icon: '🌿', extra: true },
}

// Places that the map shows after an analysis
export const PLACE_GROUPS = {
  competitors: { label: 'Competitors', color: '#EF4444' },
  institutions: { label: 'Schools & hospitals', color: '#315CF5' },
  activity: { label: 'Food, banks & offices', color: '#D97706' },
  transport: { label: 'Transport & fuel', color: '#7C3AED' },
  parks: { label: 'Parks', color: '#2E9E55' },
}

export const COMPETITOR_CATEGORIES = {
  pharmacy: ['pharmacies'],
  stationery: ['stationery_shops'],
  cafe: ['cafes'],
  grocery: ['grocery_stores', 'supermarkets', 'convenience_stores'],
}

export function placeGroup(category, businessType) {
  if (COMPETITOR_CATEGORIES[businessType]?.includes(category)) return 'competitors'
  if (['schools', 'hospitals'].includes(category)) return 'institutions'
  if (['bus_stops', 'fuel_stations', 'metro'].includes(category)) return 'transport'
  if (category === 'parks') return 'parks'
  return 'activity'
}
