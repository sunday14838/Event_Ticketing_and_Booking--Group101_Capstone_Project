export const mockEvents = [
  {
    id: "lagos-jazz-night",
    title: "Lagos Jazz Night",
    city: "Lagos",
    venue: "Civic Centre",
    date: "2027-03-20T17:00:00.000Z",
    published: true,
    tiers: [
      { id: "lagos-general", name: "General", priceCents: 250000, capacity: 100, sold: 22, available: 78 },
      { id: "lagos-vip", name: "VIP", priceCents: 500000, capacity: 30, sold: 30, available: 0 }
    ]
  },
  {
    id: "abuja-tech-meetup",
    title: "Abuja Tech Meetup",
    city: "Abuja",
    venue: "International Conference Centre",
    date: "2027-04-10T10:00:00.000Z",
    published: true,
    tiers: [
      { id: "abuja-standard", name: "Standard", priceCents: 10000, capacity: 200, sold: 135, available: 65 },
      { id: "abuja-premium", name: "Premium", priceCents: 75000, capacity: 50, sold: 12, available: 38 }
    ]
  },
  {
    id: "enugu-food-festival",
    title: "Enugu Food & Culture Festival",
    city: "Enugu",
    venue: "Polo Park",
    date: "2027-05-01T12:00:00.000Z",
    published: true,
    tiers: [
      { id: "enugu-entry", name: "Festival Entry", priceCents: 50000, capacity: 500, sold: 500, available: 0 }
    ]
  },
  {
    id: "port-harcourt-comedy",
    title: "Port Harcourt Comedy Show",
    city: "Port Harcourt",
    venue: "The Hub",
    date: "2027-06-18T19:30:00.000Z",
    published: true,
    tiers: [
      { id: "ph-general", name: "General", priceCents: 150000, capacity: 150, sold: 50, available: 100 },
      { id: "ph-vvip", name: "VVIP", priceCents: 350000, capacity: 40, sold: 40, available: 0 }
    ]
  },
  {
    id: "draft-lagos-workshop",
    title: "Draft Lagos Workshop",
    city: "Lagos",
    venue: "Tech Hub",
    date: "2027-07-05T09:00:00.000Z",
    published: false,
    tiers: [
      { id: "draft-workshop", name: "Workshop Seat", priceCents: 20000, capacity: 25, sold: 0, available: 25 }
    ]
  }
];
