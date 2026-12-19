/**
 * Which of our categories a kind of place in the name-suggestion-index belongs to. A brand with
 * several kinds, such as a supermarket with petrol stations, gets the one that is highest here.
 */
export const BRAND_KINDS: [category: string, kinds: string][] = [
  ["Groceries", "shop/supermarket"],
  ["Drinks & Dining", "amenity/fast_food amenity/restaurant amenity/cafe"],
  ["Household", "shop/furniture shop/doityourself"],
  ["Shopping", "shop/clothes shop/department_store shop/electronics shop/variety_store"],
  [
    "Travel",
    "tourism/hotel tourism/hostel tourism/motel tourism/guest_house tourism/apartment tourism/camp_site tourism/caravan_site shop/travel_agency office/airline",
  ],
  ["Fitness", "leisure/fitness_centre leisure/sports_centre shop/nutrition_supplements"],
  [
    "Entertainment",
    "amenity/cinema leisure/amusement_arcade leisure/bowling_alley leisure/escape_game leisure/trampoline_park leisure/adult_gaming_centre amenity/nightclub amenity/casino amenity/theatre shop/ticket shop/lottery shop/bookmaker tourism/theme_park tourism/zoo tourism/museum tourism/aquarium",
  ],
  [
    "Healthcare",
    "amenity/pharmacy amenity/hospital amenity/clinic amenity/doctors amenity/dentist healthcare/laboratory healthcare/physiotherapist healthcare/sample_collection shop/optician shop/hearing_aids shop/medical_supply",
  ],
  [
    "Personal Care",
    "shop/hairdresser shop/beauty shop/cosmetics shop/chemist shop/perfumery shop/massage shop/tattoo leisure/sauna leisure/tanning_salon shop/hairdresser_supply",
  ],
  ["Insurance", "office/insurance"],
  [
    "Utilities",
    "shop/telecommunication office/telecommunication office/energy_supplier office/water_utility shop/mobile_phone shop/gas",
  ],
  [
    "Transport",
    "amenity/fuel amenity/charging_station man_made/charge_point amenity/parking amenity/car_rental amenity/car_sharing amenity/bicycle_rental amenity/kick-scooter_rental amenity/motorcycle_rental amenity/taxi amenity/car_wash amenity/vehicle_inspection shop/car_repair shop/car_parts shop/tyres shop/car shop/motorcycle shop/bicycle shop/truck route/railway route/train highway/services",
  ],
  ["Pets", "shop/pet shop/pet_grooming amenity/veterinary amenity/animal_boarding"],
  [
    "Groceries",
    "shop/convenience shop/greengrocer shop/butcher shop/deli shop/dairy shop/cheese shop/seafood shop/health_food shop/frozen_food shop/beverages shop/alcohol shop/wine shop/farm shop/wholesale shop/bakery shop/coffee shop/tea shop/spices shop/water",
  ],
  [
    "Drinks & Dining",
    "amenity/pub amenity/bar amenity/ice_cream amenity/food_court amenity/biergarten shop/pastry shop/confectionery shop/chocolate",
  ],
  [
    "Household",
    "shop/houseware shop/trade shop/hardware shop/garden_centre shop/bed shop/kitchen shop/interior_decoration shop/household_linen shop/paint shop/tiles shop/electrical shop/florist shop/appliance shop/curtain shop/lighting shop/carpet shop/flooring shop/bathroom_furnishing shop/doors shop/laundry shop/dry_cleaning shop/tool_hire shop/storage_rental shop/locksmith shop/fireplace shop/window_blind amenity/vacuum_cleaner",
  ],
  [
    "Shopping",
    "shop/shoes shop/books shop/jewelry shop/sports shop/toys shop/gift shop/watches shop/stationery shop/computer shop/second_hand shop/bag shop/fashion_accessories shop/baby_goods shop/outdoor shop/general shop/leather shop/photo shop/video_games shop/music shop/musical_instrument shop/newsagent shop/kiosk shop/tobacco shop/e-cigarette shop/party shop/craft shop/fabric shop/hifi shop/games shop/anime shop/mall shop/country_store shop/fishing shop/copyshop shop/erotic shop/sewing amenity/post_office amenity/parcel_locker",
  ],
  [
    "Childcare & Education",
    "amenity/kindergarten amenity/childcare amenity/language_school amenity/prep_school amenity/driving_school amenity/music_school",
  ],
  [
    "Financial",
    "amenity/bureau_de_change amenity/money_transfer shop/money_lender shop/pawnbroker office/financial office/financial_advisor office/accountant office/tax_advisor",
  ],
];
