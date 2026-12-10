import salonData from '~/data/salon.json'

export interface Salon {
  name: string
  category: string
  description: string
  address: { street: string, postalCode: string, city: string }
  photos: { src: string, alt: string }[]
}

/** The salon's details; services and employees come from the database through the API. */
export function useSalonOffer() {
  return { salon: salonData as Salon }
}
