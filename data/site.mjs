export const company = {
  name: 'Zephyr Rentals',
  property: 'Old Town Lofts',
  address: '7858 E Glenrosa Ave',
  city: 'Scottsdale',
  state: 'Arizona',
  zip: '85251',
  email: 'customerservice@zephyrproperty.com',
  phone: '+17194398504',
  phoneLabel: '(719) 439-8504',
  bookingOrigin: 'https://zephyrstr.guestybookings.com',
  bookingPath: '/en/properties',
  checkIn: '4:00 PM',
  checkOut: '10:00 AM',
};
export const units = [
  {
    id: 1,
    name: 'Loft One',
    eyebrow: 'A BRIGHT BEGINNING',
    headline: 'Let the light in.',
    summary:
      'Tall windows. A gentle sweep of white stairs. The kind of space that makes staying in feel like part of the trip.',
    description:
      'Morning light moves through the double-height living room while the day waits outside. Make coffee in your own kitchen, take it to the private patio, and decide how little—or how much—you want to do. Upstairs, the loft suite gives you another place to retreat, read, or finish some work before the evening begins.',
    cover: 131,
    secondary: 14,
    bedroom: 22,
    patio: 45,
    featured: [131, 14, 22, 30, 18, 45, 38, 47],
    listingId: '69616531c5c0f4003b186ca4',
    tone: 'pearl',
  },
  {
    id: 2,
    name: 'Loft Two',
    eyebrow: 'A RHYTHM OF YOUR OWN',
    headline: 'Room to find your rhythm.',
    summary:
      'Warm wood floors, a sculptural black staircase, and a private patio with a splash of turquoise.',
    description:
      'A proper dining table for a slow breakfast. An open living space for the stories you bring home. Loft Two pairs an easygoing downstairs with a bedroom above, giving everyone room to move through the day at their own pace. End the afternoon on the patio, then head out when Old Town starts to glow.',
    cover: 138,
    secondary: 53,
    bedroom: 57,
    patio: 68,
    featured: [138, 53, 57, 61, 54, 68, 66, 71],
    listingId: '6961652c3a5f0600147da199',
    tone: 'sky',
  },
  {
    id: 3,
    name: 'Loft Three',
    eyebrow: 'SETTLE INTO SOMETHING LOVELY',
    headline: 'A softer pace. A welcome retreat.',
    summary:
      'Airy living, a tucked-away loft suite, and a sunny courtyard for the moments between your plans.',
    description:
      'Come back from a Greenbelt walk, leave the day at the door, and settle into a home with room to breathe. Loft Three makes the small things feel easy: a kitchen of your own, bedrooms on separate levels, and a private patio for a quiet pause. The best part of your itinerary might just be coming back.',
    cover: 146,
    secondary: 74,
    bedroom: 84,
    patio: 104,
    featured: [146, 74, 84, 92, 81, 104, 90, 107],
    listingId: '6961651ad80acd001276ada1',
    tone: 'sand',
  },
];
export const amenities = [
  ['sun', 'Light-filled, two-level living', 'Vaulted ceilings and a distinctive spiral staircase.'],
  ['bed', 'Two bedrooms, two bathrooms', 'Separate sleeping spaces and room for your own routine.'],
  [
    'kitchen',
    'A kitchen of your own',
    'Make breakfast, stay in for dinner, or bring a favorite bite home.',
  ],
  ['leaf', 'Your own private patio', 'Outdoor space for coffee and slower evenings.'],
  ['laundry', 'In-unit laundry', 'Pack lighter. Settle in for longer.'],
  ['car', 'Assigned covered parking', 'A simple place to leave the car while you settle in.'],
  [
    'laptop',
    'Room to work, room to pause',
    'Workspace upstairs, with the rest of Scottsdale waiting outside.',
  ],
  [
    'path',
    'The Greenbelt beside you',
    'Walking and cycling paths, open space, and a new morning ritual.',
  ],
];
export const experiences = [
  {
    id: 'greenbelt',
    name: 'The Scottsdale Greenbelt',
    category: 'Outdoors',
    image: '/assets/photos/128-large.webp',
    imageAlt: 'Aerial photograph of the Scottsdale Greenbelt near Old Town Lofts',
    description:
      'Start without a schedule. Follow the walking and cycling paths, find a patch of shade, and let time outside become part of your day.',
    url: 'https://www.scottsdaleaz.gov/parks/greenbelt',
    map: 'Scottsdale Greenbelt',
  },
  {
    id: 'pedal-jets',
    name: 'Pedal Jets',
    category: 'Outdoors',
    image: '/assets/guide/experience-01.webp',
    imageAlt: 'Electric-bike riding photograph from the Zephyr guide',
    description:
      'Two wheels, a breeze, and a different view of Scottsdale. Explore local e-bike rentals before setting out on your own route.',
    url: 'https://www.pedaljets.com/',
    map: 'Pedal Jets Scottsdale',
  },
  {
    id: 'tours',
    name: 'Discover with a local guide',
    category: 'Experiences',
    image: '/assets/guide/experience-02.webp',
    imageAlt: 'Phoenix skyline at sunset, from the original Zephyr leisure guide',
    description:
      'A sightseeing golf-cart tour, a pedal-bar outing, or a walking food tour: browse the experiences in the original Zephyr guide and choose the kind of afternoon you have in mind.',
    url: 'https://www.viator.com/',
    map: 'Old Town Scottsdale',
  },
  {
    id: 'artwalk',
    name: 'Scottsdale ArtWalk',
    category: 'Arts & culture',
    image: '/assets/guide/experience-03.webp',
    imageAlt: 'Gallery artwork and sculpture from the Zephyr ArtWalk guide',
    description:
      'An evening made for wandering. Follow the Arts District’s galleries, take your time with a painting, and see where the next open door leads.',
    url: 'https://oldtownscottsdaleaz.com/events/weekly-artwalk/',
    map: 'Scottsdale Arts District',
  },
  {
    id: 'civic-center',
    name: 'Civic Center Park',
    category: 'Outdoors',
    image: '/assets/guide/experience-04.webp',
    imageAlt: 'An evening outdoor performance from the Zephyr Civic Center guide',
    description:
      'Make room for open space, public art, and the changing rhythm of downtown. Check the current calendar for performances and events.',
    url: 'https://oldtownscottsdaleaz.com/the-districts/civic-center-park/',
    map: 'Scottsdale Civic Center',
  },
  {
    id: 'old-town-map',
    name: 'Old Town, at your own pace',
    category: 'Plan your day',
    image: '/assets/guide/experience-05.webp',
    imageAlt: 'Official Old Town Scottsdale kiosk map from the original Zephyr guide',
    description:
      'A useful starting point for your own discoveries. Open the district map, save a few stops, and leave room for an unexpected favorite.',
    url: 'https://oldtownscottsdaleaz.com/wp-content/uploads/2025/03/OldTown_KioskMap_Website.pdf',
    map: 'Old Town Scottsdale',
  },
];
export const faqs = [
  [
    'Where are the Old Town Lofts?',
    'At 7858 E Glenrosa Ave, Scottsdale, Arizona 85251, beside the Scottsdale Greenbelt. Old Town dining, galleries, and shopping are a short drive or rideshare away.',
  ],
  [
    'How do I book?',
    'Choose a loft and your dates, then continue to our existing Guesty booking site. Live availability, the total price, any fees, and cancellation terms are shown there before you reserve.',
  ],
  [
    'Can our group book more than one loft?',
    'The three lofts are in the same building. Check each loft’s availability separately, or contact us to talk through your plans. Each reservation and its terms are confirmed through Guesty.',
  ],
  [
    'Are the lofts step-free?',
    'No. These are two-level homes connected by spiral stairs, with an open loft sleeping area upstairs. Please consider your group’s mobility needs and review the booking listing before reserving.',
  ],
  [
    'What should I know about house rules?',
    'The current Guesty listing is the source for the house rules and booking terms, including restrictions relating to children, pets, smoking, and events. Please read those details before booking and contact us with any questions.',
  ],
  [
    'What time is check-in and check-out?',
    'The current listing shows check-in from 4:00 PM and check-out by 10:00 AM. Your reservation confirmation and messages from the host contain the final details and arrival instructions.',
  ],
  [
    'Are entry codes and Wi-Fi details on this website?',
    'Your private access details come directly from the host with your reservation. This public guide keeps those details private.',
  ],
  [
    'How current are the local recommendations?',
    'The guide brings together the recommendations from the original Zephyr website. Menus, hours, events, and venues can change, so use the linked official websites to check the latest details before heading out.',
  ],
];
